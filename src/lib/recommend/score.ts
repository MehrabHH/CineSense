import type { TasteProfile } from "@/lib/taste/types";

import { buildExplanation } from "./explain";
import { buildReferenceSets, type ReferenceSets } from "./features";
import { scoreSignals, type SignalContext } from "./signals";
import type { Candidate, ScoredCandidate, SignalWeights } from "./types";

/**
 * Combining signals into one score.
 *
 * The total is an unbounded sum of weighted points, which is what ranking uses. The displayed match
 * percentage is a separate, monotone mapping of that total: a logistic curve, because a linear
 * mapping would make the number depend on whichever candidate happened to score highest in this
 * particular batch, and the same title would then show a different percentage in a different list.
 */

/** Total points at which a candidate reads as a 50% match. */
const MATCH_MIDPOINT = 12;
/** Controls how quickly the percentage climbs. Larger is flatter. */
const MATCH_SPREAD = 14;

export function toMatchPercentage(total: number): number {
  const logistic = 1 / (1 + Math.exp(-(total - MATCH_MIDPOINT) / MATCH_SPREAD));
  return Math.round(logistic * 100);
}

export function scoreCandidate(candidate: Candidate, context: SignalContext): ScoredCandidate {
  const contributions = scoreSignals(candidate, context);
  const total = contributions.reduce((sum, item) => sum + item.points, 0);

  return {
    candidate,
    total,
    match: toMatchPercentage(total),
    contributions,
    explanation: buildExplanation(candidate, contributions, context.profile),
  };
}

export interface ScoreBatchOptions {
  profile: TasteProfile;
  /** The same inputs the profile was built from; similarity needs individual titles. */
  history: Parameters<typeof buildReferenceSets>[0];
  weights: SignalWeights;
  references?: ReferenceSets;
}

export function scoreCandidates(
  candidates: Candidate[],
  options: ScoreBatchOptions,
): { scored: ScoredCandidate[]; references: ReferenceSets } {
  const references = options.references ?? buildReferenceSets(options.history, options.profile);
  const context: SignalContext = { profile: options.profile, references, weights: options.weights };

  const scored = candidates.map((candidate) => scoreCandidate(candidate, context));
  scored.sort((a, b) => b.total - a.total);

  return { scored, references };
}
