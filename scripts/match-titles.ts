/**
 * Match imported entries against TMDB and enrich the library.
 *
 *   npm run match -- [--user=<id>] [--limit=N] [--sample] [--retry] [--dry-run]
 *
 * Resumable by construction: an entry's `matchState` is the progress marker, and only PENDING rows
 * are processed. Killing the run and starting it again continues where it stopped — no checkpoint
 * file, no duplicated work, and nothing to clean up after a failure halfway through.
 *
 *   --sample    a spread of languages, types and edge cases rather than the first N rows
 *   --retry     revisit rows previously left UNMATCHED
 *   --recheck   also revisit NEEDS_REVIEW rows, for after a scoring change
 *   --dry-run   decide everything, write nothing
 */
import "dotenv/config";

import type { MatchState } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/db/prisma";
import { ensureTitle } from "../src/lib/db/titles";
import { dedupeGroupKey } from "../src/lib/import/index";
import type { NormalisedEntry } from "../src/lib/import/types";
import { matchEntry, type MatchInput } from "../src/lib/match/matcher";
import { toLanguageCode } from "../src/lib/match/score";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

const dryRun = flag("dry-run");
const sample = flag("sample");
const retry = flag("retry");
const recheck = flag("recheck");
const limit = Number.parseInt(value("limit") ?? "", 10) || (sample ? 12 : 0);

interface Row {
  id: string;
  rowIndex: number;
  rawTitle: string;
  normalized: unknown;
  isEpisodeLevel: boolean;
  userId: string;
}

function toInput(row: Row): MatchInput {
  const entry = row.normalized as NormalisedEntry;

  return {
    title: entry.title ?? row.rawTitle,
    originalTitle: entry.originalTitle ?? null,
    year: entry.year ?? null,
    mediaType: entry.mediaType ?? null,
    languages: entry.languages ?? [],
    countries: entry.countries ?? [],
    imdbId: entry.imdbId ?? null,
    isEpisodeLevel: row.isEpisodeLevel || Boolean(entry.isEpisodeLevel),
    isNonScreen: Boolean(entry.isNonScreen),
  };
}

/**
 * A deliberately varied slice for the first run.
 *
 * Picking the first N rows would test one language and one media type. The categories below are the
 * ones most likely to break a matcher: non-Latin originals, a diary that recorded only an English
 * name, an unresolved media type, and a title with a well-known namesake.
 */
function pickSample(rows: Row[], count: number): Row[] {
  const entry = (row: Row) => row.normalized as NormalisedEntry;
  const lang = (row: Row) =>
    (entry(row).languages ?? []).map(toLanguageCode).find(Boolean) ?? null;

  const buckets: [string, (row: Row) => boolean][] = [
    ["english film", (r) => lang(r) === "en" && entry(r).mediaType === "MOVIE"],
    ["korean", (r) => lang(r) === "ko"],
    ["japanese / anime", (r) => lang(r) === "ja"],
    ["hindi", (r) => lang(r) === "hi"],
    ["bangla", (r) => lang(r) === "bn"],
    ["tv series", (r) => entry(r).mediaType === "TV"],
    ["rewatched", (r) => Boolean(entry(r).isRewatch)],
    ["ambiguous type", (r) => entry(r).mediaType === null && !entry(r).isNonScreen],
    ["episode-level", (r) => r.isEpisodeLevel],
    ["has imdb id", (r) => Boolean(entry(r).imdbId)],
  ];

  const chosen: Row[] = [];
  const used = new Set<string>();

  for (const [label, predicate] of buckets) {
    const found = rows.filter((row) => predicate(row) && !used.has(row.id)).slice(0, 2);
    for (const row of found) {
      used.add(row.id);
      chosen.push(row);
      console.log(`  sample [${label}] ${entry(row).title}`);
    }
    if (chosen.length >= count) break;
  }

  return chosen.slice(0, count);
}

async function main() {
  const userArg = value("user");
  const userId =
    userArg ??
    (
      await prisma.importedEntry.groupBy({
        by: ["userId"],
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: 1,
      })
    )[0]?.userId;

  if (!userId) {
    console.error("No imported entries found. Run: npm run import:run -- <file.csv>");
    process.exit(1);
  }

  const states: MatchState[] = ["PENDING"];
  if (retry) states.push("UNMATCHED");
  // Only for after a deliberate scoring change: a row a human has already confirmed or rejected is
  // never revisited, so re-running this cannot undo a decision somebody made.
  if (recheck) states.push("NEEDS_REVIEW", "UNMATCHED");

  const rows = (await prisma.importedEntry.findMany({
    where: { userId, matchState: { in: states } },
    select: {
      id: true,
      rowIndex: true,
      rawTitle: true,
      normalized: true,
      isEpisodeLevel: true,
      userId: true,
    },
    orderBy: { rowIndex: "asc" },
  })) as Row[];

  console.log(`\nUser:      ${userId}`);
  console.log(`Pending:   ${rows.length} entries in state ${states.join(" / ")}`);
  if (dryRun) console.log("Mode:      DRY RUN — nothing will be written");

  const queue = sample ? pickSample(rows, limit) : limit > 0 ? rows.slice(0, limit) : rows;
  console.log(`Queued:    ${queue.length}\n`);

  const tally: Record<string, number> = {};
  const started = Date.now();
  let processed = 0;

  for (const row of queue) {
    const input = toInput(row);

    let result;
    try {
      result = await matchEntry(input);
    } catch (error) {
      // One bad row must not end the run; it stays PENDING and is retried next time.
      console.error(`  ! ${input.title}: ${error instanceof Error ? error.message : error}`);
      continue;
    }

    tally[result.state] = (tally[result.state] ?? 0) + 1;
    processed += 1;

    const label = `${input.title}${input.year ? ` (${input.year})` : ""}`;
    const verdict =
      result.match !== null
        ? `-> ${result.match.name} [${result.match.mediaType} ${result.match.tmdbId}] ${Math.round((result.confidence ?? 0) * 100)}%`
        : `-> ${result.state}`;
    console.log(`  ${label.slice(0, 44).padEnd(46)} ${verdict}`);

    if (dryRun) continue;

    // --- persist -------------------------------------------------------------
    let titleId: string | null = null;

    if (result.match) {
      // Upsert into the shared cache. Re-running cannot create a second Title: the table is unique
      // on (tmdbId, mediaType), and ensureTitle upserts on exactly that key.
      try {
        const title = await ensureTitle(result.match.tmdbId, result.match.mediaType);
        titleId = title.id;
      } catch (error) {
        console.error(`    could not fetch detail: ${error instanceof Error ? error.message : error}`);
      }
    }

    await prisma.importedEntry.update({
      where: { id: row.id },
      data: {
        matchState: result.state,
        matchMethod: result.method,
        matchConfidence: result.confidence,
        candidates: JSON.parse(JSON.stringify({ note: result.note, options: result.candidates })),
        titleId,
      },
    });

    if (titleId) {
      const entry = row.normalized as NormalisedEntry;
      const sourceKey = dedupeGroupKey(entry);

      // Another row may already own this title — a diary logs the same film twice, or two rows
      // resolve to one entry. Linking both would breach the per-user uniqueness of a title, so the
      // second is recorded as a duplicate instead.
      const taken = await prisma.userTitle.findFirst({
        where: { userId, titleId, NOT: { sourceKey } },
        select: { id: true },
      });

      if (taken) {
        await prisma.importedEntry.update({
          where: { id: row.id },
          data: { matchState: "DUPLICATE" },
        });
        tally[result.state] -= 1;
        tally.DUPLICATE = (tally.DUPLICATE ?? 0) + 1;
      } else {
        await prisma.userTitle.updateMany({
          where: { userId, sourceKey },
          data: { titleId },
        });
      }
    }
  }

  const seconds = (Date.now() - started) / 1000;
  console.log(`\nProcessed ${processed} in ${seconds.toFixed(1)}s (${(processed / Math.max(seconds, 1)).toFixed(1)}/s)`);
  console.log("Outcomes:");
  for (const [state, count] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${state.padEnd(20)} ${count}`);
  }

  if (!dryRun) {
    const remaining = await prisma.importedEntry.count({
      where: { userId, matchState: "PENDING" },
    });
    console.log(`\nStill pending: ${remaining} (re-run this command to continue)`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
