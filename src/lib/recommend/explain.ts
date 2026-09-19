import type { TasteProfile } from "@/lib/taste/types";
import { TASTE_DIMENSIONS } from "@/lib/taste/dimensions";

import { languageName } from "@/lib/utils/language";

import type { Candidate, SignalContribution, SignalKey } from "./types";

/**
 * Generating an explanation from the contributions that actually produced the score.
 *
 * The rule is that a clause may only exist if the signal behind it contributed positively and
 * carries evidence. There is no fallback sentence, because a generic one ("you might like this")
 * would be the app pretending to a reason it does not have — and once a reader catches one of those,
 * every other explanation stops being believed.
 *
 * When nothing contributed, that is stated plainly instead.
 */

/** A signal must contribute at least this many points before it is worth mentioning. */
const MIN_POINTS = 1.2;

function joinList(values: string[]): string {
  if (values.length === 0) return "";
  if (values.length === 1) return values[0];
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

/** How each signal phrases itself. Returns null when the signal has nothing quotable. */
function clauseFor(contribution: SignalContribution): string | null {
  const { signal, evidence } = contribution;
  const list = joinList(evidence.slice(0, 3));

  switch (signal) {
    case "personalGenres":
    case "genres":
      return list ? `it is ${list}, which you rate above your own average` : null;

    case "keywords":
      return list ? `it shares themes you return to — ${list}` : null;

    case "crew":
      return list ? `it involves ${list}, whose work lands well with you` : null;

    case "cast":
      return list ? `it features ${list}` : null;

    case "language": {
      // Facet keys are ISO codes, so rendering them raw produced "it is in it" for Italian.
      const named = joinList(evidence.slice(0, 2).map(languageName));
      return named ? `it is in ${named}, where your ratings run high` : null;
    }

    case "country":
      return list ? `it comes from ${list}, which you rate well` : null;

    case "era":
      return list ? `it is from the ${list}, a period you respond to` : null;

    case "mediaType":
      return list ? `you lean towards ${list.toLowerCase()}s` : null;

    case "similarityToLoved":
      return list ? `it resembles ${list}, which you rated highly` : null;

    case "similarityToRewatched":
      return list ? `it resembles ${list}, which you went back to a second time` : null;

    case "qualityPrior":
      return list ? `it is well regarded — ${list}` : null;

    case "popularityFit":
      return null;

    default:
      return null;
  }
}

/**
 * A closing clause naming the per-aspect qualities this user rewards.
 *
 * Only added when similarity carried real weight, because that is the signal the dimensions actually
 * influenced — they weight which watched titles form the reference set. Attaching it to a match made
 * purely on, say, language would be claiming a connection the maths never drew.
 */
function dimensionClause(
  contributions: SignalContribution[],
  profile: TasteProfile,
): string | null {
  const similarity = contributions.find(
    (item) => item.signal === "similarityToLoved" && item.points >= MIN_POINTS,
  );
  if (!similarity) return null;

  const drivers = profile.dimensions.drivers.slice(0, 2);
  if (drivers.length === 0) return null;

  const byKey = new Map(TASTE_DIMENSIONS.map((dimension) => [dimension.key, dimension]));

  const phrases: string[] = [];
  for (const driver of drivers) {
    const phrase = byKey.get(driver.key)?.strongPhrase;
    if (phrase) phrases.push(phrase);
  }

  if (phrases.length === 0) return null;

  return `the titles it resembles are ones where you rewarded ${joinList(phrases)}`;
}

export function buildExplanation(
  candidate: Candidate,
  contributions: SignalContribution[],
  profile: TasteProfile,
): string {
  const positive = contributions
    .filter((item) => item.points >= MIN_POINTS && item.evidence.length > 0)
    .sort((a, b) => b.points - a.points);

  const clauses: string[] = [];
  const seen = new Set<string>();

  for (const item of positive) {
    const clause = clauseFor(item);
    if (!clause) continue;

    // `personalGenres` and `genres` can both fire on the same label and phrase it identically, which
    // read as a stutter: "it is Documentary ..., and it is Documentary ...".
    if (seen.has(clause)) continue;
    seen.add(clause);

    clauses.push(clause);
    if (clauses.length === 3) break;
  }

  if (clauses.length === 0) {
    const negatives = contributions.filter((item) => item.points < 0);
    return negatives.length > 0
      ? "Not an obvious fit for your taste — shown because it differs from what you usually watch."
      : "Too little in common with your history to say why this would suit you.";
  }

  const dimensions = dimensionClause(contributions, profile);
  if (dimensions && clauses.length < 3) clauses.push(dimensions);

  const sentence = joinList(clauses);
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

/** Signals whose contribution was meaningful, for the "why this?" breakdown. */
export function significantContributions(
  contributions: SignalContribution[],
): SignalContribution[] {
  return contributions
    .filter((item) => Math.abs(item.points) >= 0.5)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}

export type { SignalKey };
