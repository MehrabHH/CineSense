import Link from "next/link";

import { PosterImage } from "@/components/title/PosterImage";
import { Badge } from "@/components/ui/Badge";
import { Rating } from "@/components/ui/Rating";
import type { LibraryEntry } from "@/lib/db/library";
import { titleHref } from "@/lib/utils/routes";

import { RatingInput } from "./RatingInput";

/**
 * A library row: poster, metadata and an inline rating control.
 *
 * A list rather than the poster grid used for search, because what matters here is the data attached
 * to each title — the rating, when it was watched, whether it was a rewatch — and a grid has nowhere
 * to put that.
 */
function Row({ entry, showRating }: { entry: LibraryEntry; showRating: boolean }) {
  const { title } = entry;

  return (
    <li className="flex gap-4 border-b border-border py-5 last:border-b-0">
      <Link href={titleHref(title.mediaType, title.tmdbId)} className="w-16 shrink-0 sm:w-20">
        <PosterImage path={title.posterPath} name={title.name} size="w185" sizes="80px" />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Link
            href={titleHref(title.mediaType, title.tmdbId)}
            className="font-medium text-fg hover:text-accent"
          >
            {title.name}
          </Link>
          <span className="text-sm text-fg-muted">{title.year ?? "Year unknown"}</span>
          <Badge>{title.mediaType === "TV" ? "Series" : "Film"}</Badge>
          {entry.isRewatch ? <Badge tone="accent">Rewatched</Badge> : null}
          {entry.isWatchOfYear ? <Badge tone="accent">Watch of the year</Badge> : null}
          {entry.favoriteRank ? (
            <Badge tone="accent">{"★".repeat(entry.favoriteRank)}</Badge>
          ) : null}
        </div>

        <p className="mt-1 text-sm text-fg-muted">
          {(entry.personalGenres.length > 0 ? entry.personalGenres : title.genres)
            .slice(0, 4)
            .join(", ")}
          {title.voteAverage ? (
            <>
              {" · TMDB "}
              <Rating value={title.voteAverage} className="text-xs" />
            </>
          ) : null}
        </p>

        {showRating ? (
          <RatingInput
            className="mt-3"
            tmdbId={title.tmdbId}
            mediaType={title.mediaType}
            value={entry.rating}
          />
        ) : null}
      </div>
    </li>
  );
}

export function LibraryList({
  entries,
  showRating = true,
}: {
  entries: LibraryEntry[];
  showRating?: boolean;
}) {
  return (
    <ul className="divide-y-0">
      {entries.map((entry) => (
        <Row key={entry.id} entry={entry} showRating={showRating} />
      ))}
    </ul>
  );
}
