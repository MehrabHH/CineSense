import type { FacetItem, TasteInput } from "./types";

/**
 * Building one facet of a taste profile.
 *
 * The question a facet answers is not "what do you watch most" but "what do you enjoy more than
 * your own average". Those differ sharply: someone who watches mostly drama will have drama at the
 * top of any frequency count whether or not it is what they actually like. Frequency is reported
 * separately as `count` and `share`.
 */

/** Sample size at which a facet's preference figure is taken at face value. */
const CONFIDENCE_HALF_LIFE = 4;

/** Facet values seen fewer times than this are dropped as noise. */
const DEFAULT_MIN_COUNT = 2;

export interface FacetOptions {
  /** Minimum occurrences for a value to appear at all. */
  minCount?: number;
  /** Cap on returned values. */
  limit?: number;
  /** Rewrite a raw value into a display label. */
  label?: (key: string) => string;
}

/**
 * Shrink a preference figure towards zero according to how much evidence supports it.
 *
 * Without this a director appearing twice, both times on titles the user loved, would outrank one
 * appearing thirty times — the two-film figure is mostly noise. The shrinkage factor is
 * `n / (n + k)`, which is gentle at large n and severe at small n.
 */
export function confidenceFor(count: number, halfLife = CONFIDENCE_HALF_LIFE): number {
  if (count <= 0) return 0;
  return count / (count + halfLife);
}

/**
 * How much this user enjoyed a title, in roughly -1 to 1.
 *
 * Built from the normalised rating plus two behavioural signals that a number cannot capture:
 * choosing to rewatch something, and marking it a favourite. Both are acts rather than opinions,
 * which makes them harder to inflate.
 */
export type EnjoymentFn = (input: TasteInput) => number;

export function buildFacet(
  inputs: TasteInput[],
  extract: (input: TasteInput) => string[],
  enjoyment: EnjoymentFn,
  options: FacetOptions = {},
): FacetItem[] {
  const minCount = options.minCount ?? DEFAULT_MIN_COUNT;

  // The baseline is the user's own average enjoyment; lift is measured against it, not against zero.
  const scores = inputs.map(enjoyment);
  const baseline =
    scores.length > 0 ? scores.reduce((total, value) => total + value, 0) / scores.length : 0;

  interface Bucket {
    label: string;
    count: number;
    enjoymentTotal: number;
    ratingTotal: number;
    ratingCount: number;
  }

  const buckets = new Map<string, Bucket>();

  inputs.forEach((input, index) => {
    // A value repeated within one title must not count twice.
    const values = new Set(
      extract(input)
        .map((value) => value.trim())
        .filter((value) => value.length > 0),
    );

    for (const value of values) {
      const key = value.toLowerCase();
      let bucket = buckets.get(key);

      if (!bucket) {
        bucket = { label: value, count: 0, enjoymentTotal: 0, ratingTotal: 0, ratingCount: 0 };
        buckets.set(key, bucket);
      }

      bucket.count += 1;
      bucket.enjoymentTotal += scores[index];

      if (input.rating !== null) {
        bucket.ratingTotal += input.rating;
        bucket.ratingCount += 1;
      }
    }
  });

  const total = inputs.length || 1;

  const items: FacetItem[] = [];

  for (const [key, bucket] of buckets) {
    if (bucket.count < minCount) continue;

    const meanEnjoyment = bucket.enjoymentTotal / bucket.count;
    const lift = meanEnjoyment - baseline;
    const confidence = confidenceFor(bucket.count);

    items.push({
      key,
      label: options.label ? options.label(bucket.label) : bucket.label,
      count: bucket.count,
      share: bucket.count / total,
      averageRating: bucket.ratingCount > 0 ? bucket.ratingTotal / bucket.ratingCount : null,
      lift,
      weightedLift: lift * confidence,
      confidence,
    });
  }

  items.sort((a, b) => b.weightedLift - a.weightedLift || b.count - a.count);

  return options.limit ? items.slice(0, options.limit) : items;
}

/** The same values ordered by how often they appear, for a "what you watch most" view. */
export function byFrequency(items: FacetItem[], limit?: number): FacetItem[] {
  const sorted = [...items].sort((a, b) => b.count - a.count || b.weightedLift - a.weightedLift);
  return limit ? sorted.slice(0, limit) : sorted;
}

/** Decade label for a release year, e.g. 1994 -> "1990s". */
export function decadeOf(year: number | null): string[] {
  if (year === null || !Number.isFinite(year)) return [];
  return [`${Math.floor(year / 10) * 10}s`];
}
