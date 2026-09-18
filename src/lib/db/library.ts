import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";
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
  title: TitleSummary;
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
  title: TitleRow;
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
    title: toSummary(row.title),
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

/** Everything the taste engine needs, in one query. */
export async function listForTasteProfile(userId: string) {
  return prisma.userTitle.findMany({
    where: { userId, status: { in: ["WATCHED", "WATCHING", "DROPPED"] } },
    select: {
      rating: true,
      detailScores: true,
      isRewatch: true,
      favoriteRank: true,
      status: true,
      personalGenres: true,
      title: { select: { ...TITLE_SELECT, keywords: true, credits: true, language: true } },
    },
  });
}
