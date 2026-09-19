/**
 * Raw TMDB response shapes, narrowed to the fields this app reads.
 *
 * These mirror the wire format (snake_case, `title` for movies vs `name` for TV) and never
 * leak past `mappers.ts` — the rest of the app only sees the domain types.
 */

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string | null;
  profile_path?: string | null;
  order?: number;
}

export interface TmdbCrewMember {
  id: number;
  name: string;
  job?: string | null;
  department?: string | null;
  profile_path?: string | null;
}

export interface TmdbCredits {
  cast?: TmdbCastMember[];
  crew?: TmdbCrewMember[];
}

export interface TmdbKeywords {
  /** Movies use `keywords`, TV uses `results`. TMDB is inconsistent here. */
  keywords?: TmdbGenre[];
  results?: TmdbGenre[];
}

/** Shared fields across movie and TV payloads, list and detail alike. */
interface TmdbTitleBase {
  id: number;
  overview?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number | null;
  vote_count?: number | null;
  popularity?: number | null;
  original_language?: string | null;
  genre_ids?: number[];
  genres?: TmdbGenre[];
  tagline?: string | null;
  credits?: TmdbCredits;
  keywords?: TmdbKeywords;
}

export interface TmdbMovie extends TmdbTitleBase {
  media_type?: "movie";
  title: string;
  original_title?: string | null;
  release_date?: string | null;
  runtime?: number | null;
}

export interface TmdbTvShow extends TmdbTitleBase {
  media_type?: "tv";
  name: string;
  original_name?: string | null;
  first_air_date?: string | null;
  episode_run_time?: number[] | null;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  /** TMDB credits series creators here rather than as a "Director" crew job. */
  created_by?: TmdbCastMember[];
}

/** `/search/multi` also returns people, which this app ignores. */
export interface TmdbPersonResult {
  media_type: "person";
  id: number;
  name: string;
}

export type TmdbMultiResult =
  | (TmdbMovie & { media_type: "movie" })
  | (TmdbTvShow & { media_type: "tv" })
  | TmdbPersonResult;

export interface TmdbPaginated<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export function isMovieResult(result: TmdbMultiResult): result is TmdbMovie & { media_type: "movie" } {
  return result.media_type === "movie";
}

export function isTvResult(result: TmdbMultiResult): result is TmdbTvShow & { media_type: "tv" } {
  return result.media_type === "tv";
}
