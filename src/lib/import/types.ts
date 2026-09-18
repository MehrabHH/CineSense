import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";

/**
 * A single derived value, recorded with the original it came from.
 *
 * Kept so that a normalisation rule which turns out to be wrong can be identified and reversed
 * against the preserved original, rather than leaving a silently mis-read value with no history.
 */
export interface Transformation {
  /** The normalised field that was produced. */
  field: string;
  /** The source text it was derived from, verbatim. */
  from: string;
  /** The value produced. */
  to: string | number | boolean | null;
  /** The rule that produced it, named so it can be found in the code. */
  rule: string;
}

/** Why a row was classified as it was, so the review UI can explain itself. */
export type StatusOrigin = "explicit" | "inferred-from-date" | "inferred-from-rating" | "default";

/**
 * One import row after normalisation, before any TMDB lookup.
 *
 * This is deliberately a *claim* about the row rather than a database record: `mediaType` may be
 * null when the source was ambiguous, and nothing here is trusted enough to write to
 * `UserTitle` until a title has been matched and, where necessary, confirmed.
 */
export interface NormalisedEntry {
  rowIndex: number;

  title: string;
  originalTitle: string | null;
  year: number | null;

  /** Null when the source type was ambiguous (e.g. "Anime" alone, which may be film or series). */
  mediaType: MediaType | null;
  /** True for books and manga, which have no TMDB equivalent and are skipped rather than matched. */
  isNonScreen: boolean;
  /**
   * True when the row logs a single episode or story arc rather than a whole title
   * ("Episode 474: Congratulations"). TMDB has no searchable title for these, so they are
   * matched against their parent series or left alone rather than searched as written.
   */
  isEpisodeLevel: boolean;

  status: UserTitleStatus;
  statusOrigin: StatusOrigin;
  /** Seen more than once. The export's "++" marker; implies WATCHED. */
  isRewatch: boolean;

  /** 1-10. Null when unrated. */
  rating: number | null;
  /** Per-aspect scores keyed by dimension, e.g. `{ acting: 7.6, pacing: 7.4 }`. */
  detailScores: Record<string, number> | null;

  favoriteRank: number | null;
  isWatchOfYear: boolean;

  watchedAt: Date | null;
  loggedAt: Date | null;

  personalGenres: string[];
  languages: string[];
  countries: string[];
  crew: string[];
  cast: string[];
  standoutCast: string[];

  review: string | null;
  notes: string | null;

  /** Extracted from an IMDb link when present — the only unambiguous way to match a title. */
  imdbId: string | null;
  link: string | null;
  episodeCount: number | null;

  /** Problems worth surfacing rather than failing on, e.g. an unparseable date. */
  warnings: string[];
  /** Every derived value paired with the original it came from. */
  transformations: Transformation[];
}

/** A stable key for spotting the same title twice, within a file or against existing data. */
export interface DedupeKey {
  imdbId: string | null;
  /** Case-folded, punctuation-stripped title. */
  slug: string;
  year: number | null;
  mediaType: MediaType | null;
}

export interface ParsedImport {
  headers: string[];
  /** Canonical fields resolved from the headers, and any headers that matched nothing. */
  mapping: {
    fields: Record<string, string>;
    detailScores: Record<string, string>;
    unmapped: string[];
  };
  entries: NormalisedEntry[];
  /** Rows dropped before normalisation, e.g. a row with no title at all. */
  dropped: { rowIndex: number; reason: string }[];
  /** Groups of entries that look like the same title. */
  duplicateGroups: { key: string; rowIndexes: number[] }[];
  stats: ImportStats;
}

export interface ImportStats {
  totalRows: number;
  dropped: number;
  nonScreen: number;
  screen: number;
  watched: number;
  watching: number;
  paused: number;
  dropped_: number;
  watchlist: number;
  rewatched: number;
  rated: number;
  withDetailScores: number;
  favorites: number;
  watchOfYear: number;
  withImdbId: number;
  ambiguousType: number;
  duplicateRows: number;
  reviewed: number;
}
