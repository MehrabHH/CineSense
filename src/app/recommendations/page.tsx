import Link from "next/link";

import { RecommendationCard } from "@/components/recommend/RecommendationCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { listForTasteProfile } from "@/lib/db/library";
import { prisma } from "@/lib/db/prisma";
import { recommend } from "@/lib/recommend/index";
import { candidateFromTitle } from "@/lib/recommend/sources";
import { fromLibraryRows } from "@/lib/taste/adapters";
import { buildTasteProfile } from "@/lib/taste/profile";

export const metadata = {
  title: "Recommendations",
  description: "Films and series matched to your taste profile, with the reasoning shown.",
};

export const dynamic = "force-dynamic";

/**
 * All scoring happens in `lib/recommend`. This component only fetches and renders — keeping the
 * arithmetic out of React is what lets the same engine be tested from a script and, later, reused by
 * a cron job or an API route without dragging a component tree along with it.
 */
export default async function RecommendationsPage() {
  const userId = await getCurrentUserId();
  const rows = userId ? await listForTasteProfile(userId) : [];

  const history = fromLibraryRows(rows);
  const profile = buildTasteProfile(history);

  const titles = await prisma.title.findMany({
    select: {
      tmdbId: true,
      mediaType: true,
      name: true,
      overview: true,
      posterPath: true,
      backdropPath: true,
      releaseDate: true,
      genres: true,
      keywords: true,
      language: true,
      credits: true,
      voteAverage: true,
      voteCount: true,
      popularity: true,
    },
    orderBy: { popularity: "desc" },
    take: 500,
  });

  const result = recommend({
    profile,
    history,
    candidates: titles.map((row) => candidateFromTitle(row)),
    library: rows.map((row) => ({
      status: row.status,
      tmdbId: row.title?.tmdbId ?? null,
      mediaType: row.title?.mediaType ?? row.sourceMediaType,
      name: row.title?.name ?? row.sourceName ?? "",
    })),
    limit: 12,
  });

  const hasAnything = result.categories.some((category) => category.items.length > 0);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="max-w-prose">
        <h1 className="text-3xl font-semibold sm:text-4xl">Recommendations</h1>
        <p className="mt-3 text-fg-secondary">
          {profile.totals.profiled > 0
            ? `Matched against your ${profile.totals.profiled.toLocaleString()} viewed titles. Every suggestion says why it is here.`
            : "Add some titles you have watched and this fills with suggestions that explain themselves."}
        </p>
      </header>

      {result.coldStart && profile.totals.profiled > 0 ? (
        <div className="mt-6 rounded-card border border-border bg-surface px-5 py-4">
          <h2 className="text-sm font-medium text-fg">Your profile is still developing</h2>
          <p className="mt-1.5 text-sm text-fg-secondary">
            With {profile.totals.profiled}{" "}
            {profile.totals.profiled === 1 ? "title" : "titles"} logged, there is not yet enough to
            rank on taste alone, so these lean on general quality instead. Rate a few more and the
            suggestions become genuinely personal.
          </p>
          <Link
            href="/search"
            className="mt-4 inline-flex rounded-full bg-accent px-4 py-2 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
          >
            Add more watched titles
          </Link>
        </div>
      ) : null}

      {profile.totals.profiled === 0 ? (
        <EmptyState
          className="mt-10"
          title="Nothing to recommend from yet"
          description="CineSense needs to know what you have watched before it can suggest anything honestly."
          action={
            <Link
              href="/search"
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
            >
              Add what you have watched
            </Link>
          }
        />
      ) : !hasAnything ? (
        <EmptyState
          className="mt-10"
          title="No candidates to score"
          description="Your taste profile is ready, but there is nothing in the catalogue to rank against it yet. Adding a TMDB access token lets CineSense pull in candidates to score."
        />
      ) : (
        <div className="mt-10 space-y-14">
          {result.categories.map((category) => (
            <section key={category.key} aria-labelledby={`heading-${category.key}`}>
              <header className="mb-5">
                <h2 id={`heading-${category.key}`} className="text-xl font-semibold tracking-tight">
                  {category.title}
                </h2>
                <p className="mt-1 text-sm text-fg-secondary">{category.description}</p>
              </header>

              {category.items.length === 0 ? (
                <p className="rounded-card border border-dashed border-border bg-surface/40 px-5 py-6 text-sm text-fg-muted">
                  {category.note}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {category.items.map((item) => (
                    <RecommendationCard key={item.candidate.key} item={item} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <footer className="mt-16 text-xs text-fg-muted">
        {result.diagnostics.candidatesConsidered.toLocaleString()} candidates scored,{" "}
        {result.diagnostics.excluded.toLocaleString()} excluded as already watched or dismissed.
        Profile confidence {Math.round(result.diagnostics.profileConfidence * 100)}%.
      </footer>
    </div>
  );
}
