import "server-only";

import { cookies } from "next/headers";

import { prisma } from "@/lib/db/prisma";

/**
 * The single seam between the app and "who is asking".
 *
 * Version one has no sign-in: a random id in a cookie identifies the visitor, and each one gets
 * their own rows. Every query filters by the id this module returns, so adding real authentication
 * later means changing these two functions rather than touching every query.
 *
 * Reads and writes are deliberately separate. A Server Component cannot set a cookie during render,
 * so browsing never creates a user — it just finds nothing yet. Creation happens in Server Actions,
 * which can set cookies, and which is where a user first commits to storing something.
 */

const USER_COOKIE = "cinesense_uid";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  // One year. Long enough that a casual user does not lose their history to a browser restart.
  maxAge: 60 * 60 * 24 * 365,
  secure: process.env.NODE_ENV === "production",
} as const;

/** The current user's id, or null when this visitor has never stored anything. */
export async function getCurrentUserId(): Promise<string | null> {
  const store = await cookies();
  const id = store.get(USER_COOKIE)?.value;
  if (!id) return null;

  // The cookie can outlive the row it points at, for example after a database reset.
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  return user?.id ?? null;
}

/**
 * The current user, created if necessary. Only callable from a Server Action or Route Handler,
 * because it may set a cookie.
 */
export async function requireCurrentUser(): Promise<{ id: string }> {
  const store = await cookies();
  const existingId = store.get(USER_COOKIE)?.value;

  if (existingId) {
    const user = await prisma.user.findUnique({ where: { id: existingId }, select: { id: true } });
    if (user) return user;
  }

  const user = await prisma.user.create({ data: {}, select: { id: true } });
  store.set(USER_COOKIE, user.id, COOKIE_OPTIONS);
  return user;
}
