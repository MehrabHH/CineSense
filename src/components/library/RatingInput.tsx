"use client";

import { useOptimistic, useTransition } from "react";

import { setRating } from "@/app/actions/library";
import type { MediaType } from "@/lib/types/domain";
import { cn } from "@/lib/utils/cn";

/**
 * A 1-10 rating control.
 *
 * Ten steps rather than five stars because the imported history is already on a 1-10 scale with
 * decimals; halving the resolution would make new ratings incompatible with old ones. Imported
 * decimal values display as-is and round only for the purpose of highlighting segments.
 */
export function RatingInput({
  tmdbId,
  mediaType,
  value,
  className,
}: {
  tmdbId: number;
  mediaType: MediaType;
  value: number | null;
  className?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(value);

  const submit = (next: number | null) => {
    startTransition(async () => {
      setOptimistic(next);
      await setRating({ tmdbId, mediaType, rating: next });
    });
  };

  const active = optimistic ?? 0;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div
        role="group"
        aria-label="Your rating out of 10"
        className={cn("flex gap-1", isPending && "opacity-70")}
      >
        {Array.from({ length: 10 }, (_, index) => {
          const score = index + 1;
          const filled = Math.round(active) >= score;

          return (
            <button
              key={score}
              type="button"
              aria-label={`Rate ${score} out of 10`}
              aria-pressed={filled}
              onClick={() => submit(score === Math.round(active) ? null : score)}
              className={cn(
                "h-7 w-5 rounded-[3px] border transition-colors",
                filled
                  ? "border-accent bg-accent"
                  : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover",
              )}
            />
          );
        })}
      </div>

      <span className="min-w-14 text-sm tabular-nums text-fg-secondary">
        {optimistic === null ? "Unrated" : `${optimistic.toFixed(1)} / 10`}
      </span>

      {optimistic !== null ? (
        <button
          type="button"
          onClick={() => submit(null)}
          className="text-xs text-fg-muted underline underline-offset-2 hover:text-fg"
        >
          Clear
        </button>
      ) : null}
    </div>
  );
}
