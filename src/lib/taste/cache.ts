import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";

import type { Prisma } from "@/generated/prisma/client";
import { listForTasteProfile } from "@/lib/db/library";
import { prisma } from "@/lib/db/prisma";

import { fromLibraryRows } from "./adapters";
import { buildTasteProfile, TASTE_PROFILE_VERSION } from "./profile";
import type { TasteInput, TasteProfile } from "./types";

/**
 * Computing a taste profile once per change, rather than once per page view.
 *
 * Building the profile for a large library is not free, and three pages now need it. Two layers of
 * caching, because they solve different problems:
 *
 *  - `React.cache` deduplicates within a single render, so a page that needs both the profile and the
 *    recommendations derived from it does the database read once.
 *  - The `TasteProfile` row survives across requests, keyed by a signature of the inputs. If nothing
 *    about the library changed, the stored profile is returned untouched.
 *
 * The signature covers every field the profile actually reads. Anything else changing — a review
 * edited, a poster refreshed — correctly does not invalidate it.
 */

function signatureFor(inputs: TasteInput[]): string {
  const hash = createHash("sha1");
  // Version included so a change to the computation invalidates every stored profile.
  hash.update(TASTE_PROFILE_VERSION);

  // Sorted, so row ordering from the database cannot produce a different signature for the same data.
  const lines = inputs
    .map((input) =>
      [
        input.key,
        input.status,
        input.rating ?? "",
        input.isRewatch ? "1" : "",
        input.isWatchOfYear ? "1" : "",
        input.favoriteRank ?? "",
        input.detailScores ? JSON.stringify(input.detailScores) : "",
      ].join("|"),
    )
    .sort();

  for (const line of lines) hash.update(line);
  return hash.digest("hex");
}

export interface CachedProfile {
  profile: TasteProfile;
  history: TasteInput[];
  /** True when this request recomputed it rather than reading the stored row. */
  recomputed: boolean;
}

async function load(userId: string): Promise<CachedProfile> {
  const rows = await listForTasteProfile(userId);
  const history = fromLibraryRows(rows);
  const signature = signatureFor(history);

  const stored = await prisma.tasteProfile.findUnique({
    where: { userId },
    select: { profile: true, inputSignature: true },
  });

  if (stored && stored.inputSignature === signature) {
    return { profile: stored.profile as unknown as TasteProfile, history, recomputed: false };
  }

  const profile = buildTasteProfile(history);

  // Persisting is a cache write, not the point of the request: a failure here should slow the next
  // page load, never break this one.
  try {
    const data = {
      profile: profile as unknown as Prisma.InputJsonValue,
      confidence: profile.confidence.overall,
      inputSignature: signature,
      computedAt: new Date(),
    };
    await prisma.tasteProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  } catch (error) {
    console.error("Could not store taste profile", error);
  }

  return { profile, history, recomputed: true };
}

/** Per-request memoised; safe to call from several components in one render. */
export const getTasteProfile = cache(load);

/** An empty profile, for a visitor with no library at all. */
export const emptyProfile = cache(
  async (): Promise<CachedProfile> => ({
    profile: buildTasteProfile([]),
    history: [],
    recomputed: true,
  }),
);
