/**
 * Populate the `Title` cache so there is a candidate pool to recommend from.
 *
 *   npm run seed:candidates
 *
 * In fixture mode this stores the bundled development titles; with a TMDB token it fetches the same
 * ids for real. Either way it only writes to the shared metadata cache, never to anyone's library.
 */
import "dotenv/config";

import { prisma } from "../src/lib/db/prisma";
import { ensureTitle } from "../src/lib/db/titles";
import { FIXTURE_TITLES } from "../src/lib/tmdb/fixtures";

async function main() {
  let stored = 0;
  const failures: string[] = [];

  for (const fixture of FIXTURE_TITLES) {
    try {
      await ensureTitle(fixture.tmdbId, fixture.mediaType);
      stored += 1;
    } catch (error) {
      failures.push(`${fixture.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`Stored ${stored} titles in the candidate cache.`);
  if (failures.length > 0) {
    console.log(`\n${failures.length} failed:`);
    for (const failure of failures) console.log(`  ${failure}`);
  }
  console.log(`Title rows now: ${await prisma.title.count()}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
