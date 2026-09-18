import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";
import type { LibraryTasteRow } from "@/lib/taste/adapters";
import { parseDetailScores, type DetailScores } from "@/lib/taste/dimensions";
import type { TitleSummary } from "@/lib/types/domain";

import { prisma } from "./prisma";

/**
 * Reads over a user's library.
 *
 * Every function takes a `userId` explicitly rather than resolving the current user itself. That
 * keeps the data layer usable from a script or a test, and makes it impossible to accidentally
 * write a query that forgets to scope to one user — the parameter has to come from somewhere.
 */

/** A library row joined to enough title metadata to render a card. */
export interface LibraryEntry {
  id: string;
  status: UserTitleStatus;
  rating: number | null;
  review: string | null;
  favoriteRank: number | null;
  isRewatch: boolean;
  isWatchOfYear: boolean;
  detailScores: DetailScores | null;
  personalGenres: string[];
  watchedAt: Date | null;
  createdAt: Date;
  /** The TMDB-matched title, or a stand-in built from what the source recorded. */
  title: TitleSummary;
  /** False when `title` is a stand-in, so the UI can mark the entry as awaiting a match. */
  isMatched: boolean;
}

const TITLE_SELECT = {
  tmdbId: true,
  mediaType: true,
  name: true,
  overview: true,
  posterPath: true,
  backdropPath: true,
  releaseDate: true,
  voteAverage: true,
  voteCount: true,
  popularity: true,
  genres: true,
} as const;

type TitleRow = {
  tmdbId: number;
  mediaType: MediaType;
  name: string;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: Date | null;
  voteAverage: number | null;
  voteCount: number | null;
  popularity: number | null;
  genres: string[];
};

function toSummary(title: TitleRow): TitleSummary {
  return {
    tmdbId: title.tmdbId,
    mediaType: title.mediaType,
    name: title.name,
    year: title.releaseDate ? title.releaseDate.getUTCFullYear() : null,
    overview: title.overview,
    posterPath: title.posterPath,
    backdropPath: title.backdropPath,
    voteAverage: title.voteAverage,
    voteCount: title.voteCount,
    popularity: title.popularity,
    genres: title.genres,
  };
}

interface UserTitleRow {
  id: string;
  sourceName: string | null;
  sourceYear: number | null;
  sourceMediaType: MediaType | null;
  status: UserTitleStatus;
  rating: number | null;
  review: string | null;
  favoriteRank: number | null;
  isRewatch: boolean;
  isWatchOfYear: boolean;
  detailScores: unknown;
  personalGenres: string[];
  watchedAt: Date | null;
  createdAt: Date;
  title: TitleRow | null;
}

/**
 * A summary for an entry with no TMDB match, built from what the source recorded.
 *
 * Without this an unmatched entry could not be listed at all, and the 175 anime titles the export
 * leaves ambiguous would be invisible until matching ran.
 */
function standInSummary(row: UserTitleRow): TitleSummary {
  return {
    // Negative so it can never collide with a real TMDB id, and so a stray link is obviously wrong
    // rather than pointing at an unrelated title.
    tmdbId: -1,
    mediaType: row.sourceMediaType ?? "MOVIE",
    name: row.sourceName ?? "Untitled",
    year: row.sourceYear,
    overview: null,
    posterPath: null,
    backdropPath: null,
    voteAverage: null,
    voteCount: null,
    popularity: null,
    genres: [],
  };
}

function toEntry(row: UserTitleRow): LibraryEntry {
  return {
    id: row.id,
    status: row.status,
    rating: row.rating,
    review: row.review,
    favoriteRank: row.favoriteRank,
    isRewatch: row.isRewatch,
    isWatchOfYear: row.isWatchOfYear,
    detailScores: parseDetailScores(row.detailScores),
    personalGenres: row.personalGenres,
    watchedAt: row.watchedAt,
    createdAt: row.createdAt,
    title: row.title ? toSummary(row.title) : standInSummary(row),
    isMatched: row.title !== null,
  };
}

export async function listByStatus(
  userId: string,
  status: UserTitleStatus | UserTitleStatus[],
): Promise<LibraryEntry[]> {
  const rows = await prisma.userTitle.findMany({
    where: { userId, status: Array.isArray(status) ? { in: status } : status },
    // Most recently watched first, falling back to when the row was added for undated entries.
    orderBy: [{ watchedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      status: true,
      rating: true,
      review: true,
      favoriteRank: true,
      isRewatch: true,
      isWatchOfYear: true,
      detailScores: true,
      personalGenres: true,
      sourceName: true,
      sourceYear: true,
      sourceMediaType: true,
      watchedAt: true,
      createdAt: true,
      title: { select: TITLE_SELECT },
    },
  });

  return rows.map(toEntry);
}

/** The user's relationship with one title, or null. Used to render the right action buttons. */
export async function getEntryForTitle(
  userId: string,
  tmdbId: number,
  mediaType: MediaType,
): Promise<LibraryEntry | null> {
  const row = await prisma.userTitle.findFirst({
    where: { userId, title: { tmdbId, mediaType } },
    select: {
      id: true,
      status: true,
      rating: true,
      review: true,
      favoriteRank: true,
      isRewatch: true,
      isWatchOfYear: true,
      detailScores: true,
      personalGenres: true,
      sourceName: true,
      sourceYear: true,
      sourceMediaType: true,
      watchedAt: true,
      createdAt: true,
      title: { select: TITLE_SELECT },
    },
  });

  return row ? toEntry(row) : null;
}

export interface LibraryCounts {
  watched: number;
  watching: number;
  watchlist: number;
  rated: number;
  withDetailScores: number;
}

export async function getLibraryCounts(userId: string): Promise<LibraryCounts> {
  const [grouped, rated, withScores] = await Promise.all([
    prisma.userTitle.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.userTitle.count({ where: { userId, rating: { not: null } } }),
    // A nullable JSON column needs Prisma's DbNull sentinel; plain `null` is not a valid filter.
    prisma.userTitle.count({ where: { userId, detailScores: { not: Prisma.DbNull } } }),
  ]);

  const byStatus = new Map(grouped.map((row) => [row.status, row._count._all]));

  return {
    watched: byStatus.get("WATCHED") ?? 0,
    watching: byStatus.get("WATCHING") ?? 0,
    watchlist: byStatus.get("WATCHLIST") ?? 0,
    rated,
    withDetailScores: withScores,
  };
}

/**
 * Everything the taste engine needs, in one query.
 *
 * Includes the watchlist so the profile can report how much is queued, and unmatched entries so a
 * library that has not been through TMDB matching still produces a profile. Selecting the source
 * metadata alongside the joined title is what lets the adapter fall back per field.
 */
export async function listForTasteProfile(userId: string): Promise<LibraryTasteRow[]> {
  return prisma.userTitle.findMany({
    where: { userId },
    select: {
      id: true,
      status: true,
      rating: true,
      detailScores: true,
      isRewatch: true,
      isWatchOfYear: true,
      favoriteRank: true,
      personalGenres: true,
      sourceName: true,
      sourceYear: true,
      sourceMediaType: true,
      sourceMetadata: true,
      title: {
        select: {
          tmdbId: true,
          mediaType: true,
          name: true,
          releaseDate: true,
          genres: true,
          keywords: true,
          language: true,
          credits: true,
        },
      },
    },
  });
}
