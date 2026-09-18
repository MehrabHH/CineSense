import { parseCsv } from "./csv";
import { resolveColumns } from "./fieldMap";
import { dedupeGroupKey, normaliseRow } from "./normalize";
import type { ImportStats, NormalisedEntry, ParsedImport } from "./types";

export * from "./types";
export { parseCsv, parseCsvMatrix } from "./csv";
export { resolveColumns, DETAIL_SCORE_KEYS } from "./fieldMap";
export {
  classifyStatus,
  classifyType,
  dedupeGroupKey,
  dedupeKey,
  extractImdbId,
  parseFavoriteRank,
  parseNotionDate,
  parseScore,
  parseYear,
  splitList,
  titleSlug,
} from "./normalize";

function buildStats(entries: NormalisedEntry[], dropped: number, duplicateRows: number): ImportStats {
  const screen = entries.filter((entry) => !entry.isNonScreen);
  const count = (predicate: (entry: NormalisedEntry) => boolean) => screen.filter(predicate).length;

  return {
    totalRows: entries.length + dropped,
    dropped,
    nonScreen: entries.length - screen.length,
    screen: screen.length,
    watched: count((entry) => entry.status === "WATCHED"),
    watching: count((entry) => entry.status === "WATCHING"),
    paused: count((entry) => entry.status === "PAUSED"),
    dropped_: count((entry) => entry.status === "DROPPED"),
    watchlist: count((entry) => entry.status === "WATCHLIST"),
    rewatched: count((entry) => entry.isRewatch),
    rated: count((entry) => entry.rating !== null),
    withDetailScores: count((entry) => entry.detailScores !== null),
    favorites: count((entry) => entry.favoriteRank !== null),
    watchOfYear: count((entry) => entry.isWatchOfYear),
    withImdbId: count((entry) => entry.imdbId !== null),
    ambiguousType: count((entry) => entry.mediaType === null),
    duplicateRows,
    reviewed: count((entry) => Boolean(entry.review)),
  };
}

/**
 * Parse a Notion-style CSV export into normalised entries.
 *
 * Pure: no database, no network, no filesystem. That keeps it testable against the real export
 * and means matching against TMDB stays a separate, explicitly triggered step — parsing a file
 * never mutates the user's history as a side effect.
 */
/**
 * Version of the normalisation rules.
 *
 * Stored on every import run. When a rule is corrected, this is what identifies which runs were
 * produced by the old logic and should be re-derived from their preserved raw rows.
 *
 * Bump on any change that alters how a source value is interpreted.
 */
export const NORMALIZER_VERSION = "2026.09.18-1";

export function parseCinemaDiaryCsv(text: string): ParsedImport {
  const { headers, rows } = parseCsv(text);
  const columns = resolveColumns(headers);

  const entries: NormalisedEntry[] = [];
  const dropped: { rowIndex: number; reason: string }[] = [];

  rows.forEach((row, index) => {
    const entry = normaliseRow(row, columns, index);
    if (entry) {
      entries.push(entry);
    } else {
      dropped.push({ rowIndex: index, reason: "No title" });
    }
  });

  const groups = new Map<string, number[]>();
  for (const entry of entries) {
    if (entry.isNonScreen) continue;
    const key = dedupeGroupKey(entry);
    const existing = groups.get(key);
    if (existing) {
      existing.push(entry.rowIndex);
    } else {
      groups.set(key, [entry.rowIndex]);
    }
  }

  const duplicateGroups = [...groups.entries()]
    .filter(([, rowIndexes]) => rowIndexes.length > 1)
    .map(([key, rowIndexes]) => ({ key, rowIndexes }));

  const duplicateRows = duplicateGroups.reduce(
    (total, group) => total + group.rowIndexes.length - 1,
    0,
  );

  return {
    headers,
    mapping: {
      fields: columns.fields as Record<string, string>,
      detailScores: columns.detailScores,
      unmapped: columns.unmapped,
    },
    entries,
    dropped,
    duplicateGroups,
    stats: buildStats(entries, dropped.length, duplicateRows),
  };
}
