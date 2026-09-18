import { Badge } from "@/components/ui/Badge";
import type { TitleHighlight } from "@/lib/taste/types";

/** Titles as compact rows. No bar: the interesting thing here is the title, not a magnitude. */
export function HighlightList({
  titles,
  emptyLabel,
}: {
  titles: TitleHighlight[];
  emptyLabel: string;
}) {
  if (titles.length === 0) {
    return <p className="text-sm text-fg-muted">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-2.5">
      {titles.map((title) => (
        <li key={title.key} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="text-sm text-fg">{title.name}</span>
          {title.year ? <span className="text-xs text-fg-muted">{title.year}</span> : null}
          {title.rating !== null ? (
            <span className="text-xs tabular-nums text-accent">{title.rating.toFixed(1)}</span>
          ) : null}
          {title.favoriteRank ? (
            <Badge tone="accent">{"★".repeat(title.favoriteRank)}</Badge>
          ) : null}
          {title.isRewatch ? <Badge>Rewatched</Badge> : null}
          {title.genres.length > 0 ? (
            <span className="text-xs text-fg-muted">{title.genres.slice(0, 3).join(", ")}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
