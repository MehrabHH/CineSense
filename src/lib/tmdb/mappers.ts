import { EMPTY_CREDITS, type CreditPerson, type TitleCredits, type TitleDetail, type TitleSummary } from "@/lib/types/domain";

import {
  isMovieResult,
  isTvResult,
  type TmdbCredits,
  type TmdbGenre,
  type TmdbKeywords,
  type TmdbMovie,
  type TmdbMultiResult,
  type TmdbTvShow,
} from "./types";

/** Maps TMDB genre ids to names. List endpoints return ids only; detail endpoints return objects. */
export type GenreLookup = ReadonlyMap<number, string>;

const MAX_CAST = 8;

function yearFromDate(date: string | null | undefined): number | null {
  if (!date) return null;
  const year = Number.parseInt(date.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function resolveGenres(
  genres: TmdbGenre[] | undefined,
  genreIds: number[] | undefined,
  lookup: GenreLookup,
): string[] {
  if (genres?.length) {
    return genres.map((genre) => genre.name);
  }
  if (!genreIds?.length) return [];
  return genreIds.map((id) => lookup.get(id)).filter((name): name is string => Boolean(name));
}

function normaliseKeywords(keywords: TmdbKeywords | undefined): string[] {
  // Movies return `keywords.keywords`; TV returns `keywords.results`.
  const list = keywords?.keywords ?? keywords?.results ?? [];
  return list.map((keyword) => keyword.name.toLowerCase());
}

function mapCredits(credits: TmdbCredits | undefined): TitleCredits {
  if (!credits) return EMPTY_CREDITS;

  const cast: CreditPerson[] = (credits.cast ?? [])
    .slice()
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER))
    .slice(0, MAX_CAST)
    .map((member) => ({
      id: member.id,
      name: member.name,
      role: member.character ?? null,
      profilePath: member.profile_path ?? null,
    }));

  const crew = credits.crew ?? [];

  const pickCrew = (predicate: (job: string, department: string) => boolean): CreditPerson[] => {
    const seen = new Set<number>();
    const people: CreditPerson[] = [];

    for (const member of crew) {
      const job = member.job ?? "";
      const department = member.department ?? "";
      if (!predicate(job, department) || seen.has(member.id)) continue;

      seen.add(member.id);
      people.push({
        id: member.id,
        name: member.name,
        role: job || department || null,
        profilePath: member.profile_path ?? null,
      });
    }

    return people;
  };

  return {
    cast,
    // TV shows credit "Creator"/"Executive Producer" rather than "Director" per episode.
    directors: pickCrew((job) => job === "Director" || job === "Creator"),
    writers: pickCrew(
      (job, department) =>
        job === "Writer" || job === "Screenplay" || job === "Story" || department === "Writing",
    ),
  };
}

export function mapMovieSummary(movie: TmdbMovie, lookup: GenreLookup): TitleSummary {
  return {
    tmdbId: movie.id,
    mediaType: "MOVIE",
    name: movie.title,
    year: yearFromDate(movie.release_date),
    overview: movie.overview ?? null,
    posterPath: movie.poster_path ?? null,
    backdropPath: movie.backdrop_path ?? null,
    voteAverage: movie.vote_average ?? null,
    voteCount: movie.vote_count ?? null,
    popularity: movie.popularity ?? null,
    genres: resolveGenres(movie.genres, movie.genre_ids, lookup),
  };
}

export function mapTvSummary(show: TmdbTvShow, lookup: GenreLookup): TitleSummary {
  return {
    tmdbId: show.id,
    mediaType: "TV",
    name: show.name,
    year: yearFromDate(show.first_air_date),
    overview: show.overview ?? null,
    posterPath: show.poster_path ?? null,
    backdropPath: show.backdrop_path ?? null,
    voteAverage: show.vote_average ?? null,
    voteCount: show.vote_count ?? null,
    popularity: show.popularity ?? null,
    genres: resolveGenres(show.genres, show.genre_ids, lookup),
  };
}

/** Drops person results, which `/search/multi` mixes in with titles. */
export function mapMultiResults(results: TmdbMultiResult[], lookup: GenreLookup): TitleSummary[] {
  const titles: TitleSummary[] = [];

  for (const result of results) {
    if (isMovieResult(result)) {
      titles.push(mapMovieSummary(result, lookup));
    } else if (isTvResult(result)) {
      titles.push(mapTvSummary(result, lookup));
    }
  }

  return titles;
}

export function mapMovieDetail(movie: TmdbMovie, lookup: GenreLookup): TitleDetail {
  return {
    ...mapMovieSummary(movie, lookup),
    originalName: movie.original_title ?? null,
    tagline: movie.tagline ?? null,
    releaseDate: movie.release_date ?? null,
    runtime: movie.runtime ?? null,
    language: movie.original_language ?? null,
    keywords: normaliseKeywords(movie.keywords),
    credits: mapCredits(movie.credits),
    seasonCount: null,
    episodeCount: null,
  };
}

export function mapTvDetail(show: TmdbTvShow, lookup: GenreLookup): TitleDetail {
  const credits = mapCredits(show.credits);

  /*
   * A series has no "Director" in its crew — TMDB lists the people who made it under `created_by`,
   * and per-episode directors only appear on episode records. Without this, every series in a
   * library would report no crew at all, and the crew signal would quietly only ever see films.
   */
  const creators: CreditPerson[] = (show.created_by ?? []).map((person) => ({
    id: person.id,
    name: person.name,
    role: "Creator",
    profilePath: person.profile_path ?? null,
  }));

  const seen = new Set(creators.map((person) => person.id));
  const directors = [
    ...creators,
    ...credits.directors.filter((person) => !seen.has(person.id)),
  ];

  return {
    ...mapTvSummary(show, lookup),
    originalName: show.original_name ?? null,
    tagline: show.tagline ?? null,
    releaseDate: show.first_air_date ?? null,
    // TV runtime is per-episode and sometimes lists several values; the first is typical.
    runtime: show.episode_run_time?.[0] ?? null,
    language: show.original_language ?? null,
    keywords: normaliseKeywords(show.keywords),
    credits: { ...credits, directors },
    seasonCount: show.number_of_seasons ?? null,
    episodeCount: show.number_of_episodes ?? null,
  };
}
