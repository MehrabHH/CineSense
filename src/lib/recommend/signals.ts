import type { FacetItem, TasteProfile } from "@/lib/taste/types";

import {
  candidateTokens,
  cosineSimilarity,
  overlappingTitles,
  type ReferenceSets,
} from "./features";
import type { Candidate, SignalContribution, SignalKey, SignalWeights } from "./types";

/**
 * The signal scorers.
 *
 * Each is a pure function of (candidate, profile, references) returning its own verdict in roughly
 * -1 to 1 plus the evidence behind it. Nothing here reads the database or the clock, so the whole
 * scoring stage is reproducible and testable from literals.
 *
 * Every facet signal reads `weightedLift` — preference over the user's own baseline, already shrunk
 * by sample size — and never `count`. That is the distinction between "watches a lot of drama" and
 * "enjoys drama": someone with 543 dramas gets no push towards drama unless they also rate it above
 * their own average, and a genre seen three times cannot outvote one seen fifty.
 */

export interface SignalContext {
  profile: TasteProfile;
  references: ReferenceSets;
  weights: SignalWeights;
}

/** Points are scaled so a strong single signal contributes a double-digit number, for readability. */
const POINT_SCALE = 10;

function contribution(
  signal: SignalKey,
  raw: number,
  evidence: string[],
  confidence: number,
  weights: SignalWeights,
): SignalContribution {
  const weight = weights[signal];
  const bounded = Math.max(-1, Math.min(1, raw));

  return {
    signal,
    raw: bounded,
    weight,
    points: bounded * weight * POINT_SCALE,
    evidence,
    confidence: Math.max(0, Math.min(1, confidence)),
  };
}

/**
 * Score a candidate's values against a facet of the profile.
 *
 * Matched values are averaged rather than summed, so a candidate listing eight genres cannot
 * out-score a focused one simply by carrying more labels.
 */
function facetSignal(
  signal: SignalKey,
  values: string[],
  facet: FacetItem[],
  context: SignalContext,
): SignalContribution {
  if (values.length === 0 || facet.length === 0) {
    return contribution(signal, 0, [], 0, context.weights);
  }

  const byKey = new Map(facet.map((item) => [item.key, item]));
  const matches: { item: FacetItem; label: string }[] = [];

  for (const value of values) {
    const item = byKey.get(value.trim().toLowerCase());
    if (item) matches.push({ item, label: item.label });
  }

  if (matches.length === 0) {
    return contribution(signal, 0, [], 0, context.weights);
  }

  const totalLift = matches.reduce((sum, match) => sum + match.item.weightedLift, 0);
  const meanLift = totalLift / matches.length;

  // Lifts land well inside [-1, 1] in practice; x3 brings a meaningful preference up to scale
  // without letting one facet saturate the signal on its own.
  const raw = meanLift * 3;

  const evidence = matches
    .filter((match) => match.item.weightedLift > 0)
    .sort((a, b) => b.item.weightedLift - a.item.weightedLift)
    .slice(0, 3)
    .map((match) => match.label);

  const confidence =
    matches.reduce((sum, match) => sum + match.item.confidence, 0) / matches.length;

  return contribution(signal, raw, evidence, confidence, context.weights);
}

function eraSignal(candidate: Candidate, context: SignalContext): SignalContribution {
  if (candidate.year === null) return contribution("era", 0, [], 0, context.weights);

  const decade = `${Math.floor(candidate.year / 10) * 10}s`;
  return facetSignal("era", [decade], context.profile.facets.eras, context);
}

function mediaTypeSignal(candidate: Candidate, context: SignalContext): SignalContribution {
  if (!candidate.mediaType) return contribution("mediaType", 0, [], 0, context.weights);
  return facetSignal("mediaType", [candidate.mediaType], context.profile.facets.mediaTypes, context);
}

/**
 * Public reception, as a mild prior.
 *
 * Deliberately weak and deliberately not the user's own scale: this is what other people thought,
 * which is useful for breaking ties and for carrying a cold-start list, but it is not taste. Titles
 * with few votes are pulled towards neutral rather than trusted.
 */
function qualityPrior(candidate: Candidate, context: SignalContext): SignalContribution {
  const { voteAverage, voteCount } = candidate;
  if (voteAverage === null || voteAverage <= 0) {
    return contribution("qualityPrior", 0, [], 0, context.weights);
  }

  // Centred at 6.5, which is roughly the middle of TMDB's effective range.
  const raw = (voteAverage - 6.5) / 2.5;
  const credibility = Math.min(1, (voteCount ?? 0) / 500);

  return contribution(
    "qualityPrior",
    raw * credibility,
    credibility > 0.2 ? [`rated ${voteAverage.toFixed(1)} on TMDB`] : [],
    credibility,
    context.weights,
  );
}

/**
 * Whether the candidate's popularity matches the kind of thing this user watches.
 *
 * Someone whose history is full of obscure titles should not be handed blockbusters, and vice versa.
 * Absent any popularity data this stays silent rather than guessing.
 */
function popularityFit(candidate: Candidate, context: SignalContext): SignalContribution {
  if (candidate.popularity === null || candidate.popularity <= 0) {
    return contribution("popularityFit", 0, [], 0, context.weights);
  }

  // Log-scaled: popularity is heavy-tailed, so raw values would make one blockbuster dwarf everything.
  const scaled = Math.log10(candidate.popularity + 1) / 3;
  const raw = Math.max(-1, Math.min(1, (scaled - 0.5) * 1.2));

  return contribution("popularityFit", raw, [], 0.5, context.weights);
}

function similaritySignal(
  signal: "similarityToLoved" | "similarityToRewatched",
  candidate: Candidate,
  context: SignalContext,
): SignalContribution {
  const reference =
    signal === "similarityToLoved" ? context.references.loved : context.references.rewatched;

  const tokenSet = candidateTokens(candidate);
  const similarity = cosineSimilarity(reference, tokenSet);

  if (similarity <= 0) return contribution(signal, 0, [], 0, context.weights);

  const overlaps = overlappingTitles(reference, tokenSet, 3);

  /*
   * Cosine against a large weighted centroid stays small in absolute terms, so it is stretched to
   * occupy a usable part of the range.
   *
   * `tanh` rather than a hard clamp. Clamping made every candidate above a low cosine threshold tie
   * at exactly 1.0, which silently destroyed the signal for any library small enough for cosines to
   * run high — the ranking then fell through to weaker signals without anything indicating why. A
   * saturating but strictly monotone curve keeps the bounded range while guaranteeing that a better
   * match always scores above a worse one.
   */
  const raw = Math.tanh(similarity * 4);

  const evidence = overlaps.map((entry) =>
    entry.rating !== null ? `${entry.name} (${entry.rating.toFixed(1)})` : entry.name,
  );

  const confidence = Math.min(1, reference.contributors.length / 15);

  return contribution(signal, raw, evidence, confidence, context.weights);
}

/** Score every signal for one candidate. */
export function scoreSignals(candidate: Candidate, context: SignalContext): SignalContribution[] {
  const { profile } = context;

  return [
    facetSignal("personalGenres", candidate.genres, profile.facets.personalGenres, context),
    facetSignal("genres", candidate.genres, profile.facets.genres, context),
    facetSignal("keywords", candidate.keywords, profile.facets.keywords, context),
    facetSignal("crew", candidate.crew, profile.facets.directors, context),
    facetSignal("cast", candidate.cast, profile.facets.actors, context),
    facetSignal("language", candidate.languages, profile.facets.languages, context),
    facetSignal("country", candidate.countries, profile.facets.countries, context),
    eraSignal(candidate, context),
    mediaTypeSignal(candidate, context),
    similaritySignal("similarityToLoved", candidate, context),
    similaritySignal("similarityToRewatched", candidate, context),
    qualityPrior(candidate, context),
    popularityFit(candidate, context),
  ];
}
