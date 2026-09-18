"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { UserTitleStatus } from "@/generated/prisma/enums";
import { requireCurrentUser } from "@/lib/auth/currentUser";
import { prisma } from "@/lib/db/prisma";
import { ensureTitle } from "@/lib/db/titles";
import { TmdbError } from "@/lib/tmdb/errors";

/**
 * Every write to a user's library goes through here.
 *
 * Server Actions are reachable by direct POST, not only through the UI, so each one validates its
 * input and resolves the user server-side. A title id is never trusted from the client: the action
 * takes a TMDB id, resolves it through `ensureTitle`, and writes against the row it gets back — so a
 * crafted request cannot attach a title to somebody else's library.
 */

const statusValues = [
  "WATCHED",
  "WATCHING",
  "PAUSED",
  "DROPPED",
  "WATCHLIST",
  "DISMISSED",
] as const satisfies readonly UserTitleStatus[];

const targetSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(["MOVIE", "TV"]),
});

const setStatusSchema = targetSchema.extend({
  status: z.enum(statusValues),
});

const setRatingSchema = targetSchema.extend({
  // Null clears a rating; the scale is 1-10 with one decimal, matching the imported history.
  rating: z.number().min(1).max(10).nullable(),
});

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Pages that show library state and must refresh after a write. */
const AFFECTED_PATHS = ["/", "/watched", "/watchlist", "/search"];

function revalidateLibrary() {
  for (const path of AFFECTED_PATHS) {
    revalidatePath(path);
  }
}

function describeError(error: unknown): string {
  if (error instanceof TmdbError) {
    return error.status === 404
      ? "That title no longer exists on TMDB."
      : "Could not reach TMDB to load this title. Try again in a moment.";
  }
  return "Something went wrong saving that.";
}

/**
 * Move a title into a list, creating the local title cache entry if this is the first time anyone
 * has touched it. Writing the same status twice is harmless.
 */
export async function setStatus(input: unknown): Promise<ActionResult> {
  const parsed = setStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };

  const { tmdbId, mediaType, status } = parsed.data;

  try {
    const user = await requireCurrentUser();
    const title = await ensureTitle(tmdbId, mediaType);

    // Only stamp a watch date when moving into WATCHED, and never overwrite an imported one.
    const existing = await prisma.userTitle.findUnique({
      where: { userId_titleId: { userId: user.id, titleId: title.id } },
      select: { watchedAt: true },
    });

    const watchedAt =
      status === "WATCHED" ? (existing?.watchedAt ?? new Date()) : (existing?.watchedAt ?? null);

    await prisma.userTitle.upsert({
      where: { userId_titleId: { userId: user.id, titleId: title.id } },
      create: { userId: user.id, titleId: title.id, status, watchedAt, source: "MANUAL" },
      update: { status, watchedAt },
    });

    revalidateLibrary();
    return { ok: true };
  } catch (error) {
    console.error("setStatus failed", error);
    return { ok: false, message: describeError(error) };
  }
}

/**
 * Rate a title. Rating something implies having watched it, so an unlisted or watchlisted title is
 * promoted rather than left in a state that contradicts the rating.
 */
export async function setRating(input: unknown): Promise<ActionResult> {
  const parsed = setRatingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid rating." };

  const { tmdbId, mediaType, rating } = parsed.data;

  try {
    const user = await requireCurrentUser();
    const title = await ensureTitle(tmdbId, mediaType);

    const existing = await prisma.userTitle.findUnique({
      where: { userId_titleId: { userId: user.id, titleId: title.id } },
      select: { status: true, watchedAt: true },
    });

    // Do not demote a more specific watched-ish status such as DROPPED or WATCHING.
    const keepsStatus =
      existing && ["WATCHED", "WATCHING", "PAUSED", "DROPPED"].includes(existing.status);
    const status: UserTitleStatus = keepsStatus ? existing.status : "WATCHED";

    await prisma.userTitle.upsert({
      where: { userId_titleId: { userId: user.id, titleId: title.id } },
      create: {
        userId: user.id,
        titleId: title.id,
        status,
        rating,
        watchedAt: new Date(),
        source: "MANUAL",
      },
      update: { rating, status, watchedAt: existing?.watchedAt ?? new Date() },
    });

    revalidateLibrary();
    return { ok: true };
  } catch (error) {
    console.error("setRating failed", error);
    return { ok: false, message: describeError(error) };
  }
}

/** Remove a title from the library entirely. */
export async function removeFromLibrary(input: unknown): Promise<ActionResult> {
  const parsed = targetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };

  try {
    const user = await requireCurrentUser();

    // Scoped by userId as well as title, so this can only ever delete the caller's own row.
    await prisma.userTitle.deleteMany({
      where: {
        userId: user.id,
        title: { tmdbId: parsed.data.tmdbId, mediaType: parsed.data.mediaType },
      },
    });

    revalidateLibrary();
    return { ok: true };
  } catch (error) {
    console.error("removeFromLibrary failed", error);
    return { ok: false, message: describeError(error) };
  }
}
