import "server-only";

import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "@/env";

/**
 * Prisma 7 talks to Postgres through a driver adapter rather than a bundled query engine,
 * so the pg adapter is constructed explicitly here.
 *
 * The client is cached on `globalThis` because Next.js discards and re-evaluates modules on
 * every hot reload in development; without the cache each save would open a new connection
 * pool and exhaust the database's connection limit.
 */

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

  return new PrismaClient({
    adapter,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createPrismaClient>;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
