import Link from "next/link";

import { ConfidenceMeter } from "@/components/taste/ConfidenceMeter";
import { DimensionChart } from "@/components/taste/DimensionChart";
import { ConfidenceNote, FacetBars } from "@/components/taste/FacetBars";
import { HighlightList } from "@/components/taste/HighlightList";
import { RatingHistogram } from "@/components/taste/RatingHistogram";
import { SectionCard } from "@/components/taste/SectionCard";
import { StatTile } from "@/components/taste/StatTile";
import { EmptyState } from "@/components/ui/EmptyState";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { listForTasteProfile } from "@/lib/db/library";
import { fromLibraryRows } from "@/lib/taste/adapters";
import { buildTasteProfile, byFrequency } from "@/lib/taste/profile";

export const metadata = {
  title: "Your Taste",
  description: "What CineSense has worked out about what you like, and why.",
};

/** Per-user and computed from live rows on every request. */
export const dynamic = "force-dynamic";

const TOP_N = 8;

export default async function TastePage() {
  const userId = await getCurrentUserId();
  const rows = userId ? await listForTasteProfile(userId) : [];
  const profile = buildTasteProfile(fromLibraryRows(rows));

  if (profile.totals.profiled === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header>
          <h1 className="text-3xl font-semibold sm:text-4xl">Your Taste</h1>
          <p className="mt-3 max-w-prose text-fg-secondary">
            Once you have marked a few titles as watched, this page explains what CineSense thinks
            you like — and shows the figures it drew that from.
          </p>
        </header>

        <EmptyState
          className="mt-10"
          title="Nothing to analyse yet"
          description="Add some titles you have watched, ideally with ratings. A handful is enough to start; the picture sharpens from there."
          action={
            <Link
              href="/search"
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
            >
              Add what you have watched
            </Link>
          }
        />
      </div>
    );
  }

  const { totals, facets, dimensions, ratings, rewatch, highlights } = profile;

  const genreSource = facets.personalGenres.length > 0 ? facets.personalGenres : facets.genres;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <h1 className="text-3xl font-semibold sm:text-4xl">Your Taste</h1>
        <p className="mt-3 max-w-prose text-fg-secondary">
          Every figure here is computed from your {totals.profiled.toLocaleString()} viewed{" "}
          {totals.profiled === 1 ? "title" : "titles"}. Nothing is preset — change what you have
          watched or how you have rated it and this page changes with it.
        </p>
      </header>

      {profile.summary.length > 0 ? (
        <SectionCard
          title="In short"
          subtitle="Assembled from the figures below, not written in advance."
        >
          <ul className="space-y-2.5">
            {profile.summary.map((sentence) => (
              <li key={sentence} className="flex gap-3 text-fg-secondary">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                <span className="leading-relaxed">{sentence}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <ConfidenceMeter confidence={profile.confidence} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Viewed" value={totals.profiled.toLocaleString()} />
        <StatTile
          label="Rated"
          value={totals.rated.toLocaleString()}
          detail={`${Math.round((totals.rated / totals.profiled) * 100)}% of viewed`}
        />
        <StatTile label="Scored in detail" value={totals.withDimensionScores.toLocaleString()} detail="all ten aspects" />
        <StatTile label="Rewatched" value={totals.rewatched.toLocaleString()} detail={`${Math.round(rewatch.rate * 100)}% of viewed`} />
        <StatTile label="Favourites" value={totals.favorites.toLocaleString()} />
        <StatTile label="Watchlist" value={totals.watchlist.toLocaleString()} detail="not counted above" />
      </div>

      <SectionCard
        title="What seems to drive your enjoyment"
        subtitle="Early taste signals from your ten per-aspect scores."
        note={
          `Based on ${dimensions.scoredTitles} titles scored across all ten aspects, using the current method, and not a settled conclusion. ` +
          `"Leverage" asks whether an aspect standing out above the rest of a title moves your enjoyment, measured against each title's own average so that general quality is factored out. ` +
          `Plain correlation is not used for ranking here: because these ten scores feed your overall rating, all of them correlate with it strongly (0.59-0.80), which cannot separate them. ` +
          `Leverage measures variation within a title, so an aspect you score uniformly may look inert even if it is a precondition for what you choose to watch at all.`
        }
      >
        <DimensionChart affinities={dimensions.affinities} />
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Your genre vocabulary"
          subtitle="Your own labels, ranked by how far above your baseline you rate them."
          note="Ranked by preference rather than frequency, and weighted by sample size so a label used twice cannot outrank one used thirty times."
        >
          <FacetBars items={genreSource.slice(0, TOP_N)} metric="lift" />
          <ConfidenceNote items={genreSource.slice(0, TOP_N)} />
        </SectionCard>

        <SectionCard
          title="What you watch most"
          subtitle="The same labels by share of your history — which is a different question."
        >
          <FacetBars items={byFrequency(genreSource, TOP_N)} metric="share" />
        </SectionCard>
      </div>

      {facets.genres.length > 0 && facets.personalGenres.length > 0 ? (
        <SectionCard
          title="TMDB genres"
          subtitle="The standard genre list, for comparison with your own vocabulary."
        >
          <FacetBars items={facets.genres.slice(0, TOP_N)} metric="lift" />
        </SectionCard>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="People behind the camera"
          subtitle="Ranked by preference, weighted by how many of their titles you have seen."
          note="Imported entries record director, writer and cinematographer in one field, so this mixes those roles together — a credited author or director of photography can appear here. Roles separate out once titles are matched to TMDB, which credits them individually."
        >
          <FacetBars
            items={facets.directors.slice(0, TOP_N)}
            metric="lift"
            emptyLabel="No director appears on more than one title yet."
          />
          <ConfidenceNote items={facets.directors.slice(0, TOP_N)} />
        </SectionCard>

        <SectionCard title="Actors" subtitle="Same measure, applied to the cast you have seen most.">
          <FacetBars
            items={facets.actors.slice(0, TOP_N)}
            metric="lift"
            emptyLabel="No actor appears on more than one title yet."
          />
          <ConfidenceNote items={facets.actors.slice(0, TOP_N)} />
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Languages" subtitle="Where your ratings run highest.">
          <FacetBars items={facets.languages.slice(0, TOP_N)} metric="lift" />
        </SectionCard>

        <SectionCard title="Countries of origin" subtitle="By preference, not volume.">
          <FacetBars items={facets.countries.slice(0, TOP_N)} metric="lift" />
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Films or series" subtitle="Which format you reach for, and which lands better.">
          <FacetBars items={facets.mediaTypes} metric="share" />
        </SectionCard>

        <SectionCard title="Release periods" subtitle="Which eras you watch, by decade of release.">
          <FacetBars items={byFrequency(facets.eras, 10)} metric="share" showRating={false} />
        </SectionCard>
      </div>

      <SectionCard
        title="How you rate"
        subtitle={`${ratings.normalizer.description}. Everything above is measured against that midpoint, not against a fixed 5.`}
        note={
          ratings.usesCompressedScale
            ? "Your ratings never reach the bottom of the scale, so a low score from you is not a middling one. Preference figures are centred on your own median instead of the nominal midpoint."
            : undefined
        }
      >
        <RatingHistogram ratings={ratings} />
      </SectionCard>

      <SectionCard
        title="Rewatching"
        subtitle="Returning to something is an act rather than an opinion, so it is weighted separately."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTile label="Rewatched" value={rewatch.rewatched} detail={`${Math.round(rewatch.rate * 100)}% of viewed`} />
          <StatTile
            label="Avg rating, rewatched"
            value={rewatch.averageRatingRewatched?.toFixed(2) ?? "—"}
          />
          <StatTile
            label="Avg rating, seen once"
            value={rewatch.averageRatingSingleWatch?.toFixed(2) ?? "—"}
          />
        </div>

        {rewatch.topGenres.length > 0 ? (
          <div className="mt-6">
            <h3 className="mb-3 text-sm font-medium text-fg-secondary">
              What you return to most
            </h3>
            <FacetBars items={rewatch.topGenres} metric="share" showRating={false} />
          </div>
        ) : null}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Your favourites" subtitle="Titles you starred, strongest first.">
          <HighlightList titles={highlights.favorites} emptyLabel="Nothing starred yet." />
        </SectionCard>

        <SectionCard title="Watch of the year" subtitle="The ones you singled out.">
          <HighlightList
            titles={highlights.watchOfYear}
            emptyLabel="No title marked watch of the year."
          />
        </SectionCard>
      </div>

      <SectionCard title="Highest rated" subtitle="By your own score.">
        <HighlightList titles={highlights.topRated} emptyLabel="No ratings yet." />
      </SectionCard>

      <footer className="pb-4 text-xs text-fg-muted">
        Profile version {profile.version}, computed{" "}
        {new Date(profile.computedAt).toISOString().replace("T", " ").slice(0, 16)} UTC from{" "}
        {rows.length.toLocaleString()} library {rows.length === 1 ? "row" : "rows"}.
      </footer>
    </div>
  );
}
