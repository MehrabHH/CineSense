/**
 * Turning a user's raw ratings into comparable preference weights.
 *
 * The naive approach treats a fixed midpoint as neutral — on a 1-10 scale, 5. That is wrong for
 * most real raters. Someone whose ratings run from 5.0 to 10.0 with a median near 8 is not saying
 * "average" when they give a 5; they are saying "this is the worst thing I have watched". Scoring
 * that as neutral throws away their strongest negative signal and treats a merely-good title as
 * enthusiasm.
 *
 * So neutrality is derived from the user's own distribution. The strategy is pluggable because the
 * right choice depends on how someone rates, and because this is worth revisiting once there is
 * enough data to tell which produces better recommendations.
 */

export type NormalizationStrategy =
  /** Neutral is the user's median; spread is taken from their interquartile range. */
  | "median-centred"
  /** Neutral is the midpoint of the user's observed range. */
  | "min-max"
  /** Neutral is the user's mean; spread is their standard deviation. */
  | "z-score"
  /** Neutral is a fixed point on the nominal scale, ignoring the user's distribution. */
  | "absolute";

export interface RatingScale {
  min: number;
  max: number;
}

export const NOMINAL_SCALE: RatingScale = { min: 1, max: 10 };

export interface NormalizationConfig {
  strategy: NormalizationStrategy;
  /** Only used by "absolute". Defaults to the midpoint of the nominal scale. */
  neutral?: number;
  /**
   * Below this many rated titles the distribution is too small to describe the user, and
   * normalisation falls back to "absolute" rather than over-fitting to a handful of ratings.
   */
  minSampleSize?: number;
}

export const DEFAULT_NORMALIZATION: NormalizationConfig = {
  strategy: "median-centred",
  minSampleSize: 8,
};

export interface RatingDistribution {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  p25: number;
  p75: number;
  stdDev: number;
}

function quantile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];

  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);

  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function describeDistribution(values: number[]): RatingDistribution {
  const usable = values.filter((value) => Number.isFinite(value));

  if (usable.length === 0) {
    return { count: 0, min: 0, max: 0, mean: 0, median: 0, p25: 0, p75: 0, stdDev: 0 };
  }

  const sorted = [...usable].sort((a, b) => a - b);
  const mean = sorted.reduce((total, value) => total + value, 0) / sorted.length;
  const variance =
    sorted.reduce((total, value) => total + (value - mean) ** 2, 0) / sorted.length;

  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: quantile(sorted, 0.5),
    p25: quantile(sorted, 0.25),
    p75: quantile(sorted, 0.75),
    stdDev: Math.sqrt(variance),
  };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export interface RatingNormalizer {
  strategy: NormalizationStrategy;
  /** The rating that maps to 0. Above it is positive preference, below it negative. */
  neutral: number;
  /**
   * Map a rating to a weight in [-1, 1]. `null` (watched but unrated) returns the configured
   * default for unrated titles rather than 0, because choosing to watch something is itself mildly
   * positive evidence.
   */
  weigh(rating: number | null | undefined): number;
  describe(): string;
}

/** Weight given to a watched-but-unrated title. Mildly positive, never neutral. */
export const UNRATED_WEIGHT = 0.15;

export function createRatingNormalizer(
  distribution: RatingDistribution,
  config: NormalizationConfig = DEFAULT_NORMALIZATION,
  scale: RatingScale = NOMINAL_SCALE,
): RatingNormalizer {
  const minSample = config.minSampleSize ?? DEFAULT_NORMALIZATION.minSampleSize ?? 8;
  const nominalNeutral = config.neutral ?? (scale.min + scale.max) / 2;

  // Too few ratings to characterise anyone; fall back rather than over-fit.
  const strategy: NormalizationStrategy =
    distribution.count < minSample ? "absolute" : config.strategy;

  let neutral: number;
  let spread: number;

  switch (strategy) {
    case "median-centred": {
      neutral = distribution.median;
      // Half the interquartile range approximates "one notch of enthusiasm" for this user.
      const iqr = distribution.p75 - distribution.p25;
      spread = iqr > 0 ? iqr : Math.max(distribution.max - distribution.min, 1) / 2;
      break;
    }
    case "min-max": {
      neutral = (distribution.min + distribution.max) / 2;
      spread = Math.max((distribution.max - distribution.min) / 2, 0.5);
      break;
    }
    case "z-score": {
      neutral = distribution.mean;
      spread = distribution.stdDev > 0 ? distribution.stdDev : 1;
      break;
    }
    case "absolute":
    default: {
      neutral = nominalNeutral;
      spread = Math.max((scale.max - scale.min) / 2, 0.5);
      break;
    }
  }

  return {
    strategy,
    neutral,
    weigh(rating) {
      if (rating === null || rating === undefined || !Number.isFinite(rating)) {
        return UNRATED_WEIGHT;
      }
      return clamp((rating - neutral) / spread, -1, 1);
    },
    describe() {
      return strategy === "absolute" && distribution.count < minSample
        ? `absolute (only ${distribution.count} rated titles, too few to characterise)`
        : `${strategy}, neutral at ${neutral.toFixed(2)}`;
    },
  };
}
