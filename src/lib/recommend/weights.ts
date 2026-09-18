import type { SignalWeights } from "./types";

/**
 * Default signal weights.
 *
 * Signals are not equally informative, so they are not equally weighted. The ordering below is a
 * starting hypothesis, chosen for reasons rather than tuned on data — there is no held-out set to
 * tune against yet — and every value is overridable per call so tuning later changes a config rather
 * than the engine.
 *
 * Reasoning for the larger ones:
 *  - `similarityToLoved` leads because it is the only signal that sees a title as a whole rather than
 *    as one attribute at a time, and because the reference set it compares against is weighted by the
 *    per-aspect dimensions, which is how those enter the score at all.
 *  - `personalGenres` outranks `genres` because the user's own vocabulary is far more specific:
 *    "Psychological" and "Coming-of-Age" separate titles that TMDB files identically under Drama.
 *  - `similarityToRewatched` is high despite a smaller sample, because a rewatch is a costlier
 *    endorsement than any rating.
 *
 * And the smaller ones:
 *  - `popularityFit` and `era` are weak because they describe circumstance more than taste.
 *  - `cast` sits below `crew`: an actor appears in wildly varied work, while a director's films tend
 *    to share sensibility.
 */
export const DEFAULT_WEIGHTS: SignalWeights = {
  similarityToLoved: 1.6,
  personalGenres: 1.4,
  similarityToRewatched: 1.2,
  keywords: 1.1,
  genres: 1.0,
  crew: 0.9,
  language: 0.7,
  cast: 0.6,
  mediaType: 0.5,
  country: 0.5,
  qualityPrior: 0.5,
  era: 0.4,
  popularityFit: 0.3,
};

/**
 * Weights for a user with almost no history.
 *
 * Personal signals are near-silenced rather than trusted at low sample, and public reception carries
 * the list. Presenting a confident personalised ranking from four titles would be a lie the UI then
 * has to apologise for.
 */
export const COLD_START_WEIGHTS: SignalWeights = {
  similarityToLoved: 0.4,
  personalGenres: 0.5,
  similarityToRewatched: 0.2,
  keywords: 0.3,
  genres: 0.5,
  crew: 0.2,
  language: 0.2,
  cast: 0.1,
  mediaType: 0.3,
  country: 0.1,
  qualityPrior: 2.0,
  popularityFit: 1.2,
  era: 0.1,
};

/** Below this many viewed titles the profile cannot carry a ranking on its own. */
export const COLD_START_THRESHOLD = 12;

export function resolveWeights(
  viewedCount: number,
  overrides?: Partial<SignalWeights>,
): { weights: SignalWeights; coldStart: boolean } {
  const coldStart = viewedCount < COLD_START_THRESHOLD;
  const base = coldStart ? COLD_START_WEIGHTS : DEFAULT_WEIGHTS;
  return { weights: { ...base, ...overrides }, coldStart };
}

/** Human-readable labels, used in the score breakdown. */
export const SIGNAL_LABELS: Record<keyof SignalWeights, string> = {
  personalGenres: "Your genre labels",
  genres: "Genres",
  keywords: "Themes and keywords",
  crew: "People behind the camera",
  cast: "Cast",
  language: "Language",
  country: "Country",
  era: "Release era",
  mediaType: "Film or series",
  similarityToLoved: "Similar to titles you loved",
  similarityToRewatched: "Similar to titles you rewatched",
  qualityPrior: "Critical reception",
  popularityFit: "Popularity fit",
};
