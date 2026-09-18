import { TASTE_DIMENSIONS } from "./dimensions";
import type { FacetItem, TasteProfile } from "./types";

/**
 * Turns a computed profile into sentences.
 *
 * Every clause is derived from a figure in the profile, and a clause is omitted when the evidence
 * behind it is too thin. Nothing here is a fixed string about taste: change the underlying data and
 * the sentences change, because each one is assembled from whichever facets actually came out on
 * top. An LLM layer can later rewrite these into something more fluent, but the claims it rewrites
 * have to be ones the numbers already support.
 */

/** A facet needs at least this much confidence-weighted lift before it is worth a sentence. */
const MIN_LIFT = 0.05;
const MIN_CONFIDENCE = 0.4;

/**
 * Prose asserts things far more strongly than a bar does, so a sentence needs more evidence than a
 * chart row. Five titles is still modest, but it stops the summary announcing a favourite language
 * on the back of three films.
 */
const MIN_COUNT_FOR_PROSE = 5;

function notable(items: FacetItem[], limit: number): FacetItem[] {
  return items
    .filter(
      (item) =>
        item.weightedLift >= MIN_LIFT &&
        item.confidence >= MIN_CONFIDENCE &&
        item.count >= MIN_COUNT_FOR_PROSE,
    )
    .slice(0, limit);
}

function joinLabels(items: FacetItem[]): string {
  return joinPhrases(items.map((item) => item.label));
}

function joinPhrases(labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function buildSummary(profile: Omit<TasteProfile, "summary">): string[] {
  const { totals, facets, dimensions, rewatch, ratings } = profile;
  const sentences: string[] = [];

  if (totals.profiled === 0) {
    return [];
  }

  if (totals.profiled < 5) {
    return [
      `Too early to describe your taste — ${totals.profiled} ${totals.profiled === 1 ? "title" : "titles"} logged so far.`,
    ];
  }

  // What they gravitate towards, preferring their own vocabulary where it exists.
  const genreSource = facets.personalGenres.length > 0 ? facets.personalGenres : facets.genres;
  const topGenres = notable(genreSource, 3);
  if (topGenres.length > 0) {
    sentences.push(`You rate ${joinLabels(topGenres)} above your own average.`);
  }

  // What drives enjoyment, from the dimension analysis.
  const drivers = dimensions.drivers.slice(0, 3);
  if (drivers.length > 0) {
    const byKey = new Map(TASTE_DIMENSIONS.map((dimension) => [dimension.key, dimension]));
    const phrases = drivers.map((driver) => byKey.get(driver.key)?.strongPhrase ?? driver.label);
    sentences.push(
      `Across titles you scored in detail, what separates the ones you loved is ${joinPhrases(phrases)}.`,
    );
  }

  const tolerance = dimensions.tolerances[0];
  if (tolerance) {
    const definition = TASTE_DIMENSIONS.find((dimension) => dimension.key === tolerance.key);
    if (definition) sentences.push(`You ${definition.weakPhrase}.`);
  }

  // Era, language and format, each only if it actually stands out.
  const eras = notable(profile.facets.eras, 2);
  if (eras.length > 0) {
    sentences.push(`Your strongest reactions cluster in the ${joinLabels(eras)}.`);
  }

  const languages = notable(facets.languages, 2);
  if (languages.length > 0 && facets.languages.length > 1) {
    sentences.push(`${joinLabels(languages)} ${languages.length === 1 ? "is" : "are"} where your ratings run highest.`);
  }

  const [film, series] = [
    facets.mediaTypes.find((item) => item.key === "movie"),
    facets.mediaTypes.find((item) => item.key === "tv"),
  ];
  if (film && series) {
    const preferred = film.weightedLift >= series.weightedLift ? film : series;
    const other = preferred === film ? series : film;
    const gap = preferred.weightedLift - other.weightedLift;
    if (gap > 0.05) {
      sentences.push(
        `You lean towards ${preferred.label.toLowerCase()}s (${preferred.count} of ${totals.profiled} logged).`,
      );
    } else {
      sentences.push(
        `You watch films and series in comparable measure and rate them about equally.`,
      );
    }
  }

  // Rewatching, which is behaviour rather than opinion and so worth calling out separately.
  if (rewatch.rewatched >= 3) {
    const lift =
      rewatch.averageRatingRewatched !== null && rewatch.averageRatingSingleWatch !== null
        ? rewatch.averageRatingRewatched - rewatch.averageRatingSingleWatch
        : null;

    if (lift !== null && Math.abs(lift) >= 0.2) {
      sentences.push(
        `You have rewatched ${rewatch.rewatched} ${rewatch.rewatched === 1 ? "title" : "titles"}, and rate them ${Math.abs(lift).toFixed(1)} ${lift > 0 ? "higher" : "lower"} than the rest.`,
      );
    } else {
      sentences.push(
        `You have rewatched ${rewatch.rewatched} of ${totals.profiled} titles (${Math.round(rewatch.rate * 100)}%).`,
      );
    }
  }

  // How they use the scale, which changes how every other figure should be read.
  if (ratings.usesCompressedScale) {
    sentences.push(
      `You rate on a narrow band — ${ratings.distribution.min.toFixed(1)} to ${ratings.distribution.max.toFixed(1)}, median ${ratings.distribution.median.toFixed(1)} — so a ${ratings.distribution.min.toFixed(1)} from you is a low score, not a middling one.`,
    );
  }

  return sentences;
}
