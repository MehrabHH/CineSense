/**
 * Import a Notion-style export into the database.
 *
 *   npm run import:run -- "path/to/export.csv" [--user=<id>] [--replace]
 *
 * Entries are stored unmatched: every row keeps its original text in `ImportedEntry.raw`, and each
 * screen title becomes a `UserTitle` carrying what the source said about it. No TMDB matching
 * happens here — that needs an access token and is a separate, reviewable step — but the taste
 * profile works immediately, because it reads the source metadata when no match exists.
 */
import "dotenv/config";

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { prisma } from "../src/lib/db/prisma";
import { dedupeGroupKey, NORMALIZER_VERSION, parseCinemaDiaryCsv, parseCsv } from "../src/lib/import/index";
import type { NormalisedEntry } from "../src/lib/import/types";

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith("--"));
const userArg = args.find((arg) => arg.startsWith("--user="))?.slice("--user=".length);
const replace = args.includes("--replace");

if (!file) {
  console.error('Usage: npm run import:run -- "<export.csv>" [--user=<id>] [--replace]');
  process.exit(1);
}

/** How much usable signal an entry carries, for choosing between duplicate rows. */
function signalScore(entry: NormalisedEntry): number {
  let score = 0;
  if (entry.rating !== null) score += 4;
  if (entry.detailScores) score += 4;
  if (entry.favoriteRank) score += 2;
  if (entry.watchedAt) score += 2;
  if (entry.isRewatch) score += 1;
  if (entry.personalGenres.length) score += 1;
  return score;
}

async function main() {
  const text = readFileSync(file!, "utf8");
  const fileHash = createHash("sha256").update(text).digest("hex");

  const parsed = parseCinemaDiaryCsv(text);
  const rawRows = parseCsv(text).rows;

  const user = userArg
    ? await prisma.user.findUniqueOrThrow({ where: { id: userArg }, select: { id: true } })
    : await prisma.user.create({ data: {}, select: { id: true } });

  console.log(`\nFile:        ${basename(file!)}`);
  console.log(`Hash:        ${fileHash.slice(0, 16)}…`);
  console.log(`User:        ${user.id}${userArg ? "" : "  (created)"}`);
  console.log(`Normaliser:  ${NORMALIZER_VERSION}`);

  const previous = await prisma.importRun.findFirst({
    where: { userId: user.id, fileHash },
    select: { id: true, startedAt: true },
  });

  if (previous && !replace) {
    console.log(
      `\nThis exact file was already imported at ${previous.startedAt.toISOString()}.\n` +
        `Pass --replace to import it again.`,
    );
    return;
  }

  if (replace) {
    // Only ever removes rows this importer created, never manually added ones.
    const removed = await prisma.userTitle.deleteMany({
      where: { userId: user.id, source: "CINEMA_LOGS" },
    });
    await prisma.importRun.deleteMany({ where: { userId: user.id, fileHash } });
    console.log(`Replaced:    removed ${removed.count} previously imported titles`);
  }

  const screen = parsed.entries.filter((entry) => !entry.isNonScreen);

  // Collapse duplicates that share a key, keeping whichever row carries more signal. Writing both
  // would violate the per-user uniqueness of a source key, and the richer row is the better record.
  const bySourceKey = new Map<string, NormalisedEntry>();
  let collapsed = 0;
  for (const entry of screen) {
    const key = dedupeGroupKey(entry);
    const existing = bySourceKey.get(key);
    if (!existing) {
      bySourceKey.set(key, entry);
      continue;
    }
    collapsed += 1;
    if (signalScore(entry) > signalScore(existing)) bySourceKey.set(key, entry);
  }

  const run = await prisma.importRun.create({
    data: {
      userId: user.id,
      source: "CINEMA_LOGS",
      fileName: basename(file!),
      fileHash,
      normalizerVersion: NORMALIZER_VERSION,
      columnMap: {
        fields: parsed.mapping.fields,
        detailScores: parsed.mapping.detailScores,
        unmapped: parsed.mapping.unmapped,
      },
      totalRows: parsed.stats.totalRows,
      screenRows: parsed.stats.screen,
      skippedRows: parsed.stats.nonScreen + parsed.stats.dropped,
      duplicates: collapsed,
      unmatched: bySourceKey.size,
      status: "AWAITING_REVIEW",
    },
    select: { id: true },
  });

  // Every parsed row is recorded, including books and duplicates, so nothing is lost.
  await prisma.importedEntry.createMany({
    data: parsed.entries.map((entry) => ({
      importRunId: run.id,
      userId: user.id,
      rowIndex: entry.rowIndex,
      rawTitle: entry.title,
      rawOriginalTitle: entry.originalTitle,
      rawYear: entry.year === null ? null : String(entry.year),
      rawType: entry.mediaType,
      rawStatus: entry.status,
      raw: rawRows[entry.rowIndex] ?? {},
      normalized: JSON.parse(JSON.stringify(entry)),
      transformations: JSON.parse(JSON.stringify(entry.transformations)),
      warnings: entry.warnings,
      isEpisodeLevel: entry.isEpisodeLevel,
      episodeLabel: entry.isEpisodeLevel ? entry.title : null,
      matchState: entry.isNonScreen ? ("SKIPPED" as const) : ("PENDING" as const),
    })),
  });

  const created = await prisma.userTitle.createMany({
    data: [...bySourceKey.entries()].map(([sourceKey, entry]) => ({
      userId: user.id,
      sourceKey,
      sourceName: entry.title,
      sourceYear: entry.year,
      sourceMediaType: entry.mediaType,
      sourceMetadata: {
        genres: entry.personalGenres,
        crew: entry.crew,
        cast: entry.cast,
        languages: entry.languages,
        countries: entry.countries,
        keywords: [],
      },
      status: entry.status,
      rating: entry.rating,
      review: entry.review,
      favoriteRank: entry.favoriteRank,
      isWatchOfYear: entry.isWatchOfYear,
      isRewatch: entry.isRewatch,
      detailScores: entry.detailScores ?? undefined,
      personalGenres: entry.personalGenres,
      watchedAt: entry.watchedAt,
      source: "CINEMA_LOGS" as const,
    })),
  });

  await prisma.importRun.update({
    where: { id: run.id },
    data: { importedRows: created.count, completedAt: new Date(), status: "AWAITING_REVIEW" },
  });

  console.log(`\nStored:`);
  console.log(`  import run          ${run.id}`);
  console.log(`  entries recorded    ${parsed.entries.length}`);
  console.log(`  titles in library   ${created.count}`);
  console.log(`  duplicates merged   ${collapsed}`);
  console.log(`  books/manga skipped ${parsed.stats.nonScreen}`);
  console.log(`\nView the profile as this user:`);
  console.log(`  curl -s -b "cinesense_uid=${user.id}" http://localhost:3000/taste`);
  console.log(`\nUSER_ID=${user.id}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
