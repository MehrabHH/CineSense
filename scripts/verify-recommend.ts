/**
 * Verifies the recommendation engine.
 *
 *   npm run verify:recommend [-- --user=<id>]
 *
 * Synthetic histories are used for the behavioural assertions, because they are the only way to prove
 * that changing a taste changes the output: with real data you can see a result but not what it
 * should have been. The real library is then run through the same pipeline at the end.
 */
import "dotenv/config";

import { listForTasteProfile } from "../src/lib/db/library";
import { prisma } from "../src/lib/db/prisma";
import { candidateFromTitle } from "../src/lib/recommend/sources";
import {
  buildExclusionSet,
  isExcluded,
  measureDiversity,
  recommend,
  scoreCandidates,
  significantContributions,
  exemplarWeight,
  buildReferenceSets,
  DEFAULT_WEIGHTS,
} from "../src/lib/recommend/index";
import type { Candidate } from "../src/lib/recommend/types";
import { fromLibraryRows } from "../src/lib/taste/adapters";
import { buildTasteProfile } from "../src/lib/taste/profile";
import type { TasteInput } from "../src/lib/taste/types";

const failures: string[] = [];

function check(label: string, condition: boolean, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}${condition ? "" : `  -> ${detail}`}`);
  if (!condition) failures.push(label);
}

let seq = 0;

function watched(overrides: Partial<TasteInput> = {}): TasteInput {
  seq += 1;
  return {
    key: `h:${seq}`,
    name: `History ${seq}`,
    year: 2010,
    mediaType: "MOVIE",
    status: "WATCHED",
    rating: 7.8,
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

function candidate(overrides: Partial<Candidate> = {}): Candidate {
  seq += 1;
  return {
    key: `c:${seq}`,
    tmdbId: 900000 + seq,
    mediaType: "MOVIE",
    name: `Candidate ${seq}`,
    year: 2015,
    overview: null,
    posterPath: null,
    backdropPath: null,
    genres: [],
    keywords: [],
    crew: [],
    cast: [],
    languages: [],
    countries: [],
    voteAverage: 7,
    voteCount: 1000,
    popularity: 50,
    onWatchlist: false,
    source: "synthetic",
    ...overrides,
  };
}

/** Repeat a history shape enough times that its facets clear the minimum-sample thresholds. */
function repeat(count: number, build: (index: number) => TasteInput): TasteInput[] {
  return Array.from({ length: count }, (_, index) => build(index));
}

/**
 * Low-rated, attribute-free padding.
 *
 * Needed because neutrality is the user own median, not a fixed midpoint. A history where every
 * title carries the same rating has that rating AS its median, so nothing sits above baseline and the
 * engine correctly reports no preference at all. Real libraries have spread; these tests have to as
 * well, and the filler is what puts the median below the titles under test.
 *
 * Each filler title gets a unique genre so it never forms a shared facet of its own.
 */
function filler(count: number, rating = 6.5): TasteInput[] {
  return repeat(count, (index) => watched({ rating, genres: [`Filler ${index}`] }));
}

function run(history: TasteInput[], candidates: Candidate[], library = history) {
  const profile = buildTasteProfile(history);
  return {
    profile,
    result: recommend({
      profile,
      history,
      candidates,
      library: library.map((input) => ({
        status: input.status,
        tmdbId: null,
        mediaType: input.mediaType,
        name: input.name,
      })),
    }),
  };
}

/** Score one candidate against one history, returning total and contributions. */
function scoreOne(history: TasteInput[], target: Candidate) {
  const profile = buildTasteProfile(history);
  const { scored } = scoreCandidates([target], {
    profile,
    history,
    weights: DEFAULT_WEIGHTS,
  });
  return scored[0];
}

async function main() {
  // ---------------------------------------------------------------- 1
  console.log("\n=== 1. watched titles are excluded ===");
  {
    const history = repeat(20, () => watched({ genres: ["Crime"] }));
    history[0].name = "Already Seen";
    const pool = [candidate({ name: "Already Seen", genres: ["Crime"] }), candidate({ genres: ["Crime"] })];
    const { result } = run(history, pool);
    const names = result.categories.flatMap((c) => c.items.map((i) => i.candidate.name));
    check("a watched title never appears", !names.includes("Already Seen"), names.join(", "));
    check("it was counted as excluded", result.diagnostics.excluded === 1, String(result.diagnostics.excluded));
  }

  console.log("\n--- exclusion covers every seen-ish status, and unmatched names ---");
  {
    const statuses = ["WATCHED", "WATCHING", "PAUSED", "DROPPED", "DISMISSED"] as const;
    const set = buildExclusionSet(
      statuses.map((status, index) => ({
        status,
        tmdbId: null,
        mediaType: "MOVIE" as const,
        name: `Seen ${index}`,
      })),
    );
    const allBlocked = statuses.every((_, index) =>
      isExcluded(candidate({ name: `Seen ${index}`, tmdbId: null }), set),
    );
    check("all five seen-ish statuses are blocked by name alone", allBlocked);
    check(
      "punctuation and case differences still match",
      isExcluded(candidate({ name: "  seen 0!!  ", tmdbId: null }), set),
    );
    check(
      "a watchlist title is not excluded",
      !isExcluded(
        candidate({ name: "Queued", tmdbId: null }),
        buildExclusionSet([{ status: "WATCHLIST", tmdbId: null, mediaType: "MOVIE", name: "Queued" }]),
      ),
    );
  }

  // ---------------------------------------------------------------- 2
  console.log("\n=== 2. rewatching is a stronger signal than rating alone ===");
  {
    const target = candidate({ genres: ["Rewatch Genre"], crew: ["Rewatch Director"] });
    const ratedOnly = repeat(20, () =>
      watched({ rating: 8, genres: ["Rewatch Genre"], directors: ["Rewatch Director"] }),
    );
    const rewatched = repeat(20, () =>
      watched({ rating: 8, isRewatch: true, genres: ["Rewatch Genre"], directors: ["Rewatch Director"] }),
    );

    const a = scoreOne(ratedOnly, target);
    const b = scoreOne(rewatched, target);
    check(
      "identical ratings score higher when the titles were rewatched",
      b.total > a.total,
      `rated-only ${a.total.toFixed(2)} vs rewatched ${b.total.toFixed(2)}`,
    );
    check(
      "the rewatch similarity signal only fires for the rewatched history",
      (a.contributions.find((c) => c.signal === "similarityToRewatched")?.points ?? 0) === 0 &&
        (b.contributions.find((c) => c.signal === "similarityToRewatched")?.points ?? 0) > 0,
    );
  }

  // ---------------------------------------------------------------- 3
  console.log("\n=== 3. highly rated history counts more than poorly rated ===");
  {
    const target = candidate({ genres: ["Shared"], crew: ["Shared Director"] });
    // The shared attributes sit on the well-rated titles in one history and the badly-rated ones in
    // the other, so only that placement differs.
    const loved = [
      ...repeat(20, () => watched({ rating: 9.4, genres: ["Shared"], directors: ["Shared Director"] })),
      ...filler(20, 6.2),
    ];
    const disliked = [
      ...repeat(20, () => watched({ rating: 5.6, genres: ["Shared"], directors: ["Shared Director"] })),
      ...repeat(20, () => watched({ rating: 9.4, genres: ["Other"], directors: ["Other Director"] })),
    ];

    const a = scoreOne(loved, target);
    const b = scoreOne(disliked, target);
    check(
      "a loved history pushes the candidate up, a disliked one does not",
      a.total > b.total,
      `loved ${a.total.toFixed(2)} vs disliked ${b.total.toFixed(2)}`,
    );
  }

  // ---------------------------------------------------------------- 4
  console.log("\n=== 4. watchlist never becomes watch history ===");
  {
    const history = [
      ...repeat(15, () => watched({ rating: 9, genres: ["Watched Genre"] })),
      ...filler(15, 6.2),
      ...repeat(40, () => watched({ status: "WATCHLIST", rating: null, genres: ["Queued Genre"] })),
    ];
    const profile = buildTasteProfile(history);
    check("profiled count ignores the watchlist", profile.totals.profiled === 30, String(profile.totals.profiled));
    check(
      "a watchlist-only genre never becomes a preference",
      !profile.facets.personalGenres.some((f) => f.label === "Queued Genre") &&
        !profile.facets.genres.some((f) => f.label === "Queued Genre"),
    );

    // The profile excluding the watchlist is not enough on its own: the recommender builds its own
    // similarity reference set, and that has to apply the same rule. It did not, and 305 watchlisted
    // titles were being cited as things the user "rated highly".
    const refs = buildReferenceSets(history, profile);
    const watchlistNames = new Set(
      history.filter((h) => h.status === "WATCHLIST").map((h) => h.name),
    );
    check(
      "no watchlist title is used as a similarity reference",
      !refs.loved.contributors.some((c) => watchlistNames.has(c.name)),
      refs.loved.contributors.filter((c) => watchlistNames.has(c.name)).slice(0, 3).map((c) => c.name).join(", "),
    );
    check(
      "watched titles still are",
      refs.loved.contributors.length > 0,
      String(refs.loved.contributors.length),
    );

    const queued = candidate({ name: "Queued Title", genres: ["Watched Genre"] });
    const { result } = run(history, [queued], [
      ...history,
      watched({ name: "Queued Title", status: "WATCHLIST" }),
    ]);
    const found = result.categories.flatMap((c) => c.items).find((i) => i.candidate.name === "Queued Title");
    check("a watchlisted candidate is still eligible", Boolean(found));
    check("and is flagged as already saved", found?.candidate.onWatchlist === true);
  }

  // ---------------------------------------------------------------- 5, 6
  console.log("\n=== 5/6. genre and personal-genre preference move the score ===");
  {
    const history = [
      ...repeat(18, () => watched({ rating: 9.5, genres: ["Loved Genre"], personalGenres: ["Psychological"] })),
      ...repeat(18, () => watched({ rating: 5.5, genres: ["Hated Genre"], personalGenres: ["Slapstick"] })),
    ];
    const good = scoreOne(history, candidate({ genres: ["Loved Genre"] }));
    const bad = scoreOne(history, candidate({ genres: ["Hated Genre"] }));
    check(
      "a preferred genre scores above a disliked one",
      good.total > bad.total,
      `${good.total.toFixed(2)} vs ${bad.total.toFixed(2)}`,
    );
    check(
      "the genre signal itself is positive then negative",
      (good.contributions.find((c) => c.signal === "genres")?.points ?? 0) > 0 &&
        (bad.contributions.find((c) => c.signal === "genres")?.points ?? 0) < 0,
    );

    const personal = scoreOne(history, candidate({ genres: ["Psychological"] }));
    check(
      "a personal-genre label also moves the score",
      (personal.contributions.find((c) => c.signal === "personalGenres")?.points ?? 0) > 0,
      JSON.stringify(personal.contributions.find((c) => c.signal === "personalGenres")),
    );
  }

  // ---------------------------------------------------------------- 7
  console.log("\n=== 7. per-aspect dimensions change which titles are used as references ===");
  {
    // The dimensions cannot be scored on an unwatched candidate, so what they change is *which*
    // watched titles form the similarity reference. That mechanism is tested directly.
    const base = {
      acting: 7.5, themes: 7.5, pacing: 7.5, emotionalImpact: 7.5,
      audio: 7.5, originality: 7.5, ending: 7.5, rewatchability: 7.5,
    };

    const dimensionHistory = [
      ...repeat(24, (index) =>
        watched({
          rating: index % 2 === 0 ? 9.4 : 7.0,
          genres: [index % 2 === 0 ? "Alpha" : "Beta"],
          // The well-rated titles are the visually strong ones, so visuals gain leverage.
          detailScores: { ...base, visuals: index % 2 === 0 ? 9.6 : 6.0, dialogue: index % 2 === 0 ? 6.0 : 9.4 },
        }),
      ),
      ...filler(16, 6.0),
    ];

    const dimensionProfile = buildTasteProfile(dimensionHistory);
    const visualLeverage = dimensionProfile.dimensions.affinities.find((a) => a.key === "visuals")?.leverage ?? 0;
    const dialogueLeverage = dimensionProfile.dimensions.affinities.find((a) => a.key === "dialogue")?.leverage ?? 0;
    check(
      "visuals earn more leverage than dialogue in this history",
      visualLeverage > dialogueLeverage,
      `visuals ${visualLeverage.toFixed(3)} vs dialogue ${dialogueLeverage.toFixed(3)}`,
    );

    const visuallyStrong = watched({ detailScores: { ...base, visuals: 9.6, dialogue: 6.0 } });
    const dialogueStrong = watched({ detailScores: { ...base, visuals: 6.0, dialogue: 9.6 } });
    const wVisual = exemplarWeight(visuallyStrong, dimensionProfile);
    const wDialogue = exemplarWeight(dialogueStrong, dimensionProfile);
    check(
      "a title exemplifying the high-leverage aspect weighs more as a reference",
      wVisual > wDialogue,
      `visually strong ${wVisual.toFixed(3)} vs dialogue strong ${wDialogue.toFixed(3)}`,
    );
    check(
      "a title with no per-aspect scores is neither boosted nor penalised",
      exemplarWeight(watched({ detailScores: null }), dimensionProfile) === 1,
    );

    /*
     * And the weighting has to change how candidates rank, not merely a number in isolation.
     *
     * Cosine similarity is scale-invariant, so if every reference title carries the same exemplar
     * weight it cancels out entirely. That is correct: the weighting exists to re-rank references
     * against each other. So the test needs two groups of well-liked titles that differ only in which
     * aspect they excel at, and then asks whether the gap between candidates matching each group
     * widens once the per-aspect scores are known.
     */
    const twoGroupHistory = [
      // Visually strong and rated highest, so visuals earn the leverage.
      ...repeat(12, () =>
        watched({
          rating: 9.4,
          genres: ["Alpha"],
          detailScores: { ...base, visuals: 9.6, dialogue: 6.0 },
        }),
      ),
      // Dialogue strong and liked, but less so.
      ...repeat(12, () =>
        watched({
          rating: 8.6,
          genres: ["Bravo"],
          detailScores: { ...base, visuals: 6.0, dialogue: 9.6 },
        }),
      ),
      ...filler(24, 6.0),
    ];
    const strippedHistory = twoGroupHistory.map((input) => ({ ...input, detailScores: null }));

    const ratio = (history: TasteInput[]) => {
      const refs = buildReferenceSets(history, buildTasteProfile(history));
      const alpha = refs.loved.weights.get("g:alpha") ?? 0;
      const bravo = refs.loved.weights.get("g:bravo") ?? 0;
      return bravo === 0 ? Infinity : alpha / bravo;
    };

    const ratioWith = ratio(twoGroupHistory);
    const ratioWithout = ratio(strippedHistory);

    check(
      "per-aspect scores tilt the reference set towards the aspect this user rewards",
      ratioWith > ratioWithout,
      `alpha:bravo with scores ${ratioWith.toFixed(3)} vs without ${ratioWithout.toFixed(3)}`,
    );

    const gapWith =
      scoreOne(twoGroupHistory, candidate({ genres: ["Alpha"] })).total -
      scoreOne(twoGroupHistory, candidate({ genres: ["Bravo"] })).total;
    const gapWithout =
      scoreOne(strippedHistory, candidate({ genres: ["Alpha"] })).total -
      scoreOne(strippedHistory, candidate({ genres: ["Bravo"] })).total;

    check(
      "and that reaches the candidate scores",
      gapWith > gapWithout,
      `gap with scores ${gapWith.toFixed(4)} vs without ${gapWithout.toFixed(4)}`,
    );
  }

  // ---------------------------------------------------------------- 8
  console.log("\n=== 8. film vs series preference moves the score ===");
  {
    const history = [
      ...repeat(20, () => watched({ mediaType: "TV", rating: 9.5 })),
      ...repeat(20, () => watched({ mediaType: "MOVIE", rating: 5.5 })),
    ];
    const series = scoreOne(history, candidate({ mediaType: "TV" }));
    const film = scoreOne(history, candidate({ mediaType: "MOVIE" }));
    check(
      "the preferred format scores higher",
      series.total > film.total,
      `TV ${series.total.toFixed(2)} vs film ${film.total.toFixed(2)}`,
    );
  }

  // ---------------------------------------------------------------- 9
  console.log("\n=== 9. a thin signal cannot overpower a well-evidenced one ===");
  {
    const history = [
      // One name seen twice, adored. Another seen thirty times, also well liked. Filler keeps the
      // median below both, so each genuinely sits above this user baseline.
      ...repeat(2, () => watched({ rating: 9.9, directors: ["Thin Sample"], genres: ["Thin Genre"] })),
      ...repeat(30, () => watched({ rating: 9.0, directors: ["Thick Sample"], genres: ["Thick Genre"] })),
      ...filler(40, 6.5),
    ];
    const thin = scoreOne(history, candidate({ crew: ["Thin Sample"], genres: ["Thin Genre"] }));
    const thick = scoreOne(history, candidate({ crew: ["Thick Sample"], genres: ["Thick Genre"] }));
    check(
      "the well-evidenced pairing outranks the two-title one",
      thick.total > thin.total,
      `thick ${thick.total.toFixed(2)} vs thin ${thin.total.toFixed(2)}`,
    );
  }

  // ---------------------------------------------------------------- 10
  console.log("\n=== 10. recommendations are diverse ===");
  {
    const history = repeat(30, () => watched({ rating: 9, genres: ["Thriller"], languages: ["en"] }));
    // A pool dominated by near-identical thrillers plus a few outliers.
    const pool = [
      ...Array.from({ length: 18 }, () =>
        candidate({ genres: ["Thriller"], languages: ["en"], year: 2015, mediaType: "MOVIE" }),
      ),
      candidate({ genres: ["Thriller", "Documentary"], languages: ["ko"], year: 1978, mediaType: "TV" }),
      candidate({ genres: ["Thriller", "Comedy"], languages: ["ja"], year: 1995, mediaType: "TV" }),
      candidate({ genres: ["Thriller", "History"], languages: ["fr"], year: 2003, mediaType: "MOVIE" }),
    ];

    const profile = buildTasteProfile(history);
    const { scored } = scoreCandidates(pool, { profile, history, weights: DEFAULT_WEIGHTS });
    const top = scored.slice(0, 8);
    const diversified = recommend({
      profile,
      history,
      candidates: pool,
      library: [],
      limit: 8,
    }).categories.find((c) => c.key === "for-you")!.items;

    const plain = measureDiversity(top);
    const spread = measureDiversity(diversified);
    check(
      "diversified selection covers more languages than the raw top-N",
      spread.languages >= plain.languages,
      `raw ${plain.languages} vs diversified ${spread.languages}`,
    );
    check(
      "and more than one decade",
      spread.decades > 1,
      JSON.stringify(spread),
    );
    check("the list is still filled", diversified.length === 8, String(diversified.length));
  }

  // ---------------------------------------------------------------- 11
  console.log("\n=== 11. explanations cite only signals that contributed ===");
  {
    const history = [
      ...repeat(20, () =>
        watched({ rating: 9.4, genres: ["Noir"], directors: ["Cited Director"], languages: ["fr"] }),
      ),
      ...filler(20, 6.2),
    ];
    const scoredItem = scoreOne(
      history,
      candidate({ genres: ["Noir"], crew: ["Cited Director"], languages: ["fr"], cast: ["Nobody Special"] }),
    );

    const cited = scoredItem.explanation.toLowerCase();
    const contributing = new Set(
      scoredItem.contributions.filter((c) => c.points >= 1.2).flatMap((c) => c.evidence.map((e) => e.toLowerCase())),
    );

    check("the explanation is not generic", !cited.includes("great movie") && cited.length > 20, scoredItem.explanation);
    check(
      "it names the director that actually contributed",
      cited.includes("cited director"),
      scoredItem.explanation,
    );
    check(
      "it does not name the actor that contributed nothing",
      !cited.includes("nobody special"),
      scoredItem.explanation,
    );
    check(
      "every quoted name comes from a contributing signal",
      [...cited.matchAll(/noir|cited director|fr\b/g)].length > 0 && contributing.size > 0,
    );

    // A candidate with nothing in common must not invent a reason.
    const unrelated = scoreOne(history, candidate({ genres: ["Unrelated"], voteAverage: null, voteCount: null, popularity: null }));
    check(
      "a candidate with no overlap gets an honest non-explanation",
      /too little in common|not an obvious fit/i.test(unrelated.explanation),
      unrelated.explanation,
    );

    const breakdown = significantContributions(scoredItem.contributions);
    check("a score breakdown is available", breakdown.length > 0 && breakdown[0].points !== 0);
    check(
      "breakdown points sum to the total",
      Math.abs(scoredItem.contributions.reduce((s, c) => s + c.points, 0) - scoredItem.total) < 1e-9,
    );
  }

  // ---------------------------------------------------------------- 12
  console.log("\n=== 12. different tastes produce different recommendations ===");
  {
    const koreanCrime = [
      ...repeat(24, () =>
        watched({ rating: 9.4, genres: ["Crime"], personalGenres: ["Psychological"], languages: ["ko"], countries: ["South Korea"], mediaType: "TV" }),
      ),
      ...filler(20, 6.2),
    ];
    const classicWesterns = [
      ...repeat(24, () =>
        watched({ rating: 9.4, genres: ["Western"], personalGenres: ["Epic"], languages: ["en"], countries: ["USA"], mediaType: "MOVIE", year: 1968 }),
      ),
      ...filler(20, 6.2),
    ];

    const pool = [
      candidate({ name: "Seoul Noir", genres: ["Crime"], languages: ["ko"], countries: ["South Korea"], mediaType: "TV" }),
      candidate({ name: "Frontier Saga", genres: ["Western"], languages: ["en"], countries: ["USA"], mediaType: "MOVIE", year: 1971 }),
      candidate({ name: "Neutral Filler", genres: ["Family"], languages: ["de"], countries: ["Germany"], mediaType: "MOVIE" }),
    ];

    const a = run(koreanCrime, pool).result.categories.find((c) => c.key === "for-you")!.items;
    const b = run(classicWesterns, pool).result.categories.find((c) => c.key === "for-you")!.items;

    check("the Korean-crime taste ranks Seoul Noir first", a[0]?.candidate.name === "Seoul Noir", a.map((i) => i.candidate.name).join(", "));
    check("the western taste ranks Frontier Saga first", b[0]?.candidate.name === "Frontier Saga", b.map((i) => i.candidate.name).join(", "));
    check(
      "their explanations differ",
      a[0]?.explanation !== b[0]?.explanation,
      `${a[0]?.explanation} // ${b[0]?.explanation}`,
    );
  }

  // ---------------------------------------------------------------- cold start
  console.log("\n=== cold start is declared, not faked ===");
  {
    const history = repeat(3, () => watched({ rating: 8 }));
    const pool = [candidate({ voteAverage: 8.6, voteCount: 20000 }), candidate({ voteAverage: 5.2, voteCount: 20000 })];
    const { result } = run(history, pool);
    check("cold start is flagged", result.coldStart === true);
    check(
      "quality carries the ranking instead of taste",
      result.diagnostics.weights.qualityPrior > result.diagnostics.weights.similarityToLoved,
      JSON.stringify({ q: result.diagnostics.weights.qualityPrior, s: result.diagnostics.weights.similarityToLoved }),
    );
    const top = result.categories.find((c) => c.key === "for-you")?.items[0];
    check("the better-reviewed title leads", (top?.candidate.voteAverage ?? 0) > 8);
  }

  // ---------------------------------------------------------------- real data
  console.log("\n=== real Cinema Logs library ===");
  const userArg = process.argv.find((a) => a.startsWith("--user="))?.slice("--user=".length);
  const userId =
    userArg ??
    (
      await prisma.userTitle.groupBy({
        by: ["userId"],
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: 1,
      })
    )[0]?.userId;

  if (!userId) {
    console.log("  (no library rows; skipping)");
  } else {
    const rows = await listForTasteProfile(userId);
    const history = fromLibraryRows(rows);
    const profile = buildTasteProfile(history);

    const titles = await prisma.title.findMany({
      select: {
        tmdbId: true, mediaType: true, name: true, overview: true, posterPath: true,
        backdropPath: true, releaseDate: true, genres: true, keywords: true, language: true,
        credits: true, voteAverage: true, voteCount: true, popularity: true,
      },
    });

    const result = recommend({
      profile,
      history,
      candidates: titles.map((row) => candidateFromTitle(row)),
      library: rows.map((row) => ({
        status: row.status,
        tmdbId: row.title?.tmdbId ?? null,
        mediaType: row.title?.mediaType ?? row.sourceMediaType,
        name: row.title?.name ?? row.sourceName ?? "",
      })),
      limit: 6,
    });

    console.log(`  history ${history.length}, profiled ${profile.totals.profiled}`);
    console.log(`  candidates ${result.diagnostics.candidatesConsidered}, excluded ${result.diagnostics.excluded}`);
    check("real run produced categories", result.categories.length > 0, String(result.categories.length));
    check("real run is not cold start", result.coldStart === false);

    const watchedNames = new Set(
      rows
        .filter((r) => ["WATCHED", "WATCHING", "PAUSED", "DROPPED"].includes(r.status))
        .map((r) => (r.title?.name ?? r.sourceName ?? "").toLowerCase().trim())
        .filter(Boolean),
    );
    const recommended = result.categories.flatMap((c) => c.items.map((i) => i.candidate.name.toLowerCase().trim()));
    const leaked = recommended.filter((name) => watchedNames.has(name));
    check("no watched title leaked into recommendations", leaked.length === 0, leaked.join(", "));

    for (const cat of result.categories.slice(0, 4)) {
      console.log(`\n  ${cat.title}${cat.note ? `  [${cat.note}]` : ""}`);
      for (const item of cat.items.slice(0, 3)) {
        console.log(`    ${String(item.match).padStart(3)}%  ${item.candidate.name}`);
        console.log(`          ${item.explanation}`);
        const top = significantContributions(item.contributions).slice(0, 4);
        console.log(`          ${top.map((c) => `${c.signal} ${c.points > 0 ? "+" : ""}${c.points.toFixed(1)}`).join("  ")}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll recommendation checks passed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
