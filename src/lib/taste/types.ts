import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";

import type { DetailScores } from "./dimensions";
import type { DimensionProfile } from "./dimensionAffinity";
import type { NormalizationStrategy, RatingDistribution } from "./rating";

/**
 * One title as the taste engine sees it.
 *
 * Deliberately flat and source-agnostic. The same shape is produced from a TMDB-matched library row
 * and from an unmatched diary entry, so the profile does not care where a signal came from and new
 * sources can be added by writing another adapter rather than touching the engine.
 */
export interface TasteInput {
  /** Stable identifier for deduplication and for linking back to a row. */
  key: string;
  name: string;
  year: number | null;
  mediaType: MediaType | null;
  status: UserTitleStatus;

  rating: number | null;
  detailScores: DetailScores | null;

  isRewatch: boolean;
  isWatchOfYear: boolean;
  favoriteRank: number | null;

  /** TMDB's genre vocabulary, when the title has been matched. */
  genres: string[];
  /** The user's own genre vocabulary, which is usually more specific. */
  personalGenres: string[];
  directors: string[];
  cast: string[];
  languages: string[];
  countries: string[];
  keywords: string[];
}

/**
 * One value within a facet — a genre, a director, a decade.
 *
 * Both a raw and a confidence-weighted preference figure are kept. Ranking on the raw figure would
 * put a director seen twice above one seen thirty times purely on noise, and hiding the raw figure
 * would make the weighted one impossible to interpret.
 */
export interface FacetItem {
  key: string;
  label: string;
  /** Titles in the profile carrying this value. */
  count: number;
  /** Share of profiled titles, 0-1. */
  share: number;
  /** Mean rating of those titles, where rated. */
  averageRating: number | null;
  /**
   * How much more (or less) this user enjoys titles carrying this value than their own baseline,
   * roughly -1 to 1. Unshrunk, so a small sample can look extreme.
   */
  lift: number;
  /** `lift` shrunk towards zero by sample size. This is what ranking uses. */
  weightedLift: number;
  /** 0-1 from sample size. */
  confidence: number;
}

export interface FacetSet {
  genres: FacetItem[];
  personalGenres: FacetItem[];
  directors: FacetItem[];
  actors: FacetItem[];
  languages: FacetItem[];
  countries: FacetItem[];
  eras: FacetItem[];
  mediaTypes: FacetItem[];
  keywords: FacetItem[];
}

export interface RatingBucket {
  /** Lower bound of the bucket, inclusive. */
  from: number;
  to: number;
  count: number;
}

export interface RatingProfile {
  distribution: RatingDistribution;
  histogram: RatingBucket[];
  normalizer: {
    strategy: NormalizationStrategy;
    neutral: number;
    description: string;
  };
  /** True when the user never uses the bottom of the nominal scale. */
  usesCompressedScale: boolean;
}

export interface RewatchProfile {
  rewatched: number;
  /** Share of watched titles that were rewatched, 0-1. */
  rate: number;
  averageRatingRewatched: number | null;
  averageRatingSingleWatch: number | null;
  /** Genres over-represented among rewatches, most distinctive first. */
  topGenres: FacetItem[];
}

export interface TitleHighlight {
  key: string;
  name: string;
  year: number | null;
  mediaType: MediaType | null;
  rating: number | null;
  favoriteRank: number | null;
  isRewatch: boolean;
  isWatchOfYear: boolean;
  genres: string[];
}

export interface TasteTotals {
  profiled: number;
  watched: number;
  watching: number;
  dropped: number;
  watchlist: number;
  rated: number;
  withDimensionScores: number;
  rewatched: number;
  favorites: number;
  watchOfYear: number;
  matchedToTmdb: number;
}

/** How much of the profile should be believed, and why. */
export interface TasteConfidence {
  /** 0-1 overall. */
  overall: number;
  /** Plain-language reasons the figure is not higher. */
  caveats: string[];
}

export interface TasteProfile {
  version: string;
  computedAt: string;
  totals: TasteTotals;
  ratings: RatingProfile;
  facets: FacetSet;
  dimensions: DimensionProfile;
  rewatch: RewatchProfile;
  highlights: {
    favorites: TitleHighlight[];
    watchOfYear: TitleHighlight[];
    topRated: TitleHighlight[];
  };
  confidence: TasteConfidence;
  /** Generated sentences, each backed by a computed figure. Never hardcoded. */
  summary: string[];
}
