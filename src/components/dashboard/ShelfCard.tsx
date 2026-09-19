import Link from "next/link";

import { PosterImage } from "@/components/title/PosterImage";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";
import type { MediaType } from "@/lib/types/domain";
import { titleHref } from "@/lib/utils/routes";

/**
 * A compact poster card for a shelf.
 *
 * Deliberately lighter than the recommendation card: a shelf is scanned, so it carries a poster, a
 * name and at most one piece of context. Anything more turns a glanceable row into a wall.
 */
export function ShelfCard({
  name,
  year,
  mediaType,
  posterPath,
  tmdbId,
  badge,
  caption,
  className,
}: {
  name: string;
  year: number | null;
  mediaType: MediaType | null;
  posterPath: string | null;
  tmdbId: number | null;
  badge?: string;
  caption?: string;
  className?: string;
}) {
  const linkable = tmdbId !== null && tmdbId > 0 && mediaType !== null;

  const body = (
    <>
      <div className="relative">
        <PosterImage
          path={posterPath}
          name={name}
          size="w342"
          sizes="(min-width: 1024px) 12rem, (min-width: 640px) 11rem, 9.5rem"
          className="transition-transform duration-300 ease-[var(--ease-out-soft)] group-hover:-translate-y-1 group-hover:shadow-[0_16px_36px_-14px_rgb(0_0_0/0.8)]"
        />
        {badge ? (
          <span className="pointer-events-none absolute top-2 left-2">
            <Badge tone="solid">{badge}</Badge>
          </span>
        ) : null}
      </div>

      <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-medium text-fg transition-colors group-hover:text-accent">
        {name}
      </h3>
      <p className="mt-0.5 text-xs text-fg-muted">
        {year ?? "Year unknown"}
        {mediaType ? ` · ${mediaType === "TV" ? "Series" : "Film"}` : ""}
      </p>
      {caption ? (
        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-fg-secondary">{caption}</p>
      ) : null}
    </>
  );

  if (!linkable) {
    return <article className={cn("group", className)}>{body}</article>;
  }

  return (
    <Link
      href={titleHref(mediaType, tmdbId)}
      className={cn(
        "group block rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent",
        className,
      )}
    >
      {body}
    </Link>
  );
}
