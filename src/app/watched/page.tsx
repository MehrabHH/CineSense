import Link from "next/link";

import { LibraryList } from "@/components/library/LibraryList";
import { EmptyState } from "@/components/ui/EmptyState";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { getLibraryCounts, listByStatus } from "@/lib/db/library";

export const metadata = {
  title: "Watched",
  description: "Everything you have watched, with your ratings.",
};

/** Reads per-user data from a cookie, so it can never be prerendered. */
export const dynamic = "force-dynamic";

export default async function WatchedPage() {
  const userId = await getCurrentUserId();

  const [entries, counts] = userId
    ? await Promise.all([
        listByStatus(userId, ["WATCHED", "WATCHING", "PAUSED", "DROPPED"]),
        getLibraryCounts(userId),
      ])
    : [[], null];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <h1 className="text-3xl font-semibold sm:text-4xl">Watched</h1>
        {counts ? (
          <p className="mt-3 text-fg-secondary">
            {counts.watched} watched
            {counts.watching > 0 ? `, ${counts.watching} in progress` : ""} ·{" "}
            {counts.rated} rated
            {counts.withDetailScores > 0
              ? ` · ${counts.withDetailScores} with per-aspect scores`
              : ""}
          </p>
        ) : null}
      </header>

      <div className="mt-8">
        {entries.length === 0 ? (
          <EmptyState
            title="No titles yet"
            description="Search for something you have watched to start building your taste profile."
            action={
              <Link
                href="/search"
                className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
              >
                Search for a title
              </Link>
            }
          />
        ) : (
          <LibraryList entries={entries} />
        )}
      </div>
    </div>
  );
}
