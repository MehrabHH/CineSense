import "server-only";

import { env } from "@/env";
import type {
  MediaType,
  SearchResultPage,
  TitleDetail,
  TitleSummary,
} from "@/lib/types/domain";

import { fixtureDetail, fixtureSearch, fixtureTrending } from "./fixtures";
import {
  mapMovieDetail,
  mapMultiResults,
  mapTvDetail,
  type GenreLookup,
} from "./mappers";
import type {
  TmdbGenre,
  TmdbMovie,
  TmdbMultiResult,
  TmdbPaginated,
  TmdbTvShow,
} from "./types";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const REQUEST_TIMEOUT_MS = 8_000;
const GENRE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Thrown for any non-2xx TMDB response or transport failure, so callers can degrade gracefully. */
export class TmdbError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(message: string, options: { status: number; path: string; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = "TmdbError";
    this.status = options.status;
    this.path = options.path;
  }
}

interface FetchOptions {
  params?: Record<string, string | number | boolean | undefined>;
  /** Seconds to cache the response for. Omit to bypass the Next.js data cache. */
  revalidate?: number;
}

async function tmdbFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const url = new URL(`${TMDB_BASE_URL}${path}`);

  for (const [key, value] of Object.entries(options.params ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${env.TMDB_ACCESS_TOKEN}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(options.revalidate === undefined
        ? { cache: "no-store" as const }
        : { next: { revalidate: options.revalidate } }),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";
    throw new TmdbError(
      timedOut ? `TMDB request timed out after ${REQUEST_TIMEOUT_MS}ms` : "Could not reach TMDB",
      { status: 0, path, cause },
    );
  }

  if (!response.ok) {
    const hint =
      response.status === 401
        ? " (check TMDB_ACCESS_TOKEN — it must be the v4 API Read Access Token)"
        : response.status === 429
          ? " (rate limited)"
          : "";

    throw new TmdbError(`TMDB responded ${response.status}${hint}`, {
      status: response.status,
      path,
    });
  }

  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// Genre lookup
// ---------------------------------------------------------------------------

let genreCache: { lookup: GenreLookup; loadedAt: number } | null = null;

/**
 * TMDB list endpoints return `genre_ids`, not names, so a lookup table is needed to render
 * genre labels on cards. It changes about once a year, hence the aggressive cache.
 */
export async function getGenreLookup(): Promise<GenreLookup> {
  if (genreCache && Date.now() - genreCache.loadedAt < GENRE_CACHE_TTL_MS) {
    return genreCache.lookup;
  }

  if (env.USE_TMDB_FIXTURES) {
    return new Map<number, string>();
  }

  const [movieGenres, tvGenres] = await Promise.all([
    tmdbFetch<{ genres: TmdbGenre[] }>("/genre/movie/list", { revalidate: 86_400 }),
    tmdbFetch<{ genres: TmdbGenre[] }>("/genre/tv/list", { revalidate: 86_400 }),
  ]);

  const lookup = new Map<number, string>();
  for (const genre of [...movieGenres.genres, ...tvGenres.genres]) {
    lookup.set(genre.id, genre.name);
  }

  genreCache = { lookup, loadedAt: Date.now() };
  return lookup;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type { SearchResultPage };

export async function searchTitles(query: string, page = 1): Promise<SearchResultPage> {
  const trimmed = query.trim();

  if (!trimmed) {
    return { results: [], page: 1, totalPages: 0, totalResults: 0 };
  }

  if (env.USE_TMDB_FIXTURES) {
    return fixtureSearch(trimmed, page);
  }

  const [lookup, response] = await Promise.all([
    getGenreLookup(),
    tmdbFetch<TmdbPaginated<TmdbMultiResult>>("/search/multi", {
      params: { query: trimmed, page, include_adult: false, language: "en-US" },
    }),
  ]);

  return {
    results: mapMultiResults(response.results, lookup),
    page: response.page,
    totalPages: response.total_pages,
    totalResults: response.total_results,
  };
}

export async function getTitleDetail(tmdbId: number, mediaType: MediaType): Promise<TitleDetail> {
  if (env.USE_TMDB_FIXTURES) {
    return fixtureDetail(tmdbId, mediaType);
  }

  const lookup = await getGenreLookup();

  // One request instead of three: TMDB inlines credits and keywords via append_to_response.
  const params = { append_to_response: "credits,keywords", language: "en-US" };

  if (mediaType === "MOVIE") {
    const movie = await tmdbFetch<TmdbMovie>(`/movie/${tmdbId}`, { params, revalidate: 604_800 });
    return mapMovieDetail(movie, lookup);
  }

  const show = await tmdbFetch<TmdbTvShow>(`/tv/${tmdbId}`, { params, revalidate: 604_800 });
  return mapTvDetail(show, lookup);
}

/** Used for empty states and cold-start suggestions, before a taste profile exists. */
export async function getTrendingTitles(): Promise<TitleSummary[]> {
  if (env.USE_TMDB_FIXTURES) {
    return fixtureTrending();
  }

  const [lookup, response] = await Promise.all([
    getGenreLookup(),
    tmdbFetch<TmdbPaginated<TmdbMultiResult>>("/trending/all/week", {
      params: { language: "en-US" },
      revalidate: 3_600,
    }),
  ]);

  return mapMultiResults(response.results, lookup);
}
