"use client";

import { useState } from "react";

import { SIGNAL_LABELS } from "@/lib/recommend/weights";
import type { SignalContribution } from "@/lib/recommend/types";
import { cn } from "@/lib/utils/cn";

/**
 * The per-signal breakdown, behind a disclosure.
 *
 * Kept out of the way on purpose: the explanation sentence is what a normal reader wants, and a
 * column of signed numbers beside every poster would make the page look like a spreadsheet. It is
 * one click away because being able to see exactly which signals moved a score is what makes the
 * system debuggable and tunable.
 */
export function ScoreBreakdown({
  contributions,
  total,
}: {
  contributions: SignalContribution[];
  total: number;
}) {
  const [open, setOpen] = useState(false);

  const shown = contributions
    .filter((item) => Math.abs(item.points) >= 0.5)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));

  const max = Math.max(...shown.map((item) => Math.abs(item.points)), 1);

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="text-xs text-fg-muted underline underline-offset-2 hover:text-fg"
      >
        {open ? "Hide scoring" : "Why this recommendation?"}
      </button>

      {open ? (
        <div className="mt-3 rounded-md border border-border bg-canvas/60 p-3">
          <div className="mb-2 flex items-baseline justify-between text-xs">
            <span className="text-fg-secondary">Signal contributions</span>
            <span className="tabular-nums text-fg-muted">total {total.toFixed(1)}</span>
          </div>

          {shown.length === 0 ? (
            <p className="text-xs text-fg-muted">No signal contributed meaningfully.</p>
          ) : (
            <ul className="space-y-1.5">
              {shown.map((item) => {
                const positive = item.points >= 0;
                const width = (Math.abs(item.points) / max) * 100;

                return (
                  <li key={item.signal} className="grid grid-cols-[1fr_auto] gap-x-3 text-xs">
                    <span className="truncate text-fg-secondary">
                      {SIGNAL_LABELS[item.signal]}
                    </span>
                    <span
                      className={cn(
                        "tabular-nums",
                        positive ? "text-chart-positive" : "text-chart-negative",
                      )}
                    >
                      {positive ? "+" : ""}
                      {item.points.toFixed(1)}
                    </span>
                    <span className="col-span-2 h-1 rounded-full bg-chart-track">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          positive ? "bg-chart-positive" : "bg-chart-negative",
                        )}
                        style={{ width: `${width}%` }}
                      />
                    </span>
                    {item.evidence.length > 0 ? (
                      <span className="col-span-2 text-fg-muted">
                        {item.evidence.slice(0, 3).join(", ")}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
