import { Suspense } from "react";

import { SearchInput } from "@/components/search/SearchInput";
import { TitleGrid, TitleGridSkeleton } from "@/components/title/TitleGrid";
import { EmptyState } from "@/components/ui/EmptyState";
import { getTrendingTitles, searchTitles, TmdbError } from "@/lib/tmdb/client";
import type { SearchResultPage, TitleSummary } from "@/lib/types/domain";

export const metadata = {
  title: "Search",
  description: "Find a film or series to add to your history.",
};

function readQuery(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function describeFailure(error: unknown): string {
  if (!(error instanceof TmdbError)) {
    return "Something went wrong while searching.";
  }
  if (error.status === 401) {
    return "The TMDB token was rejected. Check TMDB_ACCESS_TOKEN in .env.";
  }
  if (error.status === 429) {
    return "TMDB is rate limiting these requests. Wait a moment and try again.";
  }
  return error.message;
}

type Outcome<T> = { ok: true; data: T } | { ok: false; message: string };

/**
 * Fetching is kept separate from rendering so the failure path is a value rather than an
 * exception caught around JSX — React renders components lazily, so a try/catch wrapped around
 * returned JSX would not actually catch anything it appears to guard.
 */
async function fetchSearch(query: string): Promise<Outcome<SearchResultPage>> {
  try {
    return { ok: true, data: await searchTitles(query) };
  } catch (error) {
    return { ok: false, message: describeFailure(error) };
  }
}

async function fetchTrending(): Promise<TitleSummary[]> {
  try {
    return await getTrendingTitles();
  } catch {
    // Suggestions are a nicety; failing to load them should not break the page.
    return [];
  }
}

async function SearchResults({ query }: { query: string }) {
  if (!query) {
    const trending = await fetchTrending();

    if (trending.length === 0) {
      return (
        <EmptyState
          title="Search for something you have watched"
          description="Start typing a film or series title. Everything you add builds the taste profile that drives your recommendations."
        />
      );
    }

    return (
      <section aria-labelledby="trending-heading">
        <h2 id="trending-heading" className="mb-5 text-sm font-medium text-fg-secondary">
          Popular right now
        </h2>
        <TitleGrid titles={trending} />
      </section>
    );
  }

  const outcome = await fetchSearch(query);

  if (!outcome.ok) {
    return <EmptyState title="Search is unavailable" description={outcome.message} />;
  }

  const { results, totalResults } = outcome.data;

  if (results.length === 0) {
    return (
      <EmptyState
        title={`Nothing found for "${query}"`}
        description="Check the spelling, or try the original-language title. Some titles are listed under a different name."
      />
    );
  }

  return (
    <section aria-labelledby="results-heading">
      <h2 id="results-heading" className="mb-5 text-sm text-fg-secondary">
        {totalResults.toLocaleString()} {totalResults === 1 ? "result" : "results"} for{" "}
        <span className="font-medium text-fg">{query}</span>
      </h2>
      <TitleGrid titles={results} />
    </section>
  );
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const params = await searchParams;
  const query = readQuery(params.q).trim();

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold sm:text-4xl">Search</h1>
        <p className="mt-3 text-fg-secondary">
          Add what you have already watched, and CineSense works out what you actually like.
        </p>
      </header>

      <div className="mx-auto mt-8 max-w-2xl">
        <SearchInput initialQuery={query} />
      </div>

      <div className="mt-12">
        {/* Keying on the query restarts the boundary, so each new search shows the skeleton. */}
        <Suspense key={query} fallback={<TitleGridSkeleton />}>
          <SearchResults query={query} />
        </Suspense>
      </div>
    </div>
  );
}
