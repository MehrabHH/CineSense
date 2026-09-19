import "server-only";

import { env } from "@/env";
import type {
  MediaType,
  SearchResultPage,
  TitleDetail,
  TitleSummary,
} from "@/lib/types/domain";

import { TmdbError } from "./errors";
import { tmdbLimiter, withRetry } from "./rateLimit";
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

export { TmdbError };

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const REQUEST_TIMEOUT_MS = 8_000;
const GENRE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface FetchOptions {
  params?: Record<string, string | number | boolean | undefined>;
  /** Seconds to cache the response for. Omit to bypass the Next.js data cache. */
  revalidate?: number;
}

/**
 * Every TMDB call goes through here, and therefore through the shared limiter and retry policy.
 * Putting it at this level means a new endpoint cannot accidentally bypass them.
 */
export async function tmdbFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  return tmdbLimiter.run(() => withRetry(() => tmdbFetchOnce<T>(path, options)));
}

async function tmdbFetchOnce<T>(path: string, options: FetchOptions = {}): Promise<T> {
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

// ---------------------------------------------------------------------------
// Matching and retrieval
// ---------------------------------------------------------------------------

/**
 * The fields candidate scoring needs.
 *
 * Deliberately not `TitleSummary`: matching has to compare against the *original* title and language,
 * which the domain summary drops because the UI has no use for them. Matching a Korean film by its
 * English title alone is exactly the mistake this avoids.
 */
export interface TmdbCandidate {
  tmdbId: number;
  mediaType: MediaType;
  name: string;
  originalName: string | null;
  originalLanguage: string | null;
  year: number | null;
  popularity: number | null;
  voteAverage: number | null;
  voteCount: number | null;
  countries: string[];
}

interface RawSearchItem {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  popularity?: number | null;
  vote_average?: number | null;
  vote_count?: number | null;
  origin_country?: string[];
}

function yearOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const year = Number.parseInt(value.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function toCandidate(item: RawSearchItem, mediaType: MediaType): TmdbCandidate {
  return {
    tmdbId: item.id,
    mediaType,
    name: (mediaType === "MOVIE" ? item.title : item.name) ?? "",
    originalName: (mediaType === "MOVIE" ? item.original_title : item.original_name) ?? null,
    originalLanguage: item.original_language ?? null,
    year: yearOf(mediaType === "MOVIE" ? item.release_date : item.first_air_date),
    popularity: item.popularity ?? null,
    voteAverage: item.vote_average ?? null,
    voteCount: item.vote_count ?? null,
    countries: item.origin_country ?? [],
  };
}

export interface SearchOptions {
  year?: number | null;
  /** ISO-639-1 hint. TMDB cannot filter by it, but it widens which titles are indexed. */
  language?: string | null;
}

/** Search one media type. Returns raw candidates for scoring, never mapped domain objects. */
export async function searchCandidates(
  query: string,
  mediaType: MediaType,
  options: SearchOptions = {},
): Promise<TmdbCandidate[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const segment = mediaType === "MOVIE" ? "movie" : "tv";
  const yearParam = mediaType === "MOVIE" ? "primary_release_year" : "first_air_date_year";

  const response = await tmdbFetch<{ results: RawSearchItem[] }>(`/search/${segment}`, {
    params: {
      query: trimmed,
      include_adult: false,
      [yearParam]: options.year ?? undefined,
    },
    revalidate: 86_400,
  });

  return (response.results ?? []).map((item) => toCandidate(item, mediaType));
}

/**
 * Resolve an IMDb id. The only lookup that is conclusive on its own, so it is always tried first
 * when the source recorded a link.
 */
export async function findByImdbId(imdbId: string): Promise<TmdbCandidate | null> {
  const response = await tmdbFetch<{
    movie_results?: RawSearchItem[];
    tv_results?: RawSearchItem[];
  }>(`/find/${imdbId}`, {
    params: { external_source: "imdb_id" },
    revalidate: 604_800,
  });

  const movie = response.movie_results?.[0];
  if (movie) return toCandidate(movie, "MOVIE");

  const tv = response.tv_results?.[0];
  if (tv) return toCandidate(tv, "TV");

  return null;
}

/** Titles TMDB considers similar to one the user already rated highly. */
export async function getSimilarCandidates(
  tmdbId: number,
  mediaType: MediaType,
): Promise<TmdbCandidate[]> {
  const segment = mediaType === "MOVIE" ? "movie" : "tv";

  const [similar, recommended] = await Promise.all([
    tmdbFetch<{ results: RawSearchItem[] }>(`/${segment}/${tmdbId}/similar`, {
      revalidate: 604_800,
    }).catch(() => ({ results: [] as RawSearchItem[] })),
    tmdbFetch<{ results: RawSearchItem[] }>(`/${segment}/${tmdbId}/recommendations`, {
      revalidate: 604_800,
    }).catch(() => ({ results: [] as RawSearchItem[] })),
  ]);

  return [...(similar.results ?? []), ...(recommended.results ?? [])].map((item) =>
    toCandidate(item, mediaType),
  );
}

export interface DiscoverOptions {
  mediaType: MediaType;
  /** TMDB genre ids. */
  genreIds?: number[];
  language?: string | null;
  minVoteCount?: number;
  yearFrom?: number | null;
  yearTo?: number | null;
  page?: number;
  sortBy?: string;
}

/** Profile-driven discovery, for pulling in candidates the user has never touched. */
export async function discoverCandidates(options: DiscoverOptions): Promise<TmdbCandidate[]> {
  const segment = options.mediaType === "MOVIE" ? "movie" : "tv";
  const isMovie = options.mediaType === "MOVIE";

  const response = await tmdbFetch<{ results: RawSearchItem[] }>(`/discover/${segment}`, {
    params: {
      include_adult: false,
      sort_by: options.sortBy ?? "vote_average.desc",
      "vote_count.gte": options.minVoteCount ?? 200,
      with_genres: options.genreIds?.length ? options.genreIds.join(",") : undefined,
      with_original_language: options.language ?? undefined,
      [isMovie ? "primary_release_date.gte" : "first_air_date.gte"]: options.yearFrom
        ? `${options.yearFrom}-01-01`
        : undefined,
      [isMovie ? "primary_release_date.lte" : "first_air_date.lte"]: options.yearTo
        ? `${options.yearTo}-12-31`
        : undefined,
      page: options.page ?? 1,
    },
    revalidate: 86_400,
  });

  return (response.results ?? []).map((item) => toCandidate(item, options.mediaType));
}

/** Genre name -> TMDB id, the inverse of the lookup used for display. */
export async function getGenreIdsByName(): Promise<Map<string, number>> {
  const lookup = await getGenreLookup();
  const inverse = new Map<string, number>();
  for (const [id, name] of lookup) {
    const key = name.toLowerCase();
    if (!inverse.has(key)) inverse.set(key, id);
  }
  return inverse;
}
