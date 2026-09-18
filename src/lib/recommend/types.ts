import type { MediaType } from "@/generated/prisma/enums";

/**
 * A title that could be recommended.
 *
 * Kept deliberately close to `TasteInput` in shape but without any user-specific fields: a candidate
 * is something nobody has watched yet, so it carries metadata and public reception only.
 */
export interface Candidate {
  /** Stable key. `tmdb:MOVIE:27205` for matched titles. */
  key: string;
  tmdbId: number | null;
  mediaType: MediaType | null;
  name: string;
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;

  genres: string[];
  keywords: string[];
  crew: string[];
  cast: string[];
  languages: string[];
  countries: string[];

  voteAverage: number | null;
  voteCount: number | null;
  popularity: number | null;

  /** Already saved for later. Eligible, but surfaced as a reminder rather than a discovery. */
  onWatchlist: boolean;
  /** Where the candidate came from, for debugging retrieval. */
  source: string;
}

export const SIGNAL_KEYS = [
  "personalGenres",
  "genres",
  "keywords",
  "crew",
  "cast",
  "language",
  "country",
  "era",
  "mediaType",
  "similarityToLoved",
  "similarityToRewatched",
  "qualityPrior",
  "popularityFit",
] as const;

export type SignalKey = (typeof SIGNAL_KEYS)[number];

/** What one signal contributed, and the evidence behind it. */
export interface SignalContribution {
  signal: SignalKey;
  /** The signal's own verdict, roughly -1 to 1, before weighting. */
  raw: number;
  weight: number;
  /** `raw * weight`, scaled for display. Summed to produce the score. */
  points: number;
  /**
   * The specific values that drove it — genre names, people, titles. Explanations are built only
   * from these, so a recommendation can never cite a reason the scorer did not actually use.
   */
  evidence: string[];
  /** 0-1. How much history stands behind this signal for this candidate. */
  confidence: number;
}

export interface ScoredCandidate {
  candidate: Candidate;
  /** Sum of weighted points. Unbounded, used for ranking. */
  total: number;
  /** 0-100, for display. A monotone mapping of `total`. */
  match: number;
  contributions: SignalContribution[];
  /** Generated from the top contributions. Never generic. */
  explanation: string;
  /** Set when diversity selection demoted this candidate, with how much. */
  diversityPenalty?: number;
}

export type SignalWeights = Record<SignalKey, number>;

export interface RecommendationCategory {
  key: string;
  title: string;
  /** Shown under the heading; describes what the category selected for. */
  description: string;
  items: ScoredCandidate[];
  /** Present when the category could not be filled, explaining why. */
  note?: string;
}

export interface RecommendationResult {
  categories: RecommendationCategory[];
  /** True when the profile is too thin to personalise, so quality signals led instead. */
  coldStart: boolean;
  diagnostics: {
    candidatesConsidered: number;
    excluded: number;
    profileConfidence: number;
    weights: SignalWeights;
    sources: Record<string, number>;
  };
}
