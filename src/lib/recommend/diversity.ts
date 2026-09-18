import type { Candidate, ScoredCandidate } from "./types";

/**
 * Greedy diversified selection.
 *
 * Taking the top N by score reliably produces twenty near-identical titles, because the signals that
 * rank one psychological thriller highly rank all of them highly. This picks the best candidate, then
 * repeatedly picks the best of what remains *after* penalising overlap with everything already
 * chosen — the standard maximal-marginal-relevance shape.
 *
 * The penalty is capped rather than unbounded. Forcing variety past a point starts admitting titles
 * that only got in because they were different, which is a worse failure than a slightly samey list:
 * the user asked for range, not for padding.
 */

/** Ceiling on how much overlap can cost a candidate, as a fraction of its score. */
const MAX_PENALTY_FRACTION = 0.45;

/** Candidates scoring below this fraction of the leader are never promoted for variety alone. */
const RELEVANCE_FLOOR = 0.35;

interface Facets {
  genres: Set<string>;
  languages: Set<string>;
  countries: Set<string>;
  mediaType: string;
  decade: string;
}

function facetsOf(candidate: Candidate): Facets {
  return {
    genres: new Set(candidate.genres.map((value) => value.toLowerCase())),
    languages: new Set(candidate.languages.map((value) => value.toLowerCase())),
    countries: new Set(candidate.countries.map((value) => value.toLowerCase())),
    mediaType: candidate.mediaType ?? "?",
    decade: candidate.year === null ? "?" : `${Math.floor(candidate.year / 10) * 10}s`,
  };
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

/**
 * How similar a candidate is to one already selected, 0-1.
 *
 * Genre dominates because it is what a reader notices first in a row of posters; format and decade
 * contribute less because a list of all films or all one decade is a milder failure than a list of
 * the same genre repeated.
 */
function similarity(a: Facets, b: Facets): number {
  return Math.min(
    1,
    overlap(a.genres, b.genres) * 0.5 +
      overlap(a.languages, b.languages) * 0.2 +
      overlap(a.countries, b.countries) * 0.1 +
      (a.mediaType === b.mediaType ? 0.1 : 0) +
      (a.decade === b.decade ? 0.1 : 0),
  );
}

export interface DiversifyOptions {
  limit: number;
  /** 0 disables diversification; 1 weights variety as heavily as the cap allows. */
  strength?: number;
}

export function diversify(
  scored: ScoredCandidate[],
  options: DiversifyOptions,
): ScoredCandidate[] {
  const { limit } = options;
  const strength = options.strength ?? 1;

  if (scored.length <= 1 || limit <= 1 || strength <= 0) {
    return scored.slice(0, limit);
  }

  const ranked = [...scored].sort((a, b) => b.total - a.total);
  const leader = ranked[0];

  // Scores can be negative; shifting to a positive range keeps the penalty proportional.
  const floor = Math.min(0, ...ranked.map((item) => item.total));
  const shift = (item: ScoredCandidate) => item.total - floor + 1;
  const leaderValue = shift(leader);

  const selected: ScoredCandidate[] = [];
  const selectedFacets: Facets[] = [];
  const remaining = new Map(ranked.map((item) => [item.candidate.key, item]));

  while (selected.length < limit && remaining.size > 0) {
    let best: ScoredCandidate | null = null;
    let bestValue = -Infinity;
    let bestPenalty = 0;

    for (const item of remaining.values()) {
      const value = shift(item);

      // Never let variety pull in something far weaker than the leader.
      if (selected.length > 0 && value / leaderValue < RELEVANCE_FLOOR) continue;

      const facets = facetsOf(item.candidate);
      const worst = selectedFacets.reduce(
        (max, other) => Math.max(max, similarity(facets, other)),
        0,
      );

      const penalty = worst * MAX_PENALTY_FRACTION * strength;
      const adjusted = value * (1 - penalty);

      if (adjusted > bestValue) {
        bestValue = adjusted;
        best = item;
        bestPenalty = penalty;
      }
    }

    // Everything left is below the relevance floor; stop rather than pad the list.
    if (!best) break;

    remaining.delete(best.candidate.key);
    selected.push(bestPenalty > 0 ? { ...best, diversityPenalty: bestPenalty } : best);
    selectedFacets.push(facetsOf(best.candidate));
  }

  return selected;
}

/** Distinct-value counts across a selection, used to check variety in tests and diagnostics. */
export function measureDiversity(items: ScoredCandidate[]): {
  genres: number;
  languages: number;
  mediaTypes: number;
  decades: number;
} {
  const genres = new Set<string>();
  const languages = new Set<string>();
  const mediaTypes = new Set<string>();
  const decades = new Set<string>();

  for (const item of items) {
    const facets = facetsOf(item.candidate);
    for (const genre of facets.genres) genres.add(genre);
    for (const language of facets.languages) languages.add(language);
    mediaTypes.add(facets.mediaType);
    decades.add(facets.decade);
  }

  return {
    genres: genres.size,
    languages: languages.size,
    mediaTypes: mediaTypes.size,
    decades: decades.size,
  };
}
