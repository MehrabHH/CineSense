/**
 * Expand the candidate pool from a user's taste profile.
 *
 *   npm run discover -- [--user=<id>] [--enrich=N]
 *
 * Writes only to the shared `Title` metadata cache, never to anyone's library, so it is safe to run
 * repeatedly. Titles already cached and still fresh are skipped, so a second run costs almost
 * nothing and the pool grows rather than churns.
 */
import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { discoverCandidatePool } from "../src/lib/recommend/discovery";
import { getTasteProfile } from "../src/lib/taste/cache";

const args = process.argv.slice(2);
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

async function main() {
  const userId =
    value("user") ??
    (
      await prisma.userTitle.groupBy({
        by: ["userId"],
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: 1,
      })
    )[0]?.userId;

  if (!userId) {
    console.error("No library found.");
    process.exit(1);
  }

  const before = await prisma.title.count();
  const { profile } = await getTasteProfile(userId);

  console.log(`\nUser:    ${userId}`);
  console.log(`Profile: ${profile.totals.profiled} viewed titles`);
  console.log(`Cache:   ${before} titles before\n`);

  const result = await discoverCandidatePool(userId, profile, {
    enrich: Number.parseInt(value("enrich") ?? "", 10) || 80,
    onProgress: (message) => console.log(`  ${message}`),
  });

  const after = await prisma.title.count();
  console.log(`\nConsidered ${result.considered} candidates, enriched ${result.fetched}.`);
  console.log(`Cache: ${before} -> ${after} titles (+${after - before}).`);
  console.log("\nSources:");
  for (const [source, count] of Object.entries(result.sources).sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    console.log(`  ${source.padEnd(34)} ${count}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
