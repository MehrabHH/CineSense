import Link from "next/link";

import { LibraryList } from "@/components/library/LibraryList";
import { EmptyState } from "@/components/ui/EmptyState";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { listByStatus } from "@/lib/db/library";

export const metadata = {
  title: "Watchlist",
  description: "Titles you have saved to watch later.",
};

export const dynamic = "force-dynamic";

export default async function WatchlistPage() {
  const userId = await getCurrentUserId();
  const entries = userId ? await listByStatus(userId, "WATCHLIST") : [];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <h1 className="text-3xl font-semibold sm:text-4xl">Watchlist</h1>
        <p className="mt-3 text-fg-secondary">
          {entries.length > 0
            ? `${entries.length} ${entries.length === 1 ? "title" : "titles"} saved for later.`
            : "Titles you save for later will appear here."}
        </p>
      </header>

      <div className="mt-8">
        {entries.length === 0 ? (
          <EmptyState
            title="Nothing saved yet"
            description="Add a title to your watchlist from its page, or from a recommendation."
            action={
              <Link
                href="/search"
                className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
              >
                Find something to watch
              </Link>
            }
          />
        ) : (
          /* Rating something you have not watched makes no sense, so the control is hidden here. */
          <LibraryList entries={entries} showRating={false} />
        )}
      </div>
    </div>
  );
}
