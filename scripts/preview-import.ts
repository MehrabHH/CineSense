/**
 * Dry-run an import and print what it would do. Reads the file and writes nothing anywhere.
 *
 *   npm run import:preview -- "C:\\Users\\USER\\Cinema Logs ….csv"
 *
 * Exists so the classification rules can be checked against the real export before any of it is
 * allowed near the database.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { parseCinemaDiaryCsv } from "../src/lib/import/index";
import type { NormalisedEntry } from "../src/lib/import/types";

const file = process.argv[2];

if (!file) {
  console.error("Usage: npm run import:preview -- <path-to-export.csv>");
  process.exit(1);
}

const text = readFileSync(file, "utf8");
const result = parseCinemaDiaryCsv(text);
const { stats, mapping } = result;

const rule = (label = "") =>
  console.log(label ? `\n── ${label} ${"─".repeat(Math.max(0, 62 - label.length))}` : "─".repeat(66));

console.log(`\nImport preview: ${basename(file)}`);
rule();

rule("Column mapping");
const mapped = Object.entries(mapping.fields);
console.log(`Recognised ${mapped.length} fields and ${Object.keys(mapping.detailScores).length} score dimensions.`);
for (const [field, header] of mapped) {
  console.log(`  ${field.padEnd(16)} <- ${header}`);
}
for (const [dimension, header] of Object.entries(mapping.detailScores)) {
  console.log(`  score.${dimension.padEnd(10)} <- ${header}`);
}
if (mapping.unmapped.length) {
  console.log(`  ignored: ${mapping.unmapped.join(", ")}`);
}

rule("Row counts");
const line = (label: string, value: number) => console.log(`  ${label.padEnd(30)} ${String(value).padStart(5)}`);
line("total rows", stats.totalRows);
line("dropped (no title)", stats.dropped);
line("books / manga (not matched)", stats.nonScreen);
line("films & series", stats.screen);

rule("How they would be classified");
line("watched", stats.watched);
line("currently watching", stats.watching);
line("paused", stats.paused);
line("dropped part-way", stats.dropped_);
line("watchlist", stats.watchlist);
line("  of which ranked up (++)", stats.priority);

rule("Signal available for taste analysis");
line("with an overall rating", stats.rated);
line("with per-aspect scores", stats.withDetailScores);
line("marked favourite", stats.favorites);
line("watch of the year", stats.watchOfYear);
line("with a written review", stats.reviewed);

rule("Matching outlook");
line("IMDb id present (exact match)", stats.withImdbId);
line("ambiguous film-or-series", stats.ambiguousType);
line("likely duplicate rows", stats.duplicateRows);

const inferred = result.entries.filter((entry) => entry.statusOrigin !== "explicit" && !entry.isNonScreen);
line("status inferred, not stated", inferred.length);

rule("Duplicate groups (first 10)");
for (const group of result.duplicateGroups.slice(0, 10)) {
  const titles = group.rowIndexes
    .map((index) => result.entries.find((entry) => entry.rowIndex === index))
    .filter((entry): entry is NormalisedEntry => Boolean(entry))
    .map((entry) => `${entry.title}${entry.year ? ` (${entry.year})` : ""}`);
  console.log(`  ${group.key}\n    ${titles.join("  |  ")}`);
}

rule("Ambiguous type (first 10)");
for (const entry of result.entries.filter((e) => !e.isNonScreen && e.mediaType === null).slice(0, 10)) {
  console.log(`  ${entry.title.padEnd(40).slice(0, 40)} year=${entry.year ?? "-"}`);
}

rule("Highest-rated watched titles");
const top = result.entries
  .filter((entry) => !entry.isNonScreen && entry.rating !== null)
  .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
  .slice(0, 8);
for (const entry of top) {
  const stars = entry.favoriteRank ? ` ${"*".repeat(entry.favoriteRank)}` : "";
  console.log(
    `  ${String(entry.rating).padStart(4)}  ${entry.title.slice(0, 38).padEnd(38)} ${(entry.mediaType ?? "?").padEnd(5)} ${entry.personalGenres.slice(0, 3).join("/")}${stars}`,
  );
}

rule("Warnings");
const warned = result.entries.filter((entry) => entry.warnings.length > 0);
console.log(`  ${warned.length} rows carry a warning.`);
const tally = new Map<string, number>();
for (const entry of warned) {
  for (const warning of entry.warnings) {
    const generic = warning.replace(/"[^"]*"/, '"…"');
    tally.set(generic, (tally.get(generic) ?? 0) + 1);
  }
}
for (const [warning, count] of [...tally.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`    ${String(count).padStart(4)}  ${warning}`);
}

console.log("\nNothing was written. This was a read-only preview.\n");
