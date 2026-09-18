import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { MediaType } from "@/generated/prisma/enums";
import { getTitleDetail } from "@/lib/tmdb/client";
import type { TitleDetail } from "@/lib/types/domain";

import { prisma } from "./prisma";

/**
 * Prisma's JSON input type requires an index signature, which the domain interfaces deliberately do
 * not have — they describe a fixed shape. This narrows the conversion to one place rather than
 * scattering casts through the query.
 */
function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/** How long cached TMDB metadata is trusted before it is refetched. */
const TITLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function toRow(detail: TitleDetail) {
  return {
    tmdbId: detail.tmdbId,
    mediaType: detail.mediaType,
    name: detail.name,
    originalName: detail.originalName,
    overview: detail.overview,
    tagline: detail.tagline,
    posterPath: detail.posterPath,
    backdropPath: detail.backdropPath,
    releaseDate: detail.releaseDate ? new Date(detail.releaseDate) : null,
    runtime: detail.runtime,
    language: detail.language,
    genres: detail.genres,
    keywords: detail.keywords,
    credits: asJson(detail.credits),
    voteAverage: detail.voteAverage,
    voteCount: detail.voteCount,
    popularity: detail.popularity,
    seasonCount: detail.seasonCount,
    episodeCount: detail.episodeCount,
    detailFetchedAt: new Date(),
    fetchedAt: new Date(),
  };
}

/**
 * Return the local `Title` row for a TMDB id, fetching and caching it when missing or stale.
 *
 * Everything that records a user's relationship with a title goes through here, so the recommender
 * can later score against local rows instead of re-querying TMDB for every candidate.
 */
export async function ensureTitle(tmdbId: number, mediaType: MediaType) {
  const existing = await prisma.title.findUnique({
    where: { tmdbId_mediaType: { tmdbId, mediaType } },
  });

  const isFresh =
    existing?.detailFetchedAt !== null &&
    existing !== null &&
    Date.now() - existing.fetchedAt.getTime() < TITLE_TTL_MS;

  if (existing && isFresh) return existing;

  const detail = await getTitleDetail(tmdbId, mediaType);
  const row = toRow(detail);

  return prisma.title.upsert({
    where: { tmdbId_mediaType: { tmdbId, mediaType } },
    create: row,
    update: row,
  });
}
