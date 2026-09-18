import { knownScores, parseDetailScores, TASTE_DIMENSIONS, type DimensionKey } from "./dimensions";
import { createRatingNormalizer, describeDistribution, type NormalizationConfig } from "./rating";

/**
 * Works out which rating dimensions actually drive someone's enjoyment.
 *
 * Three measures, because each answers a different question and only one of them identifies taste:
 *
 *  - **Relative level** — "does this aspect tend to score high or low for them?" A high average may
 *    only mean their viewing habits oversupply it, not that it wins them over.
 *  - **Correlation** — "when this aspect is high, did they like the title?" Nearly useless on its
 *    own where the per-aspect scores are components of the overall rating, since then every
 *    dimension correlates strongly and none stands out.
 *  - **Leverage** — "when this aspect outshines the rest of a title, does that move the needle?"
 *    Computed against each dimension's deviation from that title's own mean, which factors out
 *    general quality. This is the one that separates a real driver from an artefact, and it can go
 *    negative: an aspect that is strong precisely when a title disappoints.
 *
 * A dimension scored below their own average with little leverage is a *tolerance* — something put
 * up with rather than needed.
 */

export interface DimensionAffinity {
  key: DimensionKey;
  label: string;
  /** Mean score this user gives the dimension, on the source 0-10 scale. */
  mean: number;
  /** Mean minus the user's average across all dimensions. Positive = scored generously. */
  relativeLevel: number;
  /**
   * Pearson correlation between the raw dimension score and overall enjoyment, in [-1, 1].
   *
   * Informative but not discriminating: where the per-aspect scores are components of the overall
   * rating, every dimension correlates strongly, so this cannot separate them.
   */
  correlation: number;
  /**
   * Correlation between enjoyment and how far this dimension sits *above the title's own average
   * score*, in [-1, 1].
   *
   * This is the metric that identifies a genuine driver. By measuring the deviation rather than the
   * level, a title's general quality is factored out, leaving the question that actually matters:
   * when this aspect outshines the rest of a title, does that move the needle?
   */
  leverage: number;
  sampleSize: number;
  /** 0-1, from sample size. Low means treat the leverage figure as provisional. */
  confidence: number;
}

export interface DimensionProfile {
  affinities: DimensionAffinity[];
  /** Dimensions with the most leverage over enjoyment, strongest first. */
  drivers: DimensionAffinity[];
  /** Dimensions consistently scored low without dragging enjoyment down. */
  tolerances: DimensionAffinity[];
  /** Mean across every dimension and title, the baseline `relativeLevel` is measured against. */
  overallMean: number;
  ratedTitles: number;
  scoredTitles: number;
  normalizerDescription: string;
}

/** One title's contribution: its per-aspect scores and its overall rating. */
export interface ScoredTitle {
  rating: number | null;
  detailScores: unknown;
  isRewatch?: boolean;
  favoriteRank?: number | null;
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;

  const meanX = xs.reduce((total, value) => total + value, 0) / n;
  const meanY = ys.reduce((total, value) => total + value, 0) / n;

  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;

  for (let index = 0; index < n; index += 1) {
    const dx = xs[index] - meanX;
    const dy = ys[index] - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }

  // A dimension the user always scores identically predicts nothing, however high it is.
  if (varianceX === 0 || varianceY === 0) return 0;

  return covariance / Math.sqrt(varianceX * varianceY);
}

/** Sample size at which a correlation is treated as fully trustworthy. */
const CONFIDENT_SAMPLE = 30;

/**
 * Leverage threshold for calling a dimension a driver. Lower than a raw-correlation threshold would
 * be, because deviation-based correlations are inherently smaller once overall quality is removed.
 */
const MIN_DRIVER_LEVERAGE = 0.08;

export function buildDimensionProfile(
  titles: ScoredTitle[],
  config?: NormalizationConfig,
): DimensionProfile {
  const ratings = titles
    .map((title) => title.rating)
    .filter((rating): rating is number => typeof rating === "number" && Number.isFinite(rating));

  const normalizer = createRatingNormalizer(describeDistribution(ratings), config);

  // Enjoyment is the normalised rating, lifted slightly for rewatches and favourites: choosing to
  // watch something twice is a stronger endorsement than any number the user wrote down.
  const enjoyment = (title: ScoredTitle): number => {
    let value = normalizer.weigh(title.rating);
    if (title.isRewatch) value = Math.min(1, value + 0.25);
    if (title.favoriteRank) value = Math.min(1, value + 0.1 * title.favoriteRank);
    return value;
  };

  const samples = new Map<
    DimensionKey,
    { scores: number[]; deviations: number[]; enjoyments: number[] }
  >();
  for (const dimension of TASTE_DIMENSIONS) {
    samples.set(dimension.key, { scores: [], deviations: [], enjoyments: [] });
  }

  let scoredTitles = 0;
  let scoreTotal = 0;
  let scoreCount = 0;

  for (const title of titles) {
    const scores = parseDetailScores(title.detailScores);
    if (!scores) continue;

    const present = knownScores(scores);
    if (present.length === 0) continue;

    scoredTitles += 1;
    const titleEnjoyment = enjoyment(title);

    // This title's own average across the aspects it was scored on. Subtracting it is what removes
    // "this was simply a good film" from the signal.
    const titleMean =
      present.reduce((total, entry) => total + entry.score, 0) / present.length;

    for (const { dimension, score } of present) {
      const bucket = samples.get(dimension.key);
      if (!bucket) continue;
      bucket.scores.push(score);
      bucket.deviations.push(score - titleMean);
      bucket.enjoyments.push(titleEnjoyment);
      scoreTotal += score;
      scoreCount += 1;
    }
  }

  const overallMean = scoreCount > 0 ? scoreTotal / scoreCount : 0;

  const affinities: DimensionAffinity[] = [];

  for (const dimension of TASTE_DIMENSIONS) {
    const bucket = samples.get(dimension.key);
    if (!bucket || bucket.scores.length === 0) continue;

    const mean = bucket.scores.reduce((total, value) => total + value, 0) / bucket.scores.length;

    affinities.push({
      key: dimension.key,
      label: dimension.label,
      mean,
      relativeLevel: mean - overallMean,
      correlation: pearson(bucket.scores, bucket.enjoyments),
      leverage: pearson(bucket.deviations, bucket.enjoyments),
      sampleSize: bucket.scores.length,
      confidence: Math.min(1, bucket.scores.length / CONFIDENT_SAMPLE),
    });
  }

  const drivers = affinities
    .filter((affinity) => affinity.leverage >= MIN_DRIVER_LEVERAGE)
    .sort((a, b) => b.leverage * b.confidence - a.leverage * a.confidence);

  // Consistently scored below the user's own average, without much leverage over enjoyment: an
  // aspect they put up with rather than one they need.
  const tolerances = affinities
    .filter((affinity) => affinity.relativeLevel < -0.15 && affinity.leverage < MIN_DRIVER_LEVERAGE)
    .sort((a, b) => a.relativeLevel - b.relativeLevel);

  return {
    affinities,
    drivers,
    tolerances,
    overallMean,
    ratedTitles: ratings.length,
    scoredTitles,
    normalizerDescription: normalizer.describe(),
  };
}

/**
 * Turn the profile into sentences.
 *
 * Every clause is backed by a computed number, so the summary cannot assert a preference the data
 * does not support. Where there is not enough evidence, it says less rather than inventing more.
 */
export function summariseDimensions(profile: DimensionProfile): string[] {
  const sentences: string[] = [];

  if (profile.scoredTitles < 5) {
    return [
      `Not enough per-aspect ratings yet to describe your taste in detail (${profile.scoredTitles} so far).`,
    ];
  }

  const byKey = new Map(TASTE_DIMENSIONS.map((dimension) => [dimension.key, dimension]));

  const topDrivers = profile.drivers.slice(0, 3);
  if (topDrivers.length > 0) {
    const phrases = topDrivers.map((driver) => byKey.get(driver.key)?.strongPhrase ?? driver.label);
    sentences.push(`What decides whether you enjoy something is ${joinPhrases(phrases)}.`);
  }

  const topTolerance = profile.tolerances[0];
  if (topTolerance) {
    const phrase = byKey.get(topTolerance.key)?.weakPhrase ?? `is lenient on ${topTolerance.label}`;
    sentences.push(`You ${phrase}.`);
  }

  const generous = [...profile.affinities].sort((a, b) => b.relativeLevel - a.relativeLevel)[0];
  if (generous && generous.relativeLevel > 0.3) {
    sentences.push(
      `You score ${generous.label} highest on average (${generous.mean.toFixed(1)}), ${generous.relativeLevel.toFixed(1)} above your overall average.`,
    );
  }

  if (topDrivers.some((driver) => driver.confidence < 0.5)) {
    sentences.push("Some of this is provisional — more rated titles will sharpen it.");
  }

  return sentences;
}

function joinPhrases(phrases: string[]): string {
  if (phrases.length === 1) return phrases[0];
  if (phrases.length === 2) return `${phrases[0]} and ${phrases[1]}`;
  return `${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}`;
}
