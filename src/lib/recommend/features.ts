import { knownScores, parseDetailScores } from "@/lib/taste/dimensions";
import { createEnjoymentScorer, VIEWED_STATUSES } from "@/lib/taste/profile";
import type { TasteInput, TasteProfile } from "@/lib/taste/types";

import type { Candidate } from "./types";

/**
 * Turning titles into comparable token vectors, and building the reference sets that similarity is
 * measured against.
 *
 * Tokens are namespaced by facet, so the genre "Crime" and the keyword "crime" are different
 * dimensions. Without the prefix they would collapse into one and double-count.
 */

export type TokenKind = "g" | "pg" | "k" | "p" | "a" | "l" | "c";

function tokens(kind: TokenKind, values: string[]): string[] {
  return values
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0)
    .map((value) => `${kind}:${value}`);
}

export function candidateTokens(candidate: Candidate): Set<string> {
  return new Set([
    ...tokens("g", candidate.genres),
    ...tokens("k", candidate.keywords),
    ...tokens("p", candidate.crew),
    ...tokens("a", candidate.cast),
    ...tokens("l", candidate.languages),
    ...tokens("c", candidate.countries),
  ]);
}

export function historyTokens(input: TasteInput): Set<string> {
  return new Set([
    ...tokens("g", input.genres),
    // The user's own labels are also emitted as plain genre tokens so a candidate carrying a TMDB
    // genre can still match a diary entry that only recorded a personal label, and vice versa.
    ...tokens("g", input.personalGenres),
    ...tokens("pg", input.personalGenres),
    ...tokens("k", input.keywords),
    ...tokens("p", input.directors),
    ...tokens("a", input.cast),
    ...tokens("l", input.languages),
    ...tokens("c", input.countries),
  ]);
}

/**
 * How well a title exemplifies what this user actually values.
 *
 * A candidate has never been watched, so it has no per-aspect scores and one cannot be invented for
 * it. What *can* be done is to let the dimensions decide whose opinion counts most: a watched title
 * whose strong aspects are the ones with high leverage for this user is a better template for
 * "more like this" than one that merely scored well overall. This is how the ten dimensions reach
 * the recommendation score at all.
 *
 * Returns a multiplier around 1 — never zero, so a title with no per-aspect scores still counts.
 */
export function exemplarWeight(input: TasteInput, profile: TasteProfile): number {
  const scores = parseDetailScores(input.detailScores);
  if (!scores) return 1;

  const present = knownScores(scores);
  if (present.length < 3) return 1;

  const mean = present.reduce((total, entry) => total + entry.score, 0) / present.length;

  const leverageByKey = new Map(
    profile.dimensions.affinities.map((affinity) => [affinity.key, affinity.leverage]),
  );

  let alignment = 0;
  let magnitude = 0;

  for (const { dimension, score } of present) {
    const leverage = leverageByKey.get(dimension.key) ?? 0;
    alignment += (score - mean) * leverage;
    magnitude += Math.abs(leverage);
  }

  if (magnitude === 0) return 1;

  // Deviations run a few points either way; dividing by magnitude keeps the result near [-1, 1].
  const normalised = Math.max(-1, Math.min(1, alignment / (magnitude * 2)));
  return 1 + 0.5 * normalised;
}

export interface WeightedTokenSet {
  weights: Map<string, number>;
  /** Euclidean norm, precomputed for cosine similarity. */
  norm: number;
  /** Titles that contributed, strongest first. Used as explanation evidence. */
  contributors: { name: string; rating: number | null; weight: number; tokens: Set<string> }[];
}

const EMPTY_SET: WeightedTokenSet = { weights: new Map(), norm: 0, contributors: [] };

/**
 * Smoothing for token support. A token backed by one title keeps a third of its weight, by two a
 * half, by ten over eighty per cent.
 */
const SUPPORT_SMOOTHING = 2;

function buildWeightedSet(
  entries: { input: TasteInput; weight: number }[],
): WeightedTokenSet {
  const raw = new Map<string, number>();
  /** How many distinct reference titles each token appeared in. */
  const support = new Map<string, number>();
  const contributors: WeightedTokenSet["contributors"] = [];

  for (const { input, weight } of entries) {
    if (weight <= 0) continue;

    const set = historyTokens(input);
    if (set.size === 0) continue;

    for (const token of set) {
      raw.set(token, (raw.get(token) ?? 0) + weight);
      support.set(token, (support.get(token) ?? 0) + 1);
    }

    contributors.push({ name: input.name, rating: input.rating, weight, tokens: set });
  }

  /*
   * Damp each token by how many reference titles support it.
   *
   * Without this a director adored across two titles carries the same pull as one liked across
   * thirty, because two large enjoyment values sum to roughly the same as thirty small ones. The
   * facet signals already shrink by sample size; similarity has to as well, or the engine contradicts
   * itself depending on which signal happens to dominate.
   */
  const weights = new Map<string, number>();
  for (const [token, value] of raw) {
    const count = support.get(token) ?? 1;
    weights.set(token, value * (count / (count + SUPPORT_SMOOTHING)));
  }

  let sumSquares = 0;
  for (const value of weights.values()) sumSquares += value * value;

  contributors.sort((a, b) => b.weight - a.weight);

  return { weights, norm: Math.sqrt(sumSquares), contributors };
}

export interface ReferenceSets {
  loved: WeightedTokenSet;
  rewatched: WeightedTokenSet;
  /** Enjoyment for each history entry, reused by the strategies. */
  enjoyment: Map<string, number>;
}

/**
 * Build the reference sets similarity is measured against.
 *
 * `loved` is every title the user enjoyed above their own baseline, weighted by how much and by how
 * well it exemplifies their dimension preferences. `rewatched` is the subset they chose to watch
 * again, which is scored separately rather than merely counted more heavily, so the explanation can
 * say "similar to things you rewatched" and mean it.
 */
export function buildReferenceSets(history: TasteInput[], profile: TasteProfile): ReferenceSets {
  const score = createEnjoymentScorer(profile.ratings.distribution);
  const enjoyment = new Map<string, number>();

  const loved: { input: TasteInput; weight: number }[] = [];
  const rewatched: { input: TasteInput; weight: number }[] = [];

  for (const input of history) {
    const value = score(input);
    enjoyment.set(input.key, value);

    /*
     * Only titles actually watched may act as a reference.
     *
     * An unrated entry still scores mildly positive, which is right for something watched but not
     * rated — and wrong for a watchlist entry, which records intent and nothing more. Without this
     * the engine recommends titles because they resemble things the user has merely been meaning to
     * see, and the explanation says "resembles X, which you rated highly" about a title they have
     * never watched.
     */
    if (!VIEWED_STATUSES.has(input.status)) continue;
    if (value <= 0) continue;

    const weight = value * exemplarWeight(input, profile);
    loved.push({ input, weight });
    if (input.isRewatch) rewatched.push({ input, weight });
  }

  return {
    loved: loved.length > 0 ? buildWeightedSet(loved) : EMPTY_SET,
    rewatched: rewatched.length > 0 ? buildWeightedSet(rewatched) : EMPTY_SET,
    enjoyment,
  };
}

/** Cosine similarity between a weighted reference set and a candidate's binary token vector. */
export function cosineSimilarity(reference: WeightedTokenSet, candidate: Set<string>): number {
  if (reference.norm === 0 || candidate.size === 0) return 0;

  let dot = 0;
  for (const token of candidate) {
    dot += reference.weights.get(token) ?? 0;
  }

  return dot / (reference.norm * Math.sqrt(candidate.size));
}

/** The reference titles a candidate overlaps with most, for explanation evidence. */
export function overlappingTitles(
  reference: WeightedTokenSet,
  candidate: Set<string>,
  limit = 3,
): { name: string; rating: number | null; shared: number }[] {
  const scored = reference.contributors
    .map((contributor) => {
      let shared = 0;
      for (const token of candidate) {
        if (contributor.tokens.has(token)) shared += 1;
      }
      return { name: contributor.name, rating: contributor.rating, shared };
    })
    .filter((entry) => entry.shared > 0);

  scored.sort((a, b) => b.shared - a.shared);
  return scored.slice(0, limit);
}
