import { z } from "zod";

import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";
import type { NormalisedEntry } from "@/lib/import/types";
import type { TitleCredits } from "@/lib/types/domain";

import { toLanguageCode } from "@/lib/utils/language";

import { parseDetailScores } from "./dimensions";
import type { TasteInput } from "./types";

/**
 * Adapters from stored rows, or from a freshly parsed export, into the engine's input shape.
 *
 * Keeping these separate from the engine is what lets an unmatched diary entry and a TMDB-matched
 * title contribute to the same profile. Adding another source later means writing another function
 * here, not changing how anything is computed.
 */

/**
 * What the source said about a title, kept on `UserTitle.sourceMetadata` for entries with no TMDB
 * match. Validated on read because it is JSON, and a shape change should degrade to "missing" rather
 * than throw on an old row.
 */
export const sourceMetadataSchema = z.object({
  genres: z.array(z.string()).default([]),
  crew: z.array(z.string()).default([]),
  cast: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  countries: z.array(z.string()).default([]),
  keywords: z.array(z.string()).default([]),
});

export type SourceMetadata = z.infer<typeof sourceMetadataSchema>;

const EMPTY_SOURCE_METADATA: SourceMetadata = {
  genres: [],
  crew: [],
  cast: [],
  languages: [],
  countries: [],
  keywords: [],
};

export function parseSourceMetadata(value: unknown): SourceMetadata {
  if (value === null || value === undefined) return EMPTY_SOURCE_METADATA;
  const parsed = sourceMetadataSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_SOURCE_METADATA;
}

function parseCredits(value: unknown): TitleCredits | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<TitleCredits>;
  return {
    cast: Array.isArray(record.cast) ? record.cast : [],
    directors: Array.isArray(record.directors) ? record.directors : [],
    writers: Array.isArray(record.writers) ? record.writers : [],
  };
}

/** The row shape `listForTasteProfile` returns. Declared so the adapter is checked against it. */
export interface LibraryTasteRow {
  id: string;
  status: UserTitleStatus;
  rating: number | null;
  detailScores: unknown;
  isRewatch: boolean;
  isWatchOfYear: boolean;
  favoriteRank: number | null;
  personalGenres: string[];
  sourceName: string | null;
  sourceYear: number | null;
  sourceMediaType: MediaType | null;
  sourceMetadata: unknown;
  title: {
    tmdbId: number;
    mediaType: MediaType;
    name: string;
    releaseDate: Date | null;
    genres: string[];
    keywords: string[];
    language: string | null;
    credits: unknown;
  } | null;
}

/**
 * Prefer TMDB metadata where a match exists, and fall back to what the diary recorded otherwise.
 *
 * The fallback is not a lesser path: for the unmatched portion of a library it is the only evidence
 * there is, and dropping it would bias the profile towards whatever TMDB happens to resolve.
 */
export function fromLibraryRow(row: LibraryTasteRow): TasteInput {
  const source = parseSourceMetadata(row.sourceMetadata);
  const credits = parseCredits(row.title?.credits);

  const year = row.title?.releaseDate
    ? row.title.releaseDate.getUTCFullYear()
    : (row.sourceYear ?? null);

  return {
    key: row.title ? `tmdb:${row.title.mediaType}:${row.title.tmdbId}` : `local:${row.id}`,
    name: row.title?.name ?? row.sourceName ?? "Untitled",
    year,
    mediaType: row.title?.mediaType ?? row.sourceMediaType ?? null,
    status: row.status,
    rating: row.rating,
    detailScores: parseDetailScores(row.detailScores),
    isRewatch: row.isRewatch,
    isWatchOfYear: row.isWatchOfYear,
    favoriteRank: row.favoriteRank,
    genres: row.title?.genres?.length ? row.title.genres : source.genres,
    personalGenres: row.personalGenres,
    directors: credits?.directors.length
      ? credits.directors.map((person) => person.name)
      : source.crew,
    cast: credits?.cast.length ? credits.cast.map((person) => person.name) : source.cast,
    // TMDB gives a code, the diary gives a name; both become a code so they form one facet.
    languages: (row.title?.language ? [row.title.language] : source.languages)
      .map(toLanguageCode)
      .filter((code): code is string => code !== null),
    countries: source.countries,
    keywords: row.title?.keywords?.length ? row.title.keywords : source.keywords,
  };
}

export function fromLibraryRows(rows: LibraryTasteRow[]): TasteInput[] {
  return rows.map(fromLibraryRow);
}

/**
 * Build inputs straight from a parsed export, with nothing stored.
 *
 * Used to check the engine against a real file before any of it reaches the database, and to preview
 * what importing would do to a profile.
 */
export function fromNormalisedEntry(entry: NormalisedEntry): TasteInput {
  return {
    key: `row:${entry.rowIndex}`,
    name: entry.title,
    year: entry.year,
    mediaType: entry.mediaType,
    status: entry.status,
    rating: entry.rating,
    detailScores: entry.detailScores,
    isRewatch: entry.isRewatch,
    isWatchOfYear: entry.isWatchOfYear,
    favoriteRank: entry.favoriteRank,
    genres: [],
    personalGenres: entry.personalGenres,
    directors: entry.crew,
    cast: [...entry.cast, ...entry.standoutCast],
    languages: entry.languages
      .map(toLanguageCode)
      .filter((code): code is string => code !== null),
    countries: entry.countries,
    keywords: [],
  };
}

export function fromNormalisedEntries(entries: NormalisedEntry[]): TasteInput[] {
  return entries.filter((entry) => !entry.isNonScreen).map(fromNormalisedEntry);
}
