import Link from "next/link";

import { LibraryActions } from "@/components/library/LibraryActions";
import { PosterImage } from "@/components/title/PosterImage";
import { Badge } from "@/components/ui/Badge";
import type { ScoredCandidate } from "@/lib/recommend/types";
import { titleHref } from "@/lib/utils/routes";

import { MatchBadge } from "./MatchBadge";
import { ScoreBreakdown } from "./ScoreBreakdown";

/**
 * One recommendation.
 *
 * The explanation sits directly under the title rather than behind a hover or a tooltip, because it
 * is the reason the card is there at all — a match percentage without it is just a number asking to
 * be trusted.
 */
export function RecommendationCard({ item }: { item: ScoredCandidate }) {
  const { candidate } = item;
  const linkable = candidate.tmdbId !== null && candidate.mediaType !== null;

  const poster = (
    <div className="relative">
      <PosterImage
        path={candidate.posterPath}
        name={candidate.name}
        className="transition-transform duration-300 ease-[var(--ease-out-soft)] group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_-16px_rgb(0_0_0/0.8)]"
      />
      <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-1.5">
        <MatchBadge match={item.match} />
        {candidate.onWatchlist ? <Badge tone="solid">On your watchlist</Badge> : null}
      </div>
    </div>
  );

  return (
    <article className="flex flex-col">
      {linkable && candidate.mediaType ? (
        <Link
          href={titleHref(candidate.mediaType, candidate.tmdbId!)}
          className="group block rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {poster}
        </Link>
      ) : (
        <div className="group">{poster}</div>
      )}

      <div className="mt-3 flex-1">
        <h3 className="text-sm leading-snug font-medium text-fg">
          {linkable && candidate.mediaType ? (
            <Link
              href={titleHref(candidate.mediaType, candidate.tmdbId!)}
              className="hover:text-accent"
            >
              {candidate.name}
            </Link>
          ) : (
            candidate.name
          )}
        </h3>

        <p className="mt-1 text-xs text-fg-muted">
          {candidate.year ?? "Year unknown"} · {candidate.mediaType === "TV" ? "Series" : "Film"}
        </p>

        <p className="mt-2 text-xs leading-relaxed text-fg-secondary">{item.explanation}</p>

        <ScoreBreakdown contributions={item.contributions} total={item.total} />
      </div>

      {linkable && candidate.mediaType ? (
        <LibraryActions
          className="mt-3"
          compact
          tmdbId={candidate.tmdbId!}
          mediaType={candidate.mediaType}
          status={candidate.onWatchlist ? "WATCHLIST" : null}
          rating={null}
        />
      ) : (
        <p className="mt-3 text-xs text-fg-muted">
          Not matched to TMDB yet, so it cannot be saved from here.
        </p>
      )}
    </article>
  );
}
