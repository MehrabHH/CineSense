import "server-only";

import { env, hasPlaceholderDatabaseUrl } from "@/env";

import { prisma } from "./prisma";

export type DatabaseStatus =
  | { state: "unconfigured" }
  | { state: "connected"; migrated: boolean }
  | { state: "error"; message: string };

/**
 * Cheap connectivity probe used by the setup screen. Distinguishes "you have not pasted a
 * connection string yet" from "the connection string is wrong", because those need different
 * fixes and a raw Postgres error does not make that obvious.
 */
export async function checkDatabase(): Promise<DatabaseStatus> {
  if (hasPlaceholderDatabaseUrl) {
    return { state: "unconfigured" };
  }

  try {
    await prisma.$queryRaw`select 1`;
  } catch (cause) {
    return {
      state: "error",
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }

  // Reaching the server is not the same as having run migrations.
  let migrated = true;
  try {
    await prisma.user.count();
  } catch {
    migrated = false;
  }

  return { state: "connected", migrated };
}

export const tmdbMode = env.USE_TMDB_FIXTURES ? "fixtures" : "live";
