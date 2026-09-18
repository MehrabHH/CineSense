import type { TasteConfidence } from "@/lib/taste/types";
import { cn } from "@/lib/utils/cn";

function describe(value: number): string {
  if (value >= 0.8) return "Strong";
  if (value >= 0.6) return "Reasonable";
  if (value >= 0.35) return "Provisional";
  return "Early";
}

/**
 * How much of this profile to believe, with the reasons it is not higher.
 *
 * Shown at the top rather than buried at the bottom: a reader needs to know how firm the figures are
 * before reading them, and the caveats are generated from actual coverage rather than written as
 * boilerplate hedging.
 */
export function ConfidenceMeter({
  confidence,
  className,
}: {
  confidence: TasteConfidence;
  className?: string;
}) {
  const percent = Math.round(confidence.overall * 100);

  return (
    <div className={cn("rounded-card border border-border bg-surface px-5 py-4", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-medium text-fg">
          Confidence: {describe(confidence.overall)}
        </h2>
        <span className="text-sm tabular-nums text-fg-muted">{percent}%</span>
      </div>

      <div
        role="meter"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Profile confidence"
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-chart-track"
      >
        <div className="h-full rounded-full bg-chart-positive" style={{ width: `${Math.max(2, percent)}%` }} />
      </div>

      {confidence.caveats.length > 0 ? (
        <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-fg-muted">
          {confidence.caveats.map((caveat) => (
            <li key={caveat} className="flex gap-2">
              <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-border-strong" />
              {caveat}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
