import { z } from "zod";

/**
 * The per-aspect rating dimensions.
 *
 * These are the backbone of the taste profile, not decoration. A single overall score says a title
 * landed well; these say *why* it landed well, which is what makes it possible to distinguish
 * someone who rewards visual ambition from someone who rewards dialogue, even when both rate the
 * same films highly.
 *
 * `axis` groups dimensions for prose generation, so a summary can say "strong visual direction"
 * rather than listing six numbers. Phrases are written to follow "you", hence the plural verb.
 */

export const TASTE_DIMENSIONS = [
  {
    key: "acting",
    label: "Acting & Characters",
    axis: "performance",
    /** Phrasing used when this dimension is unusually important to the user. */
    strongPhrase: "character-driven performances",
    weakPhrase: "are forgiving of uneven performances",
  },
  {
    key: "visuals",
    label: "Visual Experience",
    axis: "craft",
    strongPhrase: "strong visual direction",
    weakPhrase: "do not require striking visuals",
  },
  {
    key: "audio",
    label: "Auditory Experience",
    axis: "craft",
    strongPhrase: "immersive sound and score",
    weakPhrase: "are largely indifferent to sound design",
  },
  {
    key: "dialogue",
    label: "Dialogue",
    axis: "writing",
    strongPhrase: "sharp dialogue",
    weakPhrase: "tolerate weaker dialogue",
  },
  {
    key: "pacing",
    label: "Narration and Pacing",
    axis: "structure",
    strongPhrase: "controlled pacing",
    weakPhrase: "are patient with slow or uneven pacing",
  },
  {
    key: "emotionalImpact",
    label: "Emotional Impact",
    axis: "affect",
    strongPhrase: "high emotional impact",
    weakPhrase: "do not need to be moved",
  },
  {
    key: "themes",
    label: "Themes",
    axis: "substance",
    strongPhrase: "thematic depth",
    weakPhrase: "are content with thinner themes",
  },
  {
    key: "originality",
    label: "Originality and Creativity",
    axis: "substance",
    strongPhrase: "unusual or original concepts",
    weakPhrase: "are happy with familiar premises",
  },
  {
    key: "ending",
    label: "Ending",
    axis: "structure",
    strongPhrase: "endings that land",
    weakPhrase: "forgive a weak ending",
  },
  {
    key: "rewatchability",
    label: "Rewatchability",
    axis: "affect",
    strongPhrase: "rewatch value",
    weakPhrase: "rarely return to the same title",
  },
] as const;

export type TasteDimension = (typeof TASTE_DIMENSIONS)[number];
export type DimensionKey = TasteDimension["key"];

export const DIMENSION_KEYS = TASTE_DIMENSIONS.map((dimension) => dimension.key) as DimensionKey[];

const DIMENSION_BY_KEY = new Map<string, TasteDimension>(
  TASTE_DIMENSIONS.map((dimension) => [dimension.key, dimension]),
);

export function getDimension(key: string): TasteDimension | undefined {
  return DIMENSION_BY_KEY.get(key);
}

/**
 * Validates a `detailScores` blob.
 *
 * Stored as JSON rather than ten columns so a dimension can be added without a migration, but
 * validated on the way in and out so it cannot silently become a bag of anything. Unknown keys are
 * kept rather than stripped: if the source export grows an eleventh dimension, losing it would
 * contradict the rule that imported data is never discarded.
 */
export const detailScoresSchema = z.record(z.string(), z.number().min(0).max(10));

export type DetailScores = z.infer<typeof detailScoresSchema>;

export function parseDetailScores(value: unknown): DetailScores | null {
  if (value === null || value === undefined) return null;
  const parsed = detailScoresSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Scores for the dimensions this app knows about, in declaration order. */
export function knownScores(scores: DetailScores): { dimension: TasteDimension; score: number }[] {
  const result: { dimension: TasteDimension; score: number }[] = [];

  for (const dimension of TASTE_DIMENSIONS) {
    const score = scores[dimension.key];
    if (typeof score === "number") result.push({ dimension, score });
  }

  return result;
}

/** Dimension keys present in the data that this app has no definition for. */
export function unknownDimensionKeys(scores: DetailScores): string[] {
  return Object.keys(scores).filter((key) => !DIMENSION_BY_KEY.has(key));
}
