import type { TasteProfile } from "@/lib/taste/types";

import { diversify } from "./diversity";
import type { RecommendationCategory, ScoredCandidate } from "./types";

/**
 * The recommendation categories.
 *
 * Each is a different question asked of the same scored pool, not a re-ranking of one list. Splitting
 * them matters because a single ranked list answers only "what fits best overall", and that is the
 * question most likely to produce a filter bubble.
 *
 * Every strategy returns a `note` instead of silently shrinking when it cannot be filled, so an empty
 * row explains itself rather than looking broken.
 */

export interface StrategyContext {
  scored: ScoredCandidate[];
  profile: TasteProfile;
  limit: number;
}

/** Popularity below which a title counts as off the beaten track. */
const HIDDEN_GEM_POPULARITY = 60;
/** Vote count below which a title is obscure rather than merely unfashionable. */
const HIDDEN_GEM_VOTES = 3000;

function category(
  key: string,
  title: string,
  description: string,
  items: ScoredCandidate[],
  note?: string,
): RecommendationCategory {
  return { key, title, description, items, note };
}

export function forYou(context: StrategyContext): RecommendationCategory {
  return category(
    "for-you",
    "For you",
    "Best overall fit with your profile, spread across genres and formats.",
    diversify(context.scored, { limit: context.limit }),
  );
}

/**
 * Titles tied to one specific highly-rated watch.
 *
 * Grouped by the seed title rather than mixed together, so the heading can name the actual reason
 * — "because you rated X 9.4" — which is a far more legible claim than a generic match score.
 */
export function becauseYouLiked(context: StrategyContext, wanted = 3): RecommendationCategory[] {
  const candidateSeeds = context.profile.highlights.topRated
    .filter((title) => title.rating !== null)
    // A row logging one episode ("Episode 382: ...") is a poor anchor: nothing in a catalogue
    // resembles a single episode, and naming it in a heading reads as a bug rather than a reason.
    .filter((title) => !/^episode\s+\d+/i.test(title.name.trim()))
    .filter((title) => title.name.trim().length > 2)
    // Try more seeds than are wanted, so the ones that find nothing can be skipped over rather than
    // shown as three empty rows.
    .slice(0, wanted * 4);

  const filled: RecommendationCategory[] = [];

  for (const seed of candidateSeeds) {
    if (filled.length >= wanted) break;

    // A candidate belongs here when the similarity signal actually cited this seed as evidence.
    const items = context.scored.filter((item) =>
      item.contributions.some(
        (contribution) =>
          (contribution.signal === "similarityToLoved" ||
            contribution.signal === "similarityToRewatched") &&
          contribution.points > 0 &&
          contribution.evidence.some((entry) => entry.startsWith(seed.name)),
      ),
    );

    if (items.length === 0) continue;

    filled.push(
      category(
        `because-${seed.key}`,
        `Because you rated ${seed.name} ${seed.rating?.toFixed(1)}`,
        "Shares what that title had in common with the rest of your favourites.",
        diversify(items, { limit: Math.min(context.limit, 8), strength: 0.5 }),
      ),
    );
  }

  // Say so once, rather than repeating an empty row per seed.
  if (filled.length === 0 && candidateSeeds.length > 0) {
    return [
      category(
        "because-none",
        `Because you rated ${candidateSeeds[0].name} ${candidateSeeds[0].rating?.toFixed(1)}`,
        "Shares what that title had in common with the rest of your favourites.",
        [],
        "Nothing in the current candidate pool resembles your top-rated titles closely enough.",
      ),
    ];
  }

  return filled;
}

export function hiddenGems(context: StrategyContext): RecommendationCategory {
  const items = context.scored.filter((item) => {
    const { popularity, voteCount } = item.candidate;
    const obscure =
      (popularity !== null && popularity < HIDDEN_GEM_POPULARITY) ||
      (voteCount !== null && voteCount < HIDDEN_GEM_VOTES);
    // Still has to be a good match — an obscure bad fit is not a gem.
    return obscure && item.total > 0;
  });

  return category(
    "hidden-gems",
    "Hidden gems",
    "Strong matches that are not widely watched.",
    diversify(items, { limit: context.limit }),
    items.length === 0
      ? "Everything matching your taste here is already well known."
      : undefined,
  );
}

/**
 * Deliberate range.
 *
 * Selects candidates that score on *some* signal strongly while overlapping little with the user's
 * usual territory — the point being to leave the bubble without leaving taste behind entirely. A
 * title with no positive signal at all is not adventurous, it is just unrelated, so it is excluded.
 */
export function outsideComfortZone(context: StrategyContext): RecommendationCategory {
  const scoredWithSpread = context.scored
    .map((item) => {
      const positives = item.contributions.filter((contribution) => contribution.points > 1);
      const strongest = positives.reduce(
        (max, contribution) => Math.max(max, contribution.points),
        0,
      );
      const familiarity = item.contributions
        .filter(
          (contribution) =>
            contribution.signal === "similarityToLoved" ||
            contribution.signal === "personalGenres" ||
            contribution.signal === "genres",
        )
        .reduce((sum, contribution) => sum + contribution.points, 0);

      return { item, strongest, familiarity, hooks: positives.length };
    })
    // At least one real hook, but not already a comfortable fit.
    .filter((entry) => entry.strongest >= 2 && entry.hooks >= 1 && entry.familiarity < 6)
    // Prefer the ones with the strongest single hook and the least familiarity.
    .sort((a, b) => b.strongest - a.strongest - (b.familiarity - a.familiarity) * 0.5);

  const items = scoredWithSpread.map((entry) => entry.item);

  return category(
    "outside-comfort-zone",
    "Outside your comfort zone",
    "Not an obvious fit overall, but each has something you reliably respond to.",
    diversify(items, { limit: Math.min(context.limit, 8), strength: 1 }),
    items.length === 0
      ? "Nothing in the pool is far enough from your usual watching to qualify."
      : undefined,
  );
}

export function byMediaType(
  context: StrategyContext,
  mediaType: "MOVIE" | "TV",
): RecommendationCategory {
  const items = context.scored.filter((item) => item.candidate.mediaType === mediaType);
  const isFilm = mediaType === "MOVIE";

  return category(
    isFilm ? "movies-for-you" : "tv-for-you",
    isFilm ? "Films for you" : "Series for you",
    isFilm
      ? "The best film matches on their own, so they are not crowded out by series."
      : "The best series matches, ranked among themselves.",
    diversify(items, { limit: context.limit }),
    items.length === 0
      ? `No ${isFilm ? "films" : "series"} in the current candidate pool.`
      : undefined,
  );
}

/** Recommendations anchored to one title the user names. */
export function moreLikeThis(
  context: StrategyContext,
  seedName: string,
): RecommendationCategory {
  const items = context.scored.filter((item) =>
    item.contributions.some(
      (contribution) =>
        contribution.points > 0 &&
        contribution.evidence.some((entry) => entry.toLowerCase().startsWith(seedName.toLowerCase())),
    ),
  );

  return category(
    "more-like-this",
    `More like ${seedName}`,
    "Shares its genre, themes and people, weighted by your taste.",
    diversify(items, { limit: context.limit, strength: 0.4 }),
    items.length === 0 ? `Nothing in the pool resembles ${seedName} closely.` : undefined,
  );
}
