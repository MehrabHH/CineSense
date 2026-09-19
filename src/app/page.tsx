import Link from "next/link";
import { Suspense } from "react";

import { Shelf, ShelfEmpty, ShelfItem } from "@/components/dashboard/Shelf";
import { ShelfCard } from "@/components/dashboard/ShelfCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { env } from "@/env";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { listByStatus } from "@/lib/db/library";
import { prisma } from "@/lib/db/prisma";
import { recommend } from "@/lib/recommend/index";
import { candidateFromTitle } from "@/lib/recommend/sources";
import { emptyProfile, getTasteProfile } from "@/lib/taste/cache";

export const metadata = {
  title: "CineSense",
  description: "Recommendations built from your own viewing history, with the reasoning shown.",
};

export const dynamic = "force-dynamic";

/**
 * The dashboard.
 *
 * Each shelf is its own async component inside a Suspense boundary, so the page shell and the
 * greeting appear immediately and the slower sections stream in behind their own skeletons. Without
 * that, the whole page would wait on the recommendation pass — the most expensive query here — before
 * showing anything at all.
 */

function ShelfSkeleton({ title }: { title: string }) {
  return (
    <section>
      <div className="mb-4 px-4 sm:px-6">
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
      </div>
      <div className="flex gap-4 overflow-hidden px-4 pb-2 sm:gap-5 sm:px-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="w-[9.5rem] shrink-0 sm:w-44 lg:w-48">
            <Skeleton className="aspect-poster w-full rounded-card" />
            <Skeleton className="mt-2.5 h-3.5 w-4/5" />
            <Skeleton className="mt-1.5 h-3 w-2/5" />
          </div>
        ))}
      </div>
    </section>
  );
}

async function RecommendationShelf() {
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const { profile, history } = await getTasteProfile(userId);
  if (profile.totals.profiled === 0) return null;

  const [titles, library] = await Promise.all([
    prisma.title.findMany({
      select: {
        tmdbId: true, mediaType: true, name: true, overview: true, posterPath: true,
        backdropPath: true, releaseDate: true, genres: true, keywords: true, language: true,
        credits: true, voteAverage: true, voteCount: true, popularity: true,
      },
      orderBy: { popularity: "desc" },
      take: 300,
    }),
    prisma.userTitle.findMany({
      where: { userId },
      select: {
        status: true,
        sourceName: true,
        sourceMediaType: true,
        title: { select: { tmdbId: true, mediaType: true, name: true } },
      },
    }),
  ]);

  const result = recommend({
    profile,
    history,
    candidates: titles.map((row) => candidateFromTitle(row)),
    library: library.map((row) => ({
      status: row.status,
      tmdbId: row.title?.tmdbId ?? null,
      mediaType: row.title?.mediaType ?? row.sourceMediaType,
      name: row.title?.name ?? row.sourceName ?? "",
    })),
    limit: 10,
  });

  const primary = result.categories.find((category) => category.items.length > 0);
  if (!primary) return null;

  return (
    <Shelf
      title={primary.title}
      subtitle={primary.description}
      href="/recommendations"
      linkLabel="All recommendations"
    >
      {primary.items.map((item) => (
        <ShelfItem key={item.candidate.key}>
          <ShelfCard
            name={item.candidate.name}
            year={item.candidate.year}
            mediaType={item.candidate.mediaType}
            posterPath={item.candidate.posterPath}
            tmdbId={item.candidate.tmdbId}
            badge={`${item.match}%`}
            caption={item.explanation}
          />
        </ShelfItem>
      ))}
    </Shelf>
  );
}

async function RecentlyWatchedShelf() {
  const userId = await getCurrentUserId();
  const entries = userId
    ? await listByStatus(userId, ["WATCHED", "WATCHING", "PAUSED"])
    : [];

  return (
    <Shelf
      title="Recently watched"
      subtitle="The last thing you logged, and what came before it."
      href="/watched"
    >
      {entries.length === 0 ? (
        <ShelfEmpty>
          Nothing logged yet.{" "}
          <Link href="/search" className="text-accent underline-offset-4 hover:underline">
            Search for something you have watched
          </Link>{" "}
          to start building your taste profile.
        </ShelfEmpty>
      ) : (
        entries.slice(0, 12).map((entry) => (
          <ShelfItem key={entry.id}>
            <ShelfCard
              name={entry.title.name}
              year={entry.title.year}
              mediaType={entry.title.mediaType}
              posterPath={entry.title.posterPath}
              tmdbId={entry.isMatched ? entry.title.tmdbId : null}
              badge={entry.rating !== null ? entry.rating.toFixed(1) : undefined}
              caption={entry.isRewatch ? "Rewatched" : undefined}
            />
          </ShelfItem>
        ))
      )}
    </Shelf>
  );
}

async function WatchlistShelf() {
  const userId = await getCurrentUserId();
  const entries = userId ? await listByStatus(userId, "WATCHLIST") : [];

  if (entries.length === 0) return null;

  return (
    <Shelf
      title="On your watchlist"
      subtitle={`${entries.length.toLocaleString()} saved for later.`}
      href="/watchlist"
    >
      {entries.slice(0, 12).map((entry) => (
        <ShelfItem key={entry.id}>
          <ShelfCard
            name={entry.title.name}
            year={entry.title.year}
            mediaType={entry.title.mediaType}
            posterPath={entry.title.posterPath}
            tmdbId={entry.isMatched ? entry.title.tmdbId : null}
          />
        </ShelfItem>
      ))}
    </Shelf>
  );
}

async function TasteSummary() {
  const userId = await getCurrentUserId();
  const { profile } = userId ? await getTasteProfile(userId) : await emptyProfile();

  if (profile.totals.profiled === 0) return null;

  return (
    <section className="px-4 sm:px-6">
      <div className="rounded-card border border-border bg-surface px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Your taste, in short</h2>
          <Link
            href="/taste"
            className="text-sm text-fg-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            Full breakdown
          </Link>
        </div>

        <ul className="mt-4 space-y-2.5">
          {profile.summary.slice(0, 3).map((sentence) => (
            <li key={sentence} className="flex gap-3 text-sm leading-relaxed text-fg-secondary">
              <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
              {sentence}
            </li>
          ))}
        </ul>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Viewed", profile.totals.profiled.toLocaleString()],
            ["Rated", profile.totals.rated.toLocaleString()],
            ["Rewatched", profile.totals.rewatched.toLocaleString()],
            ["Confidence", `${Math.round(profile.confidence.overall * 100)}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md bg-surface-raised px-3 py-2.5">
              <dt className="text-xs tracking-wide text-fg-muted uppercase">{label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Only rendered when something genuinely needs configuring, so it is not permanent furniture. */
function SetupNotice() {
  if (!env.USE_TMDB_FIXTURES) return null;

  return (
    <section className="px-4 sm:px-6">
      <div className="rounded-card border border-border bg-surface/60 px-5 py-4 text-sm">
        <p className="text-fg-secondary">
          <span className="font-medium text-fg">Running on development fixtures.</span> Add a TMDB
          read access token to <code className="font-mono text-xs text-accent">.env</code> and set{" "}
          <code className="font-mono text-xs text-accent">USE_TMDB_FIXTURES=&quot;false&quot;</code>{" "}
          to search the real catalogue.
        </p>
      </div>
    </section>
  );
}

export default async function DashboardPage() {
  const userId = await getCurrentUserId();
  const hasLibrary = userId
    ? (await prisma.userTitle.count({ where: { userId } })) > 0
    : false;

  return (
    <div className="mx-auto w-full max-w-7xl py-8 sm:py-12">
      <header className="px-4 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {hasLibrary ? "Welcome back." : "Work out what you actually like."}
        </h1>
        <p className="mt-3 max-w-prose text-fg-secondary">
          {hasLibrary
            ? "Picking up where you left off, with suggestions drawn from what you have already watched."
            : "Add the films and series you have watched. CineSense builds a taste profile from them and recommends titles that match it — explaining every suggestion it makes."}
        </p>

        {!hasLibrary ? (
          <Link
            href="/search"
            className="mt-7 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
          >
            Start with a search
          </Link>
        ) : null}
      </header>

      <div className="mt-10 space-y-12">
        <Suspense fallback={<ShelfSkeleton title="For you" />}>
          <RecommendationShelf />
        </Suspense>

        <Suspense fallback={null}>
          <TasteSummary />
        </Suspense>

        <Suspense fallback={<ShelfSkeleton title="Recently watched" />}>
          <RecentlyWatchedShelf />
        </Suspense>

        <Suspense fallback={null}>
          <WatchlistShelf />
        </Suspense>

        <SetupNotice />
      </div>
    </div>
  );
}
