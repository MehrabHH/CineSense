import Link from "next/link";

import { Badge } from "@/components/ui/Badge";
import { Rating } from "@/components/ui/Rating";
import { titleHref } from "@/lib/utils/routes";
import type { TitleSummary } from "@/lib/types/domain";

import { PosterImage } from "./PosterImage";

export function TitleCard({
  title,
  priority = false,
}: {
  title: TitleSummary;
  priority?: boolean;
}) {
  return (
    <Link
      href={titleHref(title.mediaType, title.tmdbId)}
      className="group block rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      <div className="relative">
        <PosterImage
          path={title.posterPath}
          name={title.name}
          priority={priority}
          className="transition-transform duration-300 ease-[var(--ease-out-soft)] group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_-16px_rgb(0_0_0/0.8)]"
        />

        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-2">
          <Badge tone="solid">{title.mediaType === "TV" ? "Series" : "Film"}</Badge>
          {title.voteAverage ? (
            <Badge tone="solid">
              <Rating value={title.voteAverage} />
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-2.5 px-0.5">
        <h3 className="line-clamp-2 text-sm leading-snug font-medium text-fg transition-colors group-hover:text-accent">
          {title.name}
        </h3>
        <p className="mt-1 text-xs text-fg-muted">
          {title.year ?? "Year unknown"}
          {title.genres.length > 0 ? ` · ${title.genres.slice(0, 2).join(", ")}` : ""}
        </p>
      </div>
    </Link>
  );
}

export function TitleCardSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-poster w-full rounded-card" />
      <div className="mt-2.5 space-y-1.5 px-0.5">
        <div className="skeleton h-3.5 w-4/5 rounded" />
        <div className="skeleton h-3 w-2/5 rounded" />
      </div>
    </div>
  );
}
