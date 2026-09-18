import { TASTE_DIMENSIONS } from "@/lib/taste/dimensions";
import type { DimensionAffinity } from "@/lib/taste/dimensionAffinity";
import { cn } from "@/lib/utils/cn";

/**
 * The ten rating dimensions, shown two ways because they answer different questions.
 *
 * `Average` is how generously each aspect is scored. `Leverage` is a diverging measure — how much an
 * aspect outshining the rest of a title moves enjoyment — so it can be negative, and is drawn from a
 * neutral centre with warm and cool poles. The two are side by side deliberately: an aspect can
 * score high on average and still have no bearing on whether a title lands.
 */

const MAX_SCORE = 10;

function LeverageBar({ value, max }: { value: number; max: number }) {
  const magnitude = max > 0 ? Math.min(100, (Math.abs(value) / max) * 100) : 0;
  const positive = value >= 0;

  return (
    <div className="relative h-2 w-full" title={`Leverage ${value >= 0 ? "+" : ""}${value.toFixed(3)}`}>
      {/* Track, with a neutral centre tick marking zero — the midpoint must read as "nothing". */}
      <div className="absolute inset-0 rounded-full bg-chart-track" />
      <div className="absolute inset-y-[-2px] left-1/2 w-px -translate-x-1/2 bg-chart-neutral" />
      <div
        className={cn(
          "absolute top-0 h-full",
          positive ? "left-1/2 rounded-r-full bg-chart-positive" : "right-1/2 rounded-l-full bg-chart-negative",
        )}
        style={{ width: `${magnitude / 2}%` }}
      />
    </div>
  );
}

export function DimensionChart({ affinities }: { affinities: DimensionAffinity[] }) {
  if (affinities.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        No per-aspect scores yet. Rate a title across the ten dimensions and this fills in.
      </p>
    );
  }

  const ordered = [...affinities].sort((a, b) => b.leverage - a.leverage);
  const maxLeverage = Math.max(...ordered.map((item) => Math.abs(item.leverage)), 0.1);
  const axis = TASTE_DIMENSIONS;

  return (
    <div>
      <div className="hidden grid-cols-[1fr_5rem_1fr_4rem] gap-x-4 pb-2 text-xs tracking-wide text-fg-muted uppercase sm:grid">
        <span>Dimension</span>
        <span className="text-right">Average</span>
        <span className="text-center">Leverage</span>
        <span className="text-right">Titles</span>
      </div>

      <ul className="divide-y divide-border">
        {ordered.map((item) => {
          const definition = axis.find((dimension) => dimension.key === item.key);

          return (
            <li
              key={item.key}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1fr_5rem_1fr_4rem]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-fg">{item.label}</p>
                <p className="text-xs text-fg-muted sm:hidden">
                  {item.mean.toFixed(2)} avg · leverage {item.leverage >= 0 ? "+" : ""}
                  {item.leverage.toFixed(3)} · {item.sampleSize} titles
                </p>
              </div>

              <div className="hidden items-center gap-2 sm:flex sm:justify-end">
                <span className="text-sm tabular-nums text-fg-secondary">
                  {item.mean.toFixed(2)}
                </span>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <LeverageBar value={item.leverage} max={maxLeverage} />
              </div>

              <span className="hidden text-right text-xs tabular-nums text-fg-muted sm:block">
                {item.sampleSize}
              </span>

              {definition ? <span className="sr-only">{definition.strongPhrase}</span> : null}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-fg-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-4 rounded-full bg-chart-positive" />
          Raises enjoyment when it stands out
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-4 rounded-full bg-chart-negative" />
          Lowers it
        </span>
        <span>Average is out of {MAX_SCORE}.</span>
      </div>
    </div>
  );
}
