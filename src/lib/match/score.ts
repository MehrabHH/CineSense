import { titleSlug } from "@/lib/import/normalize";
import { toLanguageCode } from "@/lib/utils/language";
import type { TmdbCandidate } from "@/lib/tmdb/client";
import type { MediaType } from "@/lib/types/domain";

/**
 * Scoring a TMDB candidate against an imported diary row.
 *
 * Pure and deterministic: given the same row and the same candidate list, the same decision comes
 * out. That matters more here than anywhere else in the app, because a wrong match silently corrupts
 * the taste profile downstream and is far harder to notice than a missing one.
 *
 * The guiding rule is that a name alone is never enough. A diary is full of titles that share a name
 * with something else — remakes, adaptations, unrelated films a decade apart — so agreement on title
 * only becomes conclusive when a second independent fact agrees too.
 */

export interface MatchQuery {
  /** The title as written in the diary, usually English or romanised. */
  title: string;
  /** The original-language title, when the diary recorded one. */
  originalTitle: string | null;
  year: number | null;
  /** Null when the source never said whether it is a film or a series. */
  mediaType: MediaType | null;
  /** ISO-639-1 codes derived from the diary's language column. */
  languages: string[];
  /** Country names as written in the diary. */
  countries: string[];
}

export interface ScoredMatch {
  candidate: TmdbCandidate;
  score: number;
  /** Which facts agreed, for storing alongside the decision. */
  reasons: string[];
  /** The titles agreed exactly once normalised, rather than merely overlapping. */
  exactTitle: boolean;
}

/** Maximum achievable score, used to normalise into a 0-1 confidence. */
const MAX_SCORE = 100;

/** A year this far apart is still plausible: release dates differ by region and by listing. */
const YEAR_TOLERANCE = 1;

const COUNTRY_ALIASES: Record<string, string> = {
  "south korea": "KR",
  korea: "KR",
  japan: "JP",
  india: "IN",
  bangladesh: "BD",
  china: "CN",
  taiwan: "TW",
  "hong kong": "HK",
  thailand: "TH",
  usa: "US",
  "united states": "US",
  uk: "GB",
  "united kingdom": "GB",
  france: "FR",
  germany: "DE",
  spain: "ES",
  italy: "IT",
  canada: "CA",
  australia: "AU",
  turkey: "TR",
  iran: "IR",
  russia: "RU",
  mexico: "MX",
  brazil: "BR",
};

export { toLanguageCode };

export function toCountryCode(value: string): string | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  if (COUNTRY_ALIASES[key]) return COUNTRY_ALIASES[key];
  return /^[a-z]{2}$/.test(key) ? key.toUpperCase() : null;
}

/** 0-1 similarity between two titles, comparing normalised forms. */
export function titleSimilarity(a: string, b: string): number {
  const left = titleSlug(a);
  const right = titleSlug(b);

  if (!left || !right) return 0;
  if (left === right) return 1;

  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared += 1;

  // Jaccard over words. Containment alone would rate "Taxi Driver" against "A Taxi Driver" as
  // perfect, and those are different films.
  const union = leftTokens.size + rightTokens.size - shared;
  const jaccard = shared / union;

  // A prefix match is worth something, but never as much as full agreement.
  const prefix = left.startsWith(right) || right.startsWith(left) ? 0.15 : 0;

  return Math.min(0.95, jaccard + prefix);
}

/**
 * Score one candidate.
 *
 * Weights reflect how much each fact narrows the field. Title agreement is necessary but weak on its
 * own; a matching year is what usually separates a remake from the original; original-language
 * agreement is what makes a Korean or Japanese title identifiable when the diary recorded only an
 * English name.
 */
export function scoreCandidate(query: MatchQuery, candidate: TmdbCandidate): ScoredMatch {
  const reasons: string[] = [];
  let score = 0;

  // --- title, against both the localised and original names --------------------
  const againstName = Math.max(
    titleSimilarity(query.title, candidate.name),
    candidate.originalName ? titleSimilarity(query.title, candidate.originalName) : 0,
  );
  const againstOriginal = query.originalTitle
    ? Math.max(
        titleSimilarity(query.originalTitle, candidate.name),
        candidate.originalName ? titleSimilarity(query.originalTitle, candidate.originalName) : 0,
      )
    : 0;

  const titleScore = Math.max(againstName, againstOriginal);
  score += titleScore * 45;

  if (titleScore >= 0.99) {
    reasons.push(againstOriginal > againstName ? "original title matches" : "title matches");
  } else if (titleScore >= 0.6) {
    reasons.push("title is close");
  }

  // --- year -------------------------------------------------------------------
  if (query.year !== null && candidate.year !== null) {
    const gap = Math.abs(query.year - candidate.year);
    if (gap === 0) {
      score += 25;
      reasons.push(`year ${candidate.year}`);
    } else if (gap <= YEAR_TOLERANCE) {
      score += 14;
      reasons.push(`year within ${gap}`);
    } else {
      // A wrong year is evidence against, not merely absence of evidence.
      score -= Math.min(22, 6 + gap);
    }
  }

  // --- media type -------------------------------------------------------------
  if (query.mediaType !== null) {
    if (query.mediaType === candidate.mediaType) {
      score += 8;
    } else {
      score -= 30;
    }
  }

  // --- original language ------------------------------------------------------
  const wanted = query.languages
    .map(toLanguageCode)
    .filter((code): code is string => code !== null);

  if (wanted.length > 0 && candidate.originalLanguage) {
    if (wanted.includes(candidate.originalLanguage)) {
      score += 14;
      reasons.push(`${candidate.originalLanguage} original language`);
    } else {
      score -= 10;
    }
  }

  // --- country ----------------------------------------------------------------
  const wantedCountries = query.countries
    .map(toCountryCode)
    .filter((code): code is string => code !== null);

  if (wantedCountries.length > 0 && candidate.countries.length > 0) {
    if (candidate.countries.some((code) => wantedCountries.includes(code))) {
      score += 6;
      reasons.push("country matches");
    }
  }

  /*
   * Reception, as a tiebreak.
   *
   * When two candidates agree on title, year and language, how many people have rated them is the
   * only evidence left — and it is real evidence: a film with five thousand ratings and a namesake
   * with two are not equally likely to be the one somebody wrote in a diary. Capped well below the
   * year and media-type weights, so it can separate near-identical candidates without ever
   * overcoming a fact that actively disagrees.
   */
  const votes = candidate.voteCount ?? 0;
  score += Math.min(10, 2.5 * Math.log10(votes + 1));

  return {
    candidate,
    score: Math.max(0, Math.min(MAX_SCORE, score)),
    reasons,
    exactTitle: titleScore >= 0.99,
  };
}

export type MatchOutcome =
  | { state: "matched"; best: ScoredMatch; confidence: number; runnerUp: ScoredMatch | null }
  | { state: "review"; ranked: ScoredMatch[]; confidence: number }
  | { state: "unmatched"; ranked: ScoredMatch[] };

/** Score at or above which a candidate can be accepted without review. */
export const AUTO_MATCH_SCORE = 68;
/** How far clear of the runner-up the winner must be. */
export const AUTO_MATCH_MARGIN = 12;
/** Below this, nothing plausible was found at all. */
export const REVIEW_FLOOR = 34;

/**
 * Acceptance bar for a candidate facing no competition.
 *
 * A diary that recorded no year cannot reach the normal bar, because roughly a quarter of the score
 * is year agreement. When the title matches exactly, the media type agrees and nothing else comes
 * close, holding out for a year that will never arrive just discards a correct match.
 */
export const SOLO_MATCH_SCORE = 55;
/** How far back the field must be for a candidate to count as unopposed. */
export const SOLO_CLEAR_BY = 20;

/** A namesake with this many times fewer ratings is not a serious rival for the same title. */
export const NAMESAKE_VOTE_RATIO = 8;
/** Floor for resolving a namesake clash on reception alone. */
export const NAMESAKE_MIN_SCORE = 60;

/**
 * Turn scored candidates into a decision.
 *
 * A clear winner is accepted; a plausible but contested field goes to review with its candidates
 * preserved; anything weaker is recorded as unmatched. The margin rule is the important one — two
 * candidates scoring 80 and 79 mean the evidence cannot tell them apart, and picking the first is
 * how a library quietly fills with wrong titles.
 */
export function decideMatch(ranked: ScoredMatch[]): MatchOutcome {
  if (ranked.length === 0) return { state: "unmatched", ranked: [] };

  const sorted = [...ranked].sort((a, b) => b.score - a.score);
  const best = sorted[0];
  const runnerUp = sorted[1] ?? null;
  const confidence = best.score / MAX_SCORE;

  /*
   * A rival is a candidate that could actually be the same thing.
   *
   * Comparing against whatever happens to rank second overrates the competition: "Narcos: Mexico" is
   * not a rival to "Narcos", and "There Will Be Blood on Wednesday" is not a rival to "There Will Be
   * Blood" — they are different titles that merely share words. When the leader matches the diary
   * title exactly, only other exact matches count, which is what leaves a genuine clash such as the
   * two films named Ghajini contested while letting an unopposed title through.
   */
  const rivals = best.exactTitle
    ? sorted.slice(1).filter((entry) => entry.exactTitle)
    : sorted.slice(1);
  const topRival = rivals[0] ?? null;

  const margin = topRival ? best.score - topRival.score : Infinity;
  const clear = margin >= AUTO_MATCH_MARGIN;

  if (best.score >= AUTO_MATCH_SCORE && clear) {
    return { state: "matched", best, confidence, runnerUp };
  }

  /*
   * Two entries sharing a name, where one is plainly the one people have actually watched.
   * "Amadeus" is the 1984 film with thousands of ratings, not the Czech one with two. The titles
   * must agree exactly for this to apply, so it can never rescue a merely-similar match.
   */
  if (
    topRival &&
    best.score >= NAMESAKE_MIN_SCORE &&
    best.exactTitle &&
    titleSlug(best.candidate.name) === titleSlug(topRival.candidate.name) &&
    (best.candidate.voteCount ?? 0) >= NAMESAKE_VOTE_RATIO * ((topRival.candidate.voteCount ?? 0) + 1)
  ) {
    return { state: "matched", best, confidence, runnerUp };
  }

  // Unopposed, exact, and the media type agrees: accept despite a missing year.
  if (best.score >= SOLO_MATCH_SCORE && best.exactTitle && margin >= SOLO_CLEAR_BY) {
    return { state: "matched", best, confidence, runnerUp };
  }

  if (best.score >= REVIEW_FLOOR) {
    return { state: "review", ranked: sorted.slice(0, 5), confidence };
  }

  return { state: "unmatched", ranked: sorted.slice(0, 5) };
}
