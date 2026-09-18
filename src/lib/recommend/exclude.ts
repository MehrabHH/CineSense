import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";
import { titleSlug } from "@/lib/import/normalize";

import type { Candidate } from "./types";

/**
 * Deciding what must never be recommended.
 *
 * Matching on a title id alone is not enough here. An imported library is unmatched — its rows carry
 * a name and no TMDB id — so an id-only check would happily recommend a film the user logged years
 * ago. Exclusion therefore also compares normalised names, using the same slug the importer uses for
 * duplicate detection.
 */

/** Statuses that mean "already seen, or deliberately not wanted". */
const EXCLUDED_STATUSES = new Set<UserTitleStatus>([
  "WATCHED",
  "WATCHING",
  "PAUSED",
  "DROPPED",
  "DISMISSED",
]);

export interface ExclusionEntry {
  status: UserTitleStatus;
  tmdbId: number | null;
  mediaType: MediaType | null;
  name: string;
}

export interface ExclusionSet {
  /** `MOVIE:27205` for matched rows. */
  ids: Set<string>;
  /** `slug|MOVIE`, and a bare slug for rows with no media type. */
  slugs: Set<string>;
  /** Watchlisted titles stay eligible but are flagged, so they read as a reminder. */
  watchlistIds: Set<string>;
  watchlistSlugs: Set<string>;
  size: number;
}

function idKey(tmdbId: number | null, mediaType: MediaType | null): string | null {
  if (tmdbId === null) return null;
  return `${mediaType ?? "?"}:${tmdbId}`;
}

function slugKeys(name: string, mediaType: MediaType | null): string[] {
  const slug = titleSlug(name);
  if (!slug) return [];
  // The bare slug catches rows whose media type was never recorded, which is common in a diary.
  return mediaType ? [`${slug}|${mediaType}`, slug] : [slug];
}

export function buildExclusionSet(entries: ExclusionEntry[]): ExclusionSet {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  const watchlistIds = new Set<string>();
  const watchlistSlugs = new Set<string>();

  for (const entry of entries) {
    const id = idKey(entry.tmdbId, entry.mediaType);
    const keys = slugKeys(entry.name, entry.mediaType);

    if (EXCLUDED_STATUSES.has(entry.status)) {
      if (id) ids.add(id);
      for (const key of keys) slugs.add(key);
    } else if (entry.status === "WATCHLIST") {
      if (id) watchlistIds.add(id);
      for (const key of keys) watchlistSlugs.add(key);
    }
  }

  return { ids, slugs, watchlistIds, watchlistSlugs, size: ids.size + slugs.size };
}

export function isExcluded(candidate: Candidate, exclusions: ExclusionSet): boolean {
  const id = idKey(candidate.tmdbId, candidate.mediaType);
  if (id && exclusions.ids.has(id)) return true;

  for (const key of slugKeys(candidate.name, candidate.mediaType)) {
    if (exclusions.slugs.has(key)) return true;
  }

  return false;
}

export function isOnWatchlist(candidate: Candidate, exclusions: ExclusionSet): boolean {
  const id = idKey(candidate.tmdbId, candidate.mediaType);
  if (id && exclusions.watchlistIds.has(id)) return true;

  for (const key of slugKeys(candidate.name, candidate.mediaType)) {
    if (exclusions.watchlistSlugs.has(key)) return true;
  }

  return false;
}
