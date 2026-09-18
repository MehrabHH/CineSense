import type { FacetItem } from "@/lib/taste/types";
import { cn } from "@/lib/utils/cn";

/**
 * A ranked list of facet values with an inline magnitude bar.
 *
 * Presented as a table with bars rather than as a chart, because the useful figures — how many
 * titles, the average rating, how far above baseline — all need to be readable at once, and a chart
 * would hide two of the three behind a tooltip. Every bar is one colour: these are nominal
 * categories, so shading them by value would double-encode length as hue and say nothing new.
 */

export type BarMetric = "share" | "lift";

function widthFor(item: FacetItem, metric: BarMetric, max: number): number {
  const value = metric === "share" ? item.share : Math.abs(item.lift);
  if (max <= 0) return 0;
  return Math.max(1.5, (value / max) * 100);
}

export function FacetBars({
  items,
  metric = "share",
  emptyLabel = "Not enough data yet.",
  showRating = true,
  className,
}: {
  items: FacetItem[];
  /** `share` shows how much of the library this covers; `lift` shows preference strength. */
  metric?: BarMetric;
  emptyLabel?: string;
  showRating?: boolean;
  className?: string;
}) {
  if (items.length === 0) {
    return <p className={cn("text-sm text-fg-muted", className)}>{emptyLabel}</p>;
  }

  const max = Math.max(
    ...items.map((item) => (metric === "share" ? item.share : Math.abs(item.lift))),
  );

  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => {
        const width = widthFor(item, metric, max);
        const negative = metric === "lift" && item.lift < 0;

        return (
          <li key={item.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-sm text-fg">{item.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                {metric === "share" ? `${Math.round(item.share * 100)}%` : formatLift(item.lift)}
                <span className="mx-1.5 text-border-strong">|</span>
                {item.count} {item.count === 1 ? "title" : "titles"}
                {showRating && item.averageRating !== null ? (
                  <>
                    <span className="mx-1.5 text-border-strong">|</span>
                    {item.averageRating.toFixed(1)} avg
                  </>
                ) : null}
              </span>
            </div>

            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-chart-track">
              <div
                className={cn("h-full rounded-full", negative ? "bg-chart-negative" : "bg-chart-positive")}
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function formatLift(lift: number): string {
  const sign = lift > 0 ? "+" : lift < 0 ? "" : "";
  return `${sign}${lift.toFixed(2)}`;
}

/**
 * Sample size shown as text, never as colour or opacity alone.
 *
 * A reader cannot recover "seen twice" from a faded bar, and confidence is the whole reason a
 * two-title director should not be read the same way as a thirty-title one.
 */
export function ConfidenceNote({ items }: { items: FacetItem[] }) {
  if (items.length === 0) return null;

  const thin = items.filter((item) => item.confidence < 0.5);
  if (thin.length === 0) return null;

  return (
    <p className="mt-4 text-xs text-fg-muted">
      {thin.length} of these {thin.length === 1 ? "rests" : "rest"} on fewer than four titles, so
      treat {thin.length === 1 ? "it" : "them"} as provisional.
    </p>
  );
}
