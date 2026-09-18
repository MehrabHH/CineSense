/**
 * Maps the columns of an export onto the fields CineSense understands.
 *
 * Notion column names are whatever the person typed, and they get renamed over time. Rather
 * than requiring the file to be restructured before import, every canonical field declares the
 * header spellings it accepts. Matching is case-, space- and punctuation-insensitive, so
 * "Year Released", "year_released" and "Release Year" all resolve to the same field.
 */

export const CANONICAL_FIELDS = [
  "title",
  "originalTitle",
  "year",
  "rating",
  "finishedAt",
  "createdAt",
  "status",
  "type",
  "genres",
  "language",
  "country",
  "crew",
  "cast",
  "standoutCast",
  "favorite",
  "watchOfYear",
  "review",
  "notes",
  "link",
  "episodes",
  "bookGenre",
  "location",
  "overallRating",
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

/**
 * Accepted header spellings per field, most specific first. A header matches at most one field:
 * the first declaration wins, which is why "personal rating" is listed before the looser
 * "rating" alias that would otherwise also capture "overall avg. rating".
 */
export const FIELD_ALIASES: Record<CanonicalField, string[]> = {
  title: ["title", "name", "movie", "show", "film", "movie/show"],
  originalTitle: ["original title", "original name", "native title"],
  year: ["year released", "release year", "released", "year"],
  rating: ["personal rating", "my rating", "score", "rating"],
  overallRating: ["overall avg. rating", "overall average rating", "overall rating", "average"],
  finishedAt: [
    "finished in",
    "date watched",
    "watched on",
    "date finished",
    "finished",
    "watched",
    "date",
  ],
  createdAt: ["created", "created time", "date created", "added"],
  status: ["status", "state", "progress"],
  type: ["type", "media type", "format", "category"],
  genres: ["genre(s)", "genres", "genre", "tags"],
  language: ["language", "languages", "original language"],
  country: ["country of origin", "country", "countries"],
  crew: ["director/writer/visuals", "director", "directed by", "creator", "writer", "directors"],
  cast: ["starring", "cast", "actors", "main cast"],
  standoutCast: ["star(s) of the show", "star of the show", "standout", "favourite actor"],
  favorite: [
    "personal favorite stars",
    "personal favourite stars",
    "favorite",
    "favourite",
    "stars",
  ],
  watchOfYear: ["watch of the year", "film of the year", "show of the year"],
  review: ["review", "thoughts", "write-up", "writeup", "comment", "comments"],
  notes: ["notes", "note", "remarks"],
  link: ["link", "url", "imdb", "imdb link", "letterboxd"],
  episodes: ["episode numbers", "episodes", "episode count", "no. of episodes"],
  bookGenre: ["book genre", "book genres"],
  location: ["primary film location", "filming location", "location"],
};

/**
 * The rating dimensions found in the Cinema Logs export. Each is a 0-10 score for one aspect of
 * a title, and together they say far more about taste than a single overall number: they
 * separate "I liked the story" from "I liked how it looked".
 *
 * Keys are the canonical dimension names stored in `UserTitle.detailScores`.
 */
export const DETAIL_SCORE_ALIASES: Record<string, string[]> = {
  acting: ["acting & characters", "acting and characters", "acting", "characters"],
  visuals: ["visual experience", "visuals", "cinematography"],
  audio: ["auditory exp", "auditory experience", "audio", "sound", "score"],
  dialogue: ["dialogue", "writing"],
  pacing: ["narration and pacing", "narration & pacing", "pacing", "narration"],
  emotionalImpact: ["emotional impact", "emotion"],
  themes: ["themes", "theme"],
  originality: ["originality and creativity", "originality & creativity", "originality"],
  ending: ["ending", "conclusion"],
  rewatchability: ["rewatchability", "rewatch value"],
};

export const DETAIL_SCORE_KEYS = Object.keys(DETAIL_SCORE_ALIASES);

/** Lowercase, strip punctuation and collapse whitespace so header variants compare equal. */
export function normaliseHeader(header: string): string {
  return header
    .replace(/^﻿/, "")
    .toLowerCase()
    .replace(/[_\-]+/g, " ")
    .replace(/[^a-z0-9&.()/ ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ResolvedColumns {
  /** Canonical field -> the exact header text it was found under. */
  fields: Partial<Record<CanonicalField, string>>;
  /** Detail-score dimension -> the exact header text it was found under. */
  detailScores: Record<string, string>;
  /** Headers that matched nothing, preserved so the UI can report what was ignored. */
  unmapped: string[];
}

/**
 * Resolve a file's headers against the alias tables.
 *
 * Detail scores are resolved first: "themes" is a score dimension in this export, not a list of
 * thematic tags, and resolving fields first would let a looser alias claim it.
 */
export function resolveColumns(headers: string[]): ResolvedColumns {
  const fields: Partial<Record<CanonicalField, string>> = {};
  const detailScores: Record<string, string> = {};
  const claimed = new Set<string>();

  const lookup = new Map<string, string>();
  for (const header of headers) {
    const key = normaliseHeader(header);
    if (key && !lookup.has(key)) lookup.set(key, header);
  }

  for (const [dimension, aliases] of Object.entries(DETAIL_SCORE_ALIASES)) {
    for (const alias of aliases) {
      const header = lookup.get(alias);
      if (header && !claimed.has(header)) {
        detailScores[dimension] = header;
        claimed.add(header);
        break;
      }
    }
  }

  for (const field of CANONICAL_FIELDS) {
    for (const alias of FIELD_ALIASES[field]) {
      const header = lookup.get(alias);
      if (header && !claimed.has(header)) {
        fields[field] = header;
        claimed.add(header);
        break;
      }
    }
  }

  return {
    fields,
    detailScores,
    unmapped: headers.filter((header) => header && !claimed.has(header)),
  };
}
