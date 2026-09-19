import "server-only";

import type { MatchMethod, MatchState } from "@/generated/prisma/enums";
import {
  findByImdbId,
  searchCandidates,
  type TmdbCandidate,
} from "@/lib/tmdb/client";
import type { MediaType } from "@/lib/types/domain";

import { decideMatch, scoreCandidate, toLanguageCode, type MatchQuery, type ScoredMatch } from "./score";

/**
 * Deciding what an imported row refers to.
 *
 * Strategies run cheapest-and-most-certain first, and stop as soon as one is conclusive. Searching is
 * the expensive part, so an IMDb id short-circuits everything, and an unknown media type is the only
 * case that costs two searches instead of one.
 */

export interface MatchInput {
  title: string;
  originalTitle: string | null;
  year: number | null;
  mediaType: MediaType | null;
  languages: string[];
  countries: string[];
  imdbId: string | null;
  isEpisodeLevel: boolean;
  isNonScreen: boolean;
}

export interface MatchResult {
  state: MatchState;
  method: MatchMethod | null;
  confidence: number | null;
  /** The accepted candidate, when there is one. */
  match: TmdbCandidate | null;
  /** Everything considered, best first. Stored so a rejected decision can be revisited. */
  candidates: { candidate: TmdbCandidate; score: number; reasons: string[] }[];
  /** Why the matcher concluded what it did, in plain language. */
  note: string;
}

function toQuery(input: MatchInput): MatchQuery {
  return {
    title: input.title,
    originalTitle: input.originalTitle,
    year: input.year,
    mediaType: input.mediaType,
    languages: input.languages,
    countries: input.countries,
  };
}

function serialise(ranked: ScoredMatch[]) {
  return ranked.map((entry) => ({
    candidate: entry.candidate,
    score: Math.round(entry.score * 10) / 10,
    reasons: entry.reasons,
  }));
}

/** Deduplicate by TMDB id, keeping the first occurrence. */
function unique(candidates: TmdbCandidate[]): TmdbCandidate[] {
  const seen = new Set<string>();
  const out: TmdbCandidate[] = [];

  for (const candidate of candidates) {
    const key = `${candidate.mediaType}:${candidate.tmdbId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }

  return out;
}

/**
 * Which search queries to issue, in order of promise.
 *
 * The original title goes first when present: it is the least ambiguous string available, and it is
 * how TMDB indexes non-English titles natively. The diary's own title follows. A year-constrained
 * search is tried before an unconstrained one, since the constraint removes most namesakes outright,
 * but the unconstrained fallback matters because diary years are often the year *watched*.
 */
function queriesFor(input: MatchInput): { text: string; year: number | null }[] {
  const queries: { text: string; year: number | null }[] = [];
  const add = (text: string | null, year: number | null) => {
    const trimmed = text?.trim();
    if (!trimmed) return;
    if (queries.some((q) => q.text === trimmed && q.year === year)) return;
    queries.push({ text: trimmed, year });
  };

  if (input.originalTitle) {
    add(input.originalTitle, input.year);
    add(input.originalTitle, null);
  }
  add(input.title, input.year);
  add(input.title, null);

  return queries;
}

export interface MatcherOptions {
  /** Media types to search when the source did not say. */
  searchBoth?: boolean;
}

export async function matchEntry(
  input: MatchInput,
  options: MatcherOptions = {},
): Promise<MatchResult> {
  if (input.isNonScreen) {
    return {
      state: "SKIPPED",
      method: null,
      confidence: null,
      match: null,
      candidates: [],
      note: "Not a film or series.",
    };
  }

  // --- 1. IMDb id, which is conclusive ---------------------------------------
  if (input.imdbId) {
    const found = await findByImdbId(input.imdbId);
    if (found) {
      return {
        state: "AUTO_MATCHED",
        method: "IMDB_ID",
        confidence: 1,
        match: found,
        candidates: serialise([
          { candidate: found, score: 100, reasons: ["IMDb id"], exactTitle: true },
        ]),
        note: `Resolved by IMDb id ${input.imdbId}.`,
      };
    }
  }

  // --- 2. Episode rows have no catalogue entry of their own -------------------
  if (input.isEpisodeLevel) {
    return {
      state: "NEEDS_REVIEW",
      method: null,
      confidence: null,
      match: null,
      candidates: [],
      note:
        "Logged as a single episode or arc. The export does not record which series it belongs to, " +
        "so the parent cannot be identified without a decision.",
    };
  }

  // --- 3. Search ---------------------------------------------------------------
  const types: MediaType[] =
    input.mediaType !== null
      ? [input.mediaType]
      : options.searchBoth === false
        ? []
        : ["MOVIE", "TV"];

  if (types.length === 0) {
    return {
      state: "NEEDS_REVIEW",
      method: null,
      confidence: null,
      match: null,
      candidates: [],
      note: "Media type unknown and searching both was disabled.",
    };
  }

  const languageHint = input.languages.map(toLanguageCode).find((code) => code !== null) ?? null;
  const collected: TmdbCandidate[] = [];

  for (const query of queriesFor(input)) {
    for (const mediaType of types) {
      collected.push(
        ...(await searchCandidates(query.text, mediaType, {
          year: query.year,
          language: languageHint,
        })),
      );
    }

    // Enough to work with; further queries would only add noise and spend budget.
    if (unique(collected).length >= 12) break;
  }

  const pool = unique(collected);
  const query = toQuery(input);
  const ranked = pool.map((candidate) => scoreCandidate(query, candidate));
  const outcome = decideMatch(ranked);

  const method: MatchMethod = input.mediaType === null ? "MULTI_SEARCH" : "TITLE_YEAR_TYPE";

  if (outcome.state === "matched") {
    return {
      state: "AUTO_MATCHED",
      method,
      confidence: outcome.confidence,
      match: outcome.best.candidate,
      candidates: serialise([outcome.best, ...(outcome.runnerUp ? [outcome.runnerUp] : [])]),
      note: `Matched on ${outcome.best.reasons.join(", ") || "title"}.`,
    };
  }

  if (outcome.state === "review") {
    const [best, second] = outcome.ranked;
    return {
      state: "NEEDS_REVIEW",
      method,
      confidence: outcome.confidence,
      match: null,
      candidates: serialise(outcome.ranked),
      note:
        second && best.score - second.score < 12
          ? `Two candidates score within ${(best.score - second.score).toFixed(1)} of each other.`
          : "Best candidate is plausible but not conclusive.",
    };
  }

  return {
    state: "UNMATCHED",
    method,
    confidence: null,
    match: null,
    candidates: serialise(outcome.ranked),
    note: pool.length === 0 ? "TMDB returned no results." : "No candidate was close enough.",
  };
}
