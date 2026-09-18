/**
 * Verifies the taste engine.
 *
 *   npm run verify:taste [-- --user=<id>]
 *
 * Two jobs. First, prove the profile is computed rather than canned, by feeding the engine two
 * deliberately opposite synthetic histories and checking the output actually differs. Second, read a
 * real user out of the database and print what falls out, so the page can be compared against it.
 */
import "dotenv/config";

import type { TasteInput } from "../src/lib/taste/types";
import { buildTasteProfile } from "../src/lib/taste/profile";
import { fromLibraryRows } from "../src/lib/taste/adapters";
import { listForTasteProfile } from "../src/lib/db/library";
import { prisma } from "../src/lib/db/prisma";

const failures: string[] = [];

function check(label: string, condition: boolean, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${condition ? "" : `  -> ${detail}`}`);
  if (!condition) failures.push(label);
}

let counter = 0;

function title(overrides: Partial<TasteInput>): TasteInput {
  counter += 1;
  return {
    key: `synthetic:${counter}`,
    name: `Title ${counter}`,
    year: 2010,
    mediaType: "MOVIE",
    status: "WATCHED",
    rating: 7,
    detailScores: null,
    isRewatch: false,
    isWatchOfYear: false,
    favoriteRank: null,
    genres: [],
    personalGenres: [],
    directors: [],
    cast: [],
    languages: [],
    countries: [],
    keywords: [],
    ...overrides,
  };
}

/**
 * A history where visual craft is what separates the titles they loved, and dialogue is not.
 * Within each title, visuals sit above its own average exactly when the rating is high.
 */
function visualDriven(): TasteInput[] {
  return Array.from({ length: 30 }, (_, index) => {
    const loved = index % 2 === 0;
    return title({
      rating: loved ? 9 : 6,
      personalGenres: ["Epic", loved ? "Fantasy" : "Drama"],
      directors: ["Visual Director"],
      languages: ["en"],
      year: 1985 + index,
      detailScores: {
        visuals: loved ? 9.5 : 6.0,
        dialogue: loved ? 6.0 : 7.5,
        acting: 7.5,
        themes: 7.5,
        pacing: 7.5,
        emotionalImpact: 7.5,
        audio: 7.5,
        originality: 7.5,
        ending: 7.5,
        rewatchability: 7.5,
      },
    });
  });
}

/** The mirror image: dialogue carries the good ones, visuals are incidental. */
function dialogueDriven(): TasteInput[] {
  return Array.from({ length: 30 }, (_, index) => {
    const loved = index % 2 === 0;
    return title({
      rating: loved ? 9 : 6,
      personalGenres: ["Crime", loved ? "Psychological" : "Action"],
      directors: ["Writerly Director"],
      languages: ["ko"],
      mediaType: "TV",
      year: 2015 + (index % 8),
      detailScores: {
        dialogue: loved ? 9.6 : 6.0,
        visuals: loved ? 6.0 : 7.5,
        acting: 7.5,
        themes: 7.5,
        pacing: 7.5,
        emotionalImpact: 7.5,
        audio: 7.5,
        originality: 7.5,
        ending: 7.5,
        rewatchability: 7.5,
      },
    });
  });
}

async function main() {
  console.log("\n=== 1. empty history ===");
  const empty = buildTasteProfile([]);
  check("empty profile has no summary", empty.summary.length === 0, String(empty.summary.length));
  check("empty profile counts zero", empty.totals.profiled === 0);
  check("empty profile confidence is zero", empty.confidence.overall === 0);

  console.log("\n=== 2. tiny history is reported as provisional ===");
  const tiny = buildTasteProfile([title({ rating: 8 }), title({ rating: 7 })]);
  check("tiny profile says it is too early", tiny.summary.join(" ").includes("Too early"), tiny.summary.join(" "));
  check("tiny profile confidence is low", tiny.confidence.overall < 0.3, tiny.confidence.overall.toFixed(2));
  check("tiny profile carries a caveat", tiny.confidence.caveats.length > 0);

  console.log("\n=== 3. opposite histories produce opposite conclusions ===");
  const visual = buildTasteProfile(visualDriven());
  const dialogue = buildTasteProfile(dialogueDriven());

  const visualTop = visual.dimensions.drivers[0]?.key;
  const dialogueTop = dialogue.dimensions.drivers[0]?.key;
  check("visual-driven history ranks visuals top", visualTop === "visuals", String(visualTop));
  check("dialogue-driven history ranks dialogue top", dialogueTop === "dialogue", String(dialogueTop));
  check(
    "the two summaries differ",
    visual.summary.join(" ") !== dialogue.summary.join(" "),
    "identical summaries would mean the text is canned",
  );
  check(
    "visual summary names visual direction",
    visual.summary.join(" ").includes("visual direction"),
    visual.summary.join(" "),
  );
  check(
    "dialogue summary names dialogue",
    dialogue.summary.join(" ").toLowerCase().includes("dialogue"),
    dialogue.summary.join(" "),
  );
  check(
    "media-type preference follows the data",
    dialogue.facets.mediaTypes.some((item) => item.key === "tv" && item.count === 30),
    JSON.stringify(dialogue.facets.mediaTypes.map((item) => [item.key, item.count])),
  );
  check(
    "language facet follows the data",
    dialogue.facets.languages[0]?.label === "ko",
    String(dialogue.facets.languages[0]?.label),
  );

  console.log("\n=== 4. sample size is weighted, not ignored ===");
  const lopsided = buildTasteProfile([
    // Two titles by one director, both loved. Thirty by another, also loved.
    ...Array.from({ length: 2 }, () => title({ rating: 10, directors: ["Tiny Sample"] })),
    ...Array.from({ length: 30 }, () => title({ rating: 9.5, directors: ["Big Sample"] })),
    ...Array.from({ length: 30 }, () => title({ rating: 6, directors: ["Disliked"] })),
  ]);
  const top = lopsided.facets.directors[0];
  check(
    "the well-evidenced director outranks the two-title one",
    top?.label === "Big Sample",
    `${top?.label} (lift ${top?.lift.toFixed(2)}, weighted ${top?.weightedLift.toFixed(2)})`,
  );
  const tinyDirector = lopsided.facets.directors.find((item) => item.label === "Tiny Sample");
  check(
    "the two-title director still reports low confidence",
    (tinyDirector?.confidence ?? 1) < 0.4,
    String(tinyDirector?.confidence.toFixed(2)),
  );

  console.log("\n=== 5. watchlist entries do not count as taste ===");
  const withWatchlist = buildTasteProfile([
    ...Array.from({ length: 10 }, () => title({ rating: 9, personalGenres: ["Watched Genre"] })),
    ...Array.from({ length: 50 }, () =>
      title({ status: "WATCHLIST", rating: null, personalGenres: ["Queued Genre"] }),
    ),
  ]);
  check("profiled count excludes the watchlist", withWatchlist.totals.profiled === 10, String(withWatchlist.totals.profiled));
  check("watchlist is reported separately", withWatchlist.totals.watchlist === 50);
  check(
    "a watchlist-only genre never appears as a preference",
    !withWatchlist.facets.personalGenres.some((item) => item.label === "Queued Genre"),
  );

  console.log("\n=== 6. a real user from the database ===");
  const userArg = process.argv.find((arg) => arg.startsWith("--user="))?.slice("--user=".length);
  const user =
    userArg ??
    (
      await prisma.userTitle.groupBy({
        by: ["userId"],
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: 1,
      })
    )[0]?.userId;

  if (!user) {
    console.log("  (no user with library rows; skipping)");
  } else {
    const rows = await listForTasteProfile(user);
    const profile = buildTasteProfile(fromLibraryRows(rows));

    console.log(`  user ${user} — ${rows.length} rows, ${profile.totals.profiled} profiled`);
    check("real profile has rows", rows.length > 0);
    check("real profile produced a summary", profile.summary.length > 0);
    check(
      "figures are derived, not defaults",
      profile.ratings.distribution.count > 0 && profile.ratings.normalizer.neutral !== 5.5,
      `neutral=${profile.ratings.normalizer.neutral}`,
    );
    check(
      "dimension analysis ran",
      profile.dimensions.scoredTitles > 0,
      String(profile.dimensions.scoredTitles),
    );

    console.log("\n  summary:");
    for (const sentence of profile.summary) console.log(`    - ${sentence}`);
    console.log(`\n  normaliser: ${profile.ratings.normalizer.description}`);
    console.log(`  confidence: ${(profile.confidence.overall * 100).toFixed(0)}%`);
    console.log("  top personal genres by preference:");
    for (const item of profile.facets.personalGenres.slice(0, 5)) {
      console.log(
        `    ${item.label.padEnd(18)} lift ${item.lift >= 0 ? "+" : ""}${item.lift.toFixed(2)}  n=${item.count}  conf ${item.confidence.toFixed(2)}`,
      );
    }
    console.log("  top directors by preference:");
    for (const item of profile.facets.directors.slice(0, 5)) {
      console.log(
        `    ${item.label.padEnd(18)} lift ${item.lift >= 0 ? "+" : ""}${item.lift.toFixed(2)}  n=${item.count}  conf ${item.confidence.toFixed(2)}`,
      );
    }
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll taste-engine checks passed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
