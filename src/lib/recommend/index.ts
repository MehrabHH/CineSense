import type { TasteInput, TasteProfile } from "@/lib/taste/types";

import { buildReferenceSets } from "./features";
import { buildExclusionSet, isExcluded, isOnWatchlist, type ExclusionEntry } from "./exclude";
import { scoreCandidates } from "./score";
import {
  becauseYouLiked,
  byMediaType,
  forYou,
  hiddenGems,
  moreLikeThis,
  outsideComfortZone,
} from "./strategies";
import type { Candidate, RecommendationResult, SignalWeights } from "./types";
import { resolveWeights } from "./weights";

export * from "./types";
export { DEFAULT_WEIGHTS, COLD_START_WEIGHTS, SIGNAL_LABELS, resolveWeights } from "./weights";
export { buildExclusionSet, isExcluded, isOnWatchlist } from "./exclude";
export { measureDiversity, diversify } from "./diversity";
export { scoreCandidate, scoreCandidates, toMatchPercentage } from "./score";
export { significantContributions } from "./explain";
export { buildReferenceSets, exemplarWeight } from "./features";
export { moreLikeThis } from "./strategies";

export interface RecommendOptions {
  profile: TasteProfile;
  /** The same inputs the profile was built from. Similarity needs individual titles. */
  history: TasteInput[];
  candidates: Candidate[];
  /** Everything already in the user's library, with its status. */
  library: ExclusionEntry[];
  weights?: Partial<SignalWeights>;
  /** Items per category. */
  limit?: number;
  /** Anchor an extra "more like this" category to a specific title. */
  seedTitle?: string;
}

/**
 * The full pipeline: exclude, score, categorise, diversify, explain.
 *
 * Pure apart from the candidates handed in, so the whole thing is testable from literals and a UI can
 * never end up doing its own arithmetic.
 */
export function recommend(options: RecommendOptions): RecommendationResult {
  const limit = options.limit ?? 12;
  const exclusions = buildExclusionSet(options.library);

  // Exclusion happens before scoring: there is no point spending signal work on something the user
  // has already seen, and it guarantees a watched title cannot leak through a later stage.
  const eligible: Candidate[] = [];
  let excluded = 0;

  for (const candidate of options.candidates) {
    if (isExcluded(candidate, exclusions)) {
      excluded += 1;
      continue;
    }
    // Watchlisted titles stay eligible but are marked, so the UI can present them as a reminder
    // rather than as a discovery.
    eligible.push(
      isOnWatchlist(candidate, exclusions) ? { ...candidate, onWatchlist: true } : candidate,
    );
  }

  const viewed = options.profile.totals.profiled;
  const { weights, coldStart } = resolveWeights(viewed, options.weights);

  const references = buildReferenceSets(options.history, options.profile);
  const { scored } = scoreCandidates(eligible, {
    profile: options.profile,
    history: options.history,
    weights,
    references,
  });

  const context = { scored, profile: options.profile, limit };

  const categories = [
    forYou(context),
    ...(options.seedTitle ? [moreLikeThis(context, options.seedTitle)] : []),
    ...becauseYouLiked(context),
    hiddenGems(context),
    outsideComfortZone(context),
    byMediaType(context, "MOVIE"),
    byMediaType(context, "TV"),
  ];

  const sources: Record<string, number> = {};
  for (const candidate of eligible) {
    sources[candidate.source] = (sources[candidate.source] ?? 0) + 1;
  }

  return {
    // A category with neither items nor an explanation has nothing to say; drop it.
    categories: categories.filter((item) => item.items.length > 0 || item.note),
    coldStart,
    diagnostics: {
      candidatesConsidered: eligible.length,
      excluded,
      profileConfidence: options.profile.confidence.overall,
      weights,
      sources,
    },
  };
}
