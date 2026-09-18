import type { MediaType } from "@/generated/prisma/enums";

export type { MediaType };

/** A person attached to a title. `role` is the character name for cast, the job for crew. */
export interface CreditPerson {
  id: number;
  name: string;
  role: string | null;
  profilePath: string | null;
}

/** The credits blob stored on `Title.credits`. */
export interface TitleCredits {
  cast: CreditPerson[];
  directors: CreditPerson[];
  writers: CreditPerson[];
}

/**
 * What a search result or card needs. Deliberately cheap: TMDB's list endpoints return all of
 * this in one request, with no follow-up calls for credits or keywords.
 */
export interface TitleSummary {
  tmdbId: number;
  mediaType: MediaType;
  name: string;
  /** Release year, or null when TMDB has no date (common for unreleased titles). */
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  popularity: number | null;
  genres: string[];
}

/** Everything the recommendation engine scores against. Requires the detail endpoint. */
export interface TitleDetail extends TitleSummary {
  originalName: string | null;
  tagline: string | null;
  releaseDate: string | null;
  runtime: number | null;
  language: string | null;
  keywords: string[];
  credits: TitleCredits;
  seasonCount: number | null;
  episodeCount: number | null;
}

/** One page of search results. */
export interface SearchResultPage {
  results: TitleSummary[];
  page: number;
  totalPages: number;
  totalResults: number;
}

export const EMPTY_CREDITS: TitleCredits = { cast: [], directors: [], writers: [] };
