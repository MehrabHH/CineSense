import { buildDimensionProfile } from "./dimensionAffinity";
import { byFrequency, buildFacet, confidenceFor, decadeOf, type EnjoymentFn } from "./facets";
import {
  createRatingNormalizer,
  describeDistribution,
  NOMINAL_SCALE,
  type NormalizationConfig,
  type RatingDistribution,
} from "./rating";
import { buildSummary } from "./summary";
import type {
  FacetSet,
  RatingBucket,
  RatingProfile,
  RewatchProfile,
  TasteConfidence,
  TasteInput,
  TasteProfile,
  TasteTotals,
  TitleHighlight,
} from "./types";

/**
 * Bump when the computation changes in a way that makes stored profiles incomparable, so a cached
 * profile can be recognised as stale rather than silently mixed with newer ones.
 */
export const TASTE_PROFILE_VERSION = "3.0.0";

/**
 * Statuses that represent something actually viewed, and so carry taste signal.
 *
 * Exported because the recommendation engine has to apply exactly the same rule when choosing its
 * similarity references; two definitions drifted apart once already.
 */
export const VIEWED_STATUSES: ReadonlySet<string> = new Set([
  "WATCHED",
  "WATCHING",
  "PAUSED",
  "DROPPED",
]);

/** Below this many viewed titles, a profile is presented as provisional. */
const MIN_TITLES_FOR_CONFIDENCE = 25;

function buildRatingProfile(inputs: TasteInput[], config?: NormalizationConfig): RatingProfile {
  const ratings = inputs
    .map((input) => input.rating)
    .filter((rating): rating is number => typeof rating === "number" && Number.isFinite(rating));

  const distribution = describeDistribution(ratings);
  const normalizer = createRatingNormalizer(distribution, config);

  const histogram: RatingBucket[] = [];
  for (let lower = 1; lower < 10; lower += 1) {
    histogram.push({
      from: lower,
      to: lower + 1,
      // The top bucket is closed so a perfect 10 is counted somewhere.
      count: ratings.filter((rating) =>
        lower === 9 ? rating >= lower : rating >= lower && rating < lower + 1,
      ).length,
    });
  }

  return {
    distribution,
    histogram,
    normalizer: {
      strategy: normalizer.strategy,
      neutral: normalizer.neutral,
      description: normalizer.describe(),
    },
    // A rater who never goes below the nominal midpoint is using the scale differently from how it
    // is labelled, which is exactly why neutrality is derived rather than assumed.
    usesCompressedScale:
      distribution.count >= 10 && distribution.min > (NOMINAL_SCALE.min + NOMINAL_SCALE.max) / 2,
  };
}

function buildRewatchProfile(inputs: TasteInput[], enjoyment: EnjoymentFn): RewatchProfile {
  const rewatched = inputs.filter((input) => input.isRewatch);
  const single = inputs.filter((input) => !input.isRewatch);

  const meanRating = (list: TasteInput[]): number | null => {
    const values = list
      .map((input) => input.rating)
      .filter((rating): rating is number => typeof rating === "number");
    if (values.length === 0) return null;
    return values.reduce((total, value) => total + value, 0) / values.length;
  };

  return {
    rewatched: rewatched.length,
    rate: inputs.length > 0 ? rewatched.length / inputs.length : 0,
    averageRatingRewatched: meanRating(rewatched),
    averageRatingSingleWatch: meanRating(single),
    topGenres: buildFacet(
      rewatched,
      (input) => [...input.personalGenres, ...input.genres],
      enjoyment,
      { minCount: 2, limit: 6 },
    ),
  };
}

function toHighlight(input: TasteInput): TitleHighlight {
  return {
    key: input.key,
    name: input.name,
    year: input.year,
    mediaType: input.mediaType,
    rating: input.rating,
    favoriteRank: input.favoriteRank,
    isRewatch: input.isRewatch,
    isWatchOfYear: input.isWatchOfYear,
    genres: input.personalGenres.length > 0 ? input.personalGenres : input.genres,
  };
}

function buildConfidence(totals: TasteTotals, inputs: TasteInput[]): TasteConfidence {
  const caveats: string[] = [];

  const sizeConfidence = confidenceFor(totals.profiled, MIN_TITLES_FOR_CONFIDENCE);
  if (totals.profiled < MIN_TITLES_FOR_CONFIDENCE) {
    caveats.push(
      `Only ${totals.profiled} viewed ${totals.profiled === 1 ? "title" : "titles"} so far, so most of this is provisional.`,
    );
  }

  const ratingCoverage = totals.profiled > 0 ? totals.rated / totals.profiled : 0;
  if (ratingCoverage < 0.5 && totals.profiled > 0) {
    caveats.push(
      `${Math.round(ratingCoverage * 100)}% of your viewed titles are rated, so preference figures lean on the rated subset.`,
    );
  }

  const dimensionCoverage = totals.profiled > 0 ? totals.withDimensionScores / totals.profiled : 0;
  if (dimensionCoverage < 0.4 && totals.withDimensionScores > 0) {
    caveats.push(
      `Per-aspect scores exist for ${totals.withDimensionScores} of ${totals.profiled} titles, so the dimension analysis covers part of your history.`,
    );
  }

  const unmatched = totals.profiled - totals.matchedToTmdb;
  if (unmatched > 0) {
    caveats.push(
      `${unmatched} ${unmatched === 1 ? "title has" : "titles have"} not been matched to TMDB yet, so genre, cast and crew signals come from your own notes for those.`,
    );
  }

  const withAnyPeople = inputs.filter(
    (input) => input.directors.length > 0 || input.cast.length > 0,
  ).length;
  if (totals.profiled > 0 && withAnyPeople / totals.profiled < 0.3) {
    caveats.push(
      `Cast and crew are recorded for ${withAnyPeople} of ${totals.profiled} titles, so those sections are thin.`,
    );
  }

  // Coverage matters as much as raw count: 500 unrated titles say less than 100 rated ones. Each
  // term below corresponds to a caveat above, so the figure cannot contradict the text beside it —
  // a high score printed next to a list of limitations reads as broken, and rightly so.
  const matchCoverage = totals.profiled > 0 ? totals.matchedToTmdb / totals.profiled : 0;
  const overall =
    sizeConfidence *
    (0.5 + 0.5 * Math.min(1, ratingCoverage * 1.5)) *
    // Unmatched titles mean genre, cast and crew come from the user's own notes, which are sparser
    // and use their own vocabulary.
    (0.75 + 0.25 * matchCoverage) *
    (0.8 + 0.2 * Math.min(1, dimensionCoverage * 2));

  return { overall: Math.max(0, Math.min(1, overall)), caveats };
}

/**
 * How much this user enjoyed a title, in roughly -1 to 1.
 *
 * Exported so the recommendation engine weights its reference titles with exactly the same maths the
 * profile was built from. Two implementations would drift, and the page would then explain a
 * recommendation using numbers the scorer never saw.
 *
 * Built from the normalised rating plus three signals a number cannot capture: choosing to rewatch,
 * marking a favourite, and abandoning something partway.
 */
export function createEnjoymentScorer(
  distribution: RatingDistribution,
  config?: NormalizationConfig,
): EnjoymentFn {
  const normalizer = createRatingNormalizer(distribution, config);

  return (input) => {
    let value = normalizer.weigh(input.rating);
    if (input.isRewatch) value = Math.min(1, value + REWATCH_BONUS);
    if (input.favoriteRank) value = Math.min(1, value + 0.1 * input.favoriteRank);
    if (input.isWatchOfYear) value = Math.min(1, value + 0.2);
    // Abandoning something is evidence against it, whatever was written down.
    if (input.status === "DROPPED") value = Math.max(-1, value - 0.5);
    return value;
  };
}

/**
 * Added for a rewatch. Sizeable on purpose: choosing to watch something a second time costs hours,
 * which makes it a far more expensive endorsement than moving a slider.
 */
export const REWATCH_BONUS = 0.25;

export interface BuildTasteProfileOptions {
  normalization?: NormalizationConfig;
  /** Override the clock, so a stored profile can be reproduced exactly in a test. */
  now?: Date;
}

/**
 * Compute a complete taste profile.
 *
 * Pure: no database, no network, no clock beyond the optional `now`. Everything the Your Taste page
 * and, later, the recommendation engine need is derived here, so both read the same numbers and
 * cannot drift apart.
 */
export function buildTasteProfile(
  allInputs: TasteInput[],
  options: BuildTasteProfileOptions = {},
): TasteProfile {
  // Only viewed titles say anything about taste. A watchlist records intent, not experience, and
  // folding it in would let aspiration masquerade as preference.
  const inputs = allInputs.filter((input) => VIEWED_STATUSES.has(input.status));

  const ratings = buildRatingProfile(inputs, options.normalization);

  const enjoyment = createEnjoymentScorer(ratings.distribution, options.normalization);

  const facets: FacetSet = {
    genres: buildFacet(inputs, (input) => input.genres, enjoyment, { minCount: 2 }),
    personalGenres: buildFacet(inputs, (input) => input.personalGenres, enjoyment, { minCount: 2 }),
    directors: buildFacet(inputs, (input) => input.directors, enjoyment, { minCount: 2 }),
    actors: buildFacet(inputs, (input) => input.cast, enjoyment, { minCount: 2 }),
    languages: buildFacet(inputs, (input) => input.languages, enjoyment, { minCount: 2 }),
    countries: buildFacet(inputs, (input) => input.countries, enjoyment, { minCount: 2 }),
    eras: buildFacet(inputs, (input) => decadeOf(input.year), enjoyment, { minCount: 1 }),
    mediaTypes: buildFacet(
      inputs,
      (input) => (input.mediaType ? [input.mediaType] : []),
      enjoyment,
      { minCount: 1, label: (key) => (key === "TV" ? "Series" : "Film") },
    ),
    keywords: buildFacet(inputs, (input) => input.keywords, enjoyment, { minCount: 3, limit: 40 }),
  };

  const totals: TasteTotals = {
    profiled: inputs.length,
    watched: inputs.filter((input) => input.status === "WATCHED").length,
    watching: inputs.filter((input) => input.status === "WATCHING").length,
    dropped: inputs.filter((input) => input.status === "DROPPED").length,
    watchlist: allInputs.filter((input) => input.status === "WATCHLIST").length,
    rated: inputs.filter((input) => input.rating !== null).length,
    withDimensionScores: inputs.filter((input) => input.detailScores !== null).length,
    rewatched: inputs.filter((input) => input.isRewatch).length,
    favorites: inputs.filter((input) => input.favoriteRank !== null).length,
    watchOfYear: inputs.filter((input) => input.isWatchOfYear).length,
    matchedToTmdb: inputs.filter((input) => input.key.startsWith("tmdb:")).length,
  };

  const dimensions = buildDimensionProfile(
    inputs.map((input) => ({
      rating: input.rating,
      detailScores: input.detailScores,
      isRewatch: input.isRewatch,
      favoriteRank: input.favoriteRank,
    })),
    options.normalization,
  );

  const rewatch = buildRewatchProfile(inputs, enjoyment);

  const highlights = {
    favorites: inputs
      .filter((input) => input.favoriteRank !== null)
      .sort(
        (a, b) =>
          (b.favoriteRank ?? 0) - (a.favoriteRank ?? 0) || (b.rating ?? 0) - (a.rating ?? 0),
      )
      .slice(0, 12)
      .map(toHighlight),
    watchOfYear: inputs
      .filter((input) => input.isWatchOfYear)
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
      .map(toHighlight),
    topRated: inputs
      .filter((input) => input.rating !== null)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 12)
      .map(toHighlight),
  };

  const confidence = buildConfidence(totals, inputs);

  const profile: Omit<TasteProfile, "summary"> = {
    version: TASTE_PROFILE_VERSION,
    computedAt: (options.now ?? new Date()).toISOString(),
    totals,
    ratings,
    facets,
    dimensions,
    rewatch,
    highlights,
    confidence,
  };

  return { ...profile, summary: buildSummary(profile) };
}

export { byFrequency };
