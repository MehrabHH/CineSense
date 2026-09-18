import "server-only";

import type { MediaType } from "@/generated/prisma/enums";
import { parseSourceMetadata } from "@/lib/taste/adapters";
import type { TitleCredits } from "@/lib/types/domain";

import type { Candidate } from "./types";

/**
 * Where candidates come from.
 *
 * Retrieval is separated from scoring behind this shape so a new source — TMDB discovery, a
 * collaborative-filtering neighbourhood, an embedding index — is added by producing `Candidate[]`
 * rather than by touching the scorer. Scoring several hundred candidates is cheap; finding the right
 * few hundred is the hard part, and it is the part most likely to be replaced.
 */
export interface CandidateSource {
  name: string;
  load(): Promise<Candidate[]>;
}

interface TitleRow {
  tmdbId: number;
  mediaType: MediaType;
  name: string;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: Date | null;
  genres: string[];
  keywords: string[];
  language: string | null;
  credits: unknown;
  voteAverage: number | null;
  voteCount: number | null;
  popularity: number | null;
}

function credits(value: unknown): TitleCredits {
  if (!value || typeof value !== "object") return { cast: [], directors: [], writers: [] };
  const record = value as Partial<TitleCredits>;
  return {
    cast: Array.isArray(record.cast) ? record.cast : [],
    directors: Array.isArray(record.directors) ? record.directors : [],
    writers: Array.isArray(record.writers) ? record.writers : [],
  };
}

/** Convert a cached TMDB title row into a candidate. */
export function candidateFromTitle(row: TitleRow, source = "local"): Candidate {
  const people = credits(row.credits);

  return {
    key: `tmdb:${row.mediaType}:${row.tmdbId}`,
    tmdbId: row.tmdbId,
    mediaType: row.mediaType,
    name: row.name,
    year: row.releaseDate ? row.releaseDate.getUTCFullYear() : null,
    overview: row.overview,
    posterPath: row.posterPath,
    backdropPath: row.backdropPath,
    genres: row.genres,
    keywords: row.keywords,
    crew: [...people.directors, ...people.writers].map((person) => person.name),
    cast: people.cast.map((person) => person.name),
    languages: row.language ? [row.language] : [],
    countries: [],
    voteAverage: row.voteAverage,
    voteCount: row.voteCount,
    popularity: row.popularity,
    onWatchlist: false,
    source,
  };
}

/**
 * Candidates from a user's own watchlist.
 *
 * Useful as a "what should I watch next from my list" source, but weak for content-based scoring in
 * practice: people record metadata for what they have watched, not for what they have queued, so
 * these rows are usually little more than a name. Included because a name-only candidate still
 * matches on its media type and can be enriched once TMDB matching runs.
 */
export function candidateFromWatchlistRow(row: {
  id: string;
  sourceName: string | null;
  sourceYear: number | null;
  sourceMediaType: MediaType | null;
  sourceMetadata: unknown;
  personalGenres: string[];
}): Candidate | null {
  if (!row.sourceName) return null;

  const metadata = parseSourceMetadata(row.sourceMetadata);

  return {
    key: `local:${row.id}`,
    tmdbId: null,
    mediaType: row.sourceMediaType,
    name: row.sourceName,
    year: row.sourceYear,
    overview: null,
    posterPath: null,
    backdropPath: null,
    genres: [...row.personalGenres, ...metadata.genres],
    keywords: metadata.keywords,
    crew: metadata.crew,
    cast: metadata.cast,
    languages: metadata.languages,
    countries: metadata.countries,
    voteAverage: null,
    voteCount: null,
    popularity: null,
    onWatchlist: true,
    source: "watchlist",
  };
}
