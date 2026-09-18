/**
 * Verifies the library data layer against the real database.
 *
 *   npm run verify:library
 *
 * Exercises the same functions the Server Actions call, then prints a cookie value so the rendered
 * pages can be checked over HTTP as that user. Cleans up after itself.
 */
import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { getEntryForTitle, getLibraryCounts, listByStatus } from "../src/lib/db/library";
import { ensureTitle } from "../src/lib/db/titles";

const failures: string[] = [];

function check(label: string, condition: boolean, detail = "") {
  const mark = condition ? "PASS" : "FAIL";
  console.log(`${mark}  ${label}${condition ? "" : `  -> ${detail}`}`);
  if (!condition) failures.push(label);
}

async function main() {
  const user = await prisma.user.create({ data: {}, select: { id: true } });
  console.log(`\nTest user: ${user.id}\n`);

  try {
    // --- title cache -------------------------------------------------------
    const inception = await ensureTitle(27205, "MOVIE");
    check("ensureTitle caches a title", inception.name === "Inception", inception.name);
    check("keywords were stored", inception.keywords.length > 0, String(inception.keywords.length));
    check("credits were stored", inception.credits !== null);

    const again = await ensureTitle(27205, "MOVIE");
    check("second call reuses the cached row", again.id === inception.id);

    const breakingBad = await ensureTitle(1396, "TV");
    check("TV titles cache too", breakingBad.seasonCount === 5, String(breakingBad.seasonCount));

    // --- library writes ----------------------------------------------------
    await prisma.userTitle.create({
      data: {
        userId: user.id,
        titleId: inception.id,
        status: "WATCHED",
        rating: 9,
        watchedAt: new Date(),
        isRewatch: true,
        favoriteRank: 3,
        personalGenres: ["Psychological", "Epic"],
        detailScores: { visuals: 9.2, themes: 8.8, pacing: 8.1 },
        source: "MANUAL",
      },
    });

    await prisma.userTitle.create({
      data: { userId: user.id, titleId: breakingBad.id, status: "WATCHLIST", source: "MANUAL" },
    });

    // --- library reads -----------------------------------------------------
    const watched = await listByStatus(user.id, ["WATCHED", "WATCHING", "PAUSED", "DROPPED"]);
    check("watched list returns the row", watched.length === 1, String(watched.length));
    check("rating round-trips", watched[0]?.rating === 9, String(watched[0]?.rating));
    check("rewatch flag round-trips", watched[0]?.isRewatch === true);
    check("favourite rank round-trips", watched[0]?.favoriteRank === 3);
    check(
      "per-aspect scores survive the JSON round-trip",
      watched[0]?.detailScores?.visuals === 9.2,
      JSON.stringify(watched[0]?.detailScores),
    );
    check(
      "personal genres survive",
      watched[0]?.personalGenres.join(",") === "Psychological,Epic",
      String(watched[0]?.personalGenres),
    );
    check("year derives from releaseDate", watched[0]?.title.year === 2010, String(watched[0]?.title.year));

    const watchlist = await listByStatus(user.id, "WATCHLIST");
    check("watchlist is separate from watched", watchlist.length === 1 && watchlist[0].title.name === "Breaking Bad");

    const entry = await getEntryForTitle(user.id, 27205, "MOVIE");
    check("getEntryForTitle finds the row", entry?.status === "WATCHED");
    const missing = await getEntryForTitle(user.id, 157336, "MOVIE");
    check("getEntryForTitle returns null when absent", missing === null);

    const counts = await getLibraryCounts(user.id);
    check("counts: watched", counts.watched === 1, String(counts.watched));
    check("counts: watchlist", counts.watchlist === 1, String(counts.watchlist));
    check("counts: rated", counts.rated === 1, String(counts.rated));
    check(
      "counts: with per-aspect scores (DbNull filter works)",
      counts.withDetailScores === 1,
      String(counts.withDetailScores),
    );

    // --- isolation between users -------------------------------------------
    const other = await prisma.user.create({ data: {}, select: { id: true } });
    const otherWatched = await listByStatus(other.id, "WATCHED");
    check("another user sees none of it", otherWatched.length === 0, String(otherWatched.length));
    await prisma.user.delete({ where: { id: other.id } });

    console.log(`\nTo check the rendered pages as this user:`);
    console.log(`  curl -s -b "cinesense_uid=${user.id}" http://localhost:3000/watched`);
    console.log(`\nKEEP_USER=${user.id}`);
  } finally {
    if (!process.env.KEEP_TEST_USER) {
      await prisma.user.deleteMany({ where: { id: user.id } });
      console.log("\nTest user removed.");
    }
    await prisma.$disconnect();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll data-layer checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
