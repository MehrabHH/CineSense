import type { MediaType, UserTitleStatus } from "@/generated/prisma/enums";

import {
  DETAIL_SCORE_KEYS,
  resolveColumns,
  type CanonicalField,
  type ResolvedColumns,
} from "./fieldMap";
import type { DedupeKey, NormalisedEntry, StatusOrigin, Transformation } from "./types";

// ---------------------------------------------------------------------------
// Scalar parsing
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

/**
 * Parse the date formats Notion exports: "September 17, 2026" and
 * "August 1, 2026 10:21 AM". Deliberately not `new Date(string)`, whose handling of these forms
 * varies by engine and locale; a wrong-by-a-day watch date would quietly skew recency weighting.
 */
export function parseNotionDate(input: string): Date | null {
  const value = input.trim();
  if (!value) return null;

  const match = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i.exec(value);
  if (!match) return null;

  const month = MONTHS[match[1].toLowerCase()];
  if (month === undefined) return null;

  const day = Number(match[2]);
  const year = Number(match[3]);

  let hour = match[4] ? Number(match[4]) : 0;
  const minute = match[5] ? Number(match[5]) : 0;
  const meridiem = match[6]?.toUpperCase();

  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;

  const date = new Date(Date.UTC(year, month, day, hour, minute));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Parse a 0-10 score. Returns null for blanks and for values outside a plausible range. */
export function parseScore(input: string): number | null {
  const value = Number.parseFloat(input.trim());
  if (!Number.isFinite(value)) return null;
  if (value <= 0 || value > 10) return null;
  return Math.round(value * 100) / 100;
}

export function parseYear(input: string): number | null {
  const match = /(\d{4})/.exec(input);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1870 && year <= 2100 ? year : null;
}

/** Split a comma-separated Notion multi-select or text list. */
export function splitList(input: string): string[] {
  return input
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

const STAR = "\u2B50";
/** Emoji variation selector; the export writes each star as U+2B50 followed by it. */
const VARIATION_SELECTOR = "\uFE0F";

/**
 * Count favourite stars.
 *
 * The export uses U+2B50 with a variation selector, and some rows hold several comma-separated
 * groups, apparently one per season. The strongest group is taken as the rank, since a later
 * rewatch opinion reflects the current view better than an average across seasons would.
 */
export function parseFavoriteRank(input: string): number | null {
  if (!input.includes(STAR)) return null;

  const groups = input.split(",");
  let best = 0;

  for (const group of groups) {
    const count = [...group].filter((char) => char === STAR).length;
    if (count > best) best = count;
  }

  if (best === 0) return null;
  return Math.min(best, 5);
}

export function extractImdbId(input: string): string | null {
  const match = /\b(tt\d{5,})\b/.exec(input);
  return match ? match[1] : null;
}

/** Strip the star markers the export appends to its people fields. */
function cleanPeople(input: string): string[] {
  return splitList(input)
    .map((name) => name.replace(new RegExp(`${STAR}|${VARIATION_SELECTOR}`, "g"), "").trim())
    .filter((name) => name.length > 1);
}

// ---------------------------------------------------------------------------
// Type and status classification
// ---------------------------------------------------------------------------

const NON_SCREEN_TYPES = new Set(["reads", "read", "manga", "book", "books", "novel"]);
const TV_TYPES = new Set([
  "tv series", "tv show", "tv", "series", "reality tv", "tv episode/arc", "drama",
]);
const MOVIE_TYPES = new Set(["movie", "movie series", "film"]);
const EPISODE_TYPES = new Set(["tv episode/arc", "tv episode", "episode", "arc"]);

export interface TypeClassification {
  mediaType: MediaType | null;
  isNonScreen: boolean;
  isEpisodeLevel: boolean;
}

/**
 * Classify the multi-valued `Type` column, e.g. "Anime, Movie" or "Animated, TV Show".
 *
 * "Anime" and "Animated" describe how something was made, not whether it is a film or a series,
 * so on their own they leave the media type unresolved rather than guessing. An unresolved type
 * becomes a review item instead of a coin flip, because guessing wrong sends the TMDB lookup to
 * the wrong endpoint entirely.
 */
export function classifyType(input: string, options: { title?: string; episodeCount?: number | null } = {}): TypeClassification {
  const tokens = splitList(input).map((token) => token.toLowerCase());

  // "Episode 474: Congratulations" is a row about one episode, not a title TMDB can be searched for.
  const isEpisodeLevel =
    tokens.some((token) => EPISODE_TYPES.has(token)) ||
    /^episode\s+\d+/i.test((options.title ?? "").trim());

  if (tokens.some((token) => NON_SCREEN_TYPES.has(token))) {
    return { mediaType: null, isNonScreen: true, isEpisodeLevel };
  }
  if (tokens.some((token) => TV_TYPES.has(token))) {
    return { mediaType: "TV", isNonScreen: false, isEpisodeLevel };
  }
  if (tokens.some((token) => MOVIE_TYPES.has(token))) {
    return { mediaType: "MOVIE", isNonScreen: false, isEpisodeLevel };
  }

  // "Anime" and "Animated" say how something was made, not whether it is a film or a series. An
  // episode count settles it; otherwise the type stays unresolved and both TMDB endpoints are
  // searched, which is cheaper than guessing and correcting later.
  if ((options.episodeCount ?? 0) > 1) {
    return { mediaType: "TV", isNonScreen: false, isEpisodeLevel };
  }

  return { mediaType: null, isNonScreen: false, isEpisodeLevel };
}

const STATUS_MAP: Record<string, UserTitleStatus> = {
  completed: "WATCHED",
  watched: "WATCHED",
  finished: "WATCHED",
  ongoing: "WATCHING",
  watching: "WATCHING",
  paused: "PAUSED",
  "on hold": "PAUSED",
  dropped: "DROPPED",
  abandoned: "DROPPED",
  watchlist: "WATCHLIST",
  planned: "WATCHLIST",
  "to watch": "WATCHLIST",
};

/**
 * Markers meaning "watched, and watched again".
 *
 * In the Cinema Logs export "++" is a rewatch marker, not a ranking or a recommendation: the
 * title has been seen at least twice. It therefore implies WATCHED even when no finish date was
 * recorded, and a rewatch stays distinguishable from an ordinary watch because repeat viewing is
 * one of the strongest possible signals of preference.
 */
const REWATCH_MARKERS = new Set(["++", "rewatch", "rewatched"]);

export interface StatusClassification {
  status: UserTitleStatus;
  origin: StatusOrigin;
  isRewatch: boolean;
}

/**
 * Decide a lifecycle status.
 *
 * The export's `Status` column mostly describes *intent* — over half the watched titles leave it
 * blank and record a "Finished in" date instead. So a date, or a rating, is stronger evidence of
 * having watched something than an empty status is of not having watched it. Order matters here:
 * an explicit status always wins, and only then is evidence used.
 */
export function classifyStatus(options: {
  rawStatus: string;
  watchedAt: Date | null;
  rating: number | null;
  hasDetailScores: boolean;
}): StatusClassification {
  const raw = options.rawStatus.trim().toLowerCase();

  if (REWATCH_MARKERS.has(raw)) {
    return { status: "WATCHED", origin: "explicit", isRewatch: true };
  }

  const mapped = STATUS_MAP[raw];
  if (mapped) {
    return { status: mapped, origin: "explicit", isRewatch: false };
  }

  if (options.watchedAt) {
    return { status: "WATCHED", origin: "inferred-from-date", isRewatch: false };
  }

  if (options.rating !== null || options.hasDetailScores) {
    return { status: "WATCHED", origin: "inferred-from-rating", isRewatch: false };
  }

  return { status: "WATCHLIST", origin: "default", isRewatch: false };
}

// ---------------------------------------------------------------------------
// Row normalisation
// ---------------------------------------------------------------------------

function cell(row: Record<string, string>, header: string | undefined): string {
  if (!header) return "";
  return (row[header] ?? "").trim();
}

export function normaliseRow(
  row: Record<string, string>,
  columns: ResolvedColumns,
  rowIndex: number,
): NormalisedEntry | null {
  const get = (field: CanonicalField) => cell(row, columns.fields[field]);

  const title = get("title");
  if (!title) return null;

  const warnings: string[] = [];
  const transformations: Transformation[] = [];

  /** Record a derived value only when the source was non-empty, so the log stays meaningful. */
  const note = (
    field: string,
    from: string,
    to: string | number | boolean | null,
    rule: string,
  ) => {
    if (from.trim().length > 0) transformations.push({ field, from, to, rule });
  };

  const detailScores: Record<string, number> = {};
  for (const dimension of DETAIL_SCORE_KEYS) {
    const header = columns.detailScores[dimension];
    if (!header) continue;
    const score = parseScore(cell(row, header));
    if (score !== null) detailScores[dimension] = score;
  }
  const hasDetailScores = Object.keys(detailScores).length > 0;

  const rawFinished = get("finishedAt");
  const watchedAt = parseNotionDate(rawFinished);
  if (rawFinished && !watchedAt) {
    warnings.push(`Could not read the watch date "${rawFinished}".`);
  }

  const rating = parseScore(get("rating"));
  note("rating", get("rating"), rating, "parseScore");

  const episodeCount = Number.parseInt(get("episodes"), 10) || null;
  const { mediaType, isNonScreen, isEpisodeLevel } = classifyType(get("type"), {
    title,
    episodeCount,
  });
  note("mediaType", get("type"), mediaType, "classifyType");

  const bookGenre = get("bookGenre");

  const { status, origin, isRewatch } = classifyStatus({
    rawStatus: get("status"),
    watchedAt,
    rating,
    hasDetailScores,
  });
  // Status is the most consequential derived field and the most often inferred, so the rule that
  // produced it is always recorded, even when the source column was blank.
  transformations.push({
    field: "status",
    from: get("status"),
    to: status,
    rule: `classifyStatus:${origin}`,
  });
  if (isRewatch) {
    transformations.push({
      field: "isRewatch",
      from: get("status"),
      to: true,
      rule: "classifyStatus:rewatch-marker",
    });
  }

  if (!mediaType && !isNonScreen && !bookGenre) {
    warnings.push("Type does not say whether this is a film or a series; both will be searched.");
  }
  if (isEpisodeLevel) {
    warnings.push("Logged as a single episode or arc rather than a whole title.");
  }

  const link = get("link");
  const favoriteRank = parseFavoriteRank(get("favorite"));
  const year = parseYear(get("year"));
  const imdbId = extractImdbId(link);

  note("favoriteRank", get("favorite"), favoriteRank, "parseFavoriteRank");
  note("year", get("year"), year, "parseYear");
  note("watchedAt", rawFinished, watchedAt ? watchedAt.toISOString() : null, "parseNotionDate");
  note("imdbId", link, imdbId, "extractImdbId");

  return {
    rowIndex,
    title,
    originalTitle: get("originalTitle") || null,
    year,
    mediaType,
    // A book genre is decisive even when `Type` says nothing.
    isNonScreen: isNonScreen || Boolean(bookGenre),
    isEpisodeLevel,
    status,
    statusOrigin: origin,
    isRewatch,
    rating,
    detailScores: hasDetailScores ? detailScores : null,
    favoriteRank,
    isWatchOfYear: /^(yes|true|y)$/i.test(get("watchOfYear")),
    watchedAt,
    loggedAt: parseNotionDate(get("createdAt")),
    personalGenres: splitList(get("genres")),
    languages: splitList(get("language")),
    countries: splitList(get("country")),
    crew: cleanPeople(get("crew")),
    cast: cleanPeople(get("cast")),
    standoutCast: cleanPeople(get("standoutCast")),
    review: get("review") || null,
    notes: get("notes") || null,
    imdbId,
    link: link || null,
    episodeCount,
    warnings,
    transformations,
  };
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

/**
 * Case-fold and strip punctuation so spelling variants collapse ("pursuit of jade" / "Pursuit of
 * Jade", "KGF" / "KGF").
 *
 * Leading articles are deliberately kept. Dropping them would merge "A Taxi Driver" (2017, Korean)
 * into "Taxi Driver" (1976), and a false duplicate is worse than a missed one here: duplicates are
 * only ever flagged for review, whereas a wrongly merged row loses a title outright.
 */
export function titleSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    // A year written into the title ("Andhadhun (2018)") is metadata, not part of the name.
    .replace(/\((\d{4})\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dedupeKey(entry: NormalisedEntry): DedupeKey {
  return {
    imdbId: entry.imdbId,
    slug: titleSlug(entry.title),
    year: entry.year,
    mediaType: entry.mediaType,
  };
}

/**
 * A string key for grouping likely-identical entries.
 *
 * An IMDb id is conclusive on its own. Otherwise the slug is combined with the media type but
 * *not* the year, because the same title is often logged once with a year and once without, and
 * including the year would hide exactly the duplicate pair worth reviewing.
 */
export function dedupeGroupKey(entry: NormalisedEntry): string {
  if (entry.imdbId) return `imdb:${entry.imdbId}`;
  return `slug:${titleSlug(entry.title)}|${entry.mediaType ?? "?"}`;
}

export { resolveColumns };
