"use client";

import { useState, useTransition } from "react";

import { removeFromLibrary, setStatus, type ActionResult } from "@/app/actions/library";
import type { MediaType } from "@/lib/types/domain";
import { cn } from "@/lib/utils/cn";

import { RatingInput } from "./RatingInput";

type Status = "WATCHED" | "WATCHING" | "PAUSED" | "DROPPED" | "WATCHLIST" | "DISMISSED" | null;

const STATUS_LABEL: Record<NonNullable<Status>, string> = {
  WATCHED: "Watched",
  WATCHING: "Watching",
  PAUSED: "Paused",
  DROPPED: "Dropped",
  WATCHLIST: "On watchlist",
  DISMISSED: "Not interested",
};

function Button({
  children,
  onClick,
  active = false,
  disabled = false,
  tone = "default",
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  tone?: "default" | "primary" | "quiet";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60",
        active
          ? "bg-accent text-canvas hover:bg-accent-strong"
          : tone === "primary"
            ? "bg-surface-raised text-fg hover:bg-surface-hover"
            : tone === "quiet"
              ? "text-fg-muted hover:text-fg"
              : "border border-border text-fg-secondary hover:border-border-strong hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Watched / watchlist / remove, plus rating once a title is in the library.
 *
 * Status is held in local state and updated before the server responds, so the buttons react
 * immediately. A failed action rolls the state back and shows why, rather than leaving the UI
 * asserting something the database does not agree with.
 */
export function LibraryActions({
  tmdbId,
  mediaType,
  status: initialStatus,
  rating,
  className,
}: {
  tmdbId: number;
  mediaType: MediaType;
  status: Status;
  rating: number | null;
  className?: string;
}) {
  const [status, setLocalStatus] = useState<Status>(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const run = (next: Status, action: () => Promise<ActionResult>) => {
    const previous = status;
    setError(null);
    setLocalStatus(next);

    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setLocalStatus(previous);
        setError(result.message);
      }
    });
  };

  const move = (next: NonNullable<Status>) => {
    if (status === next) {
      run(null, () => removeFromLibrary({ tmdbId, mediaType }));
      return;
    }
    run(next, () => setStatus({ tmdbId, mediaType, status: next }));
  };

  const isInLibrary = status !== null;
  const isWatched = status === "WATCHED" || status === "WATCHING" || status === "DROPPED";

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button active={status === "WATCHED"} disabled={isPending} onClick={() => move("WATCHED")}>
          {status === "WATCHED" ? "Watched" : "Mark watched"}
        </Button>

        <Button
          active={status === "WATCHLIST"}
          disabled={isPending}
          onClick={() => move("WATCHLIST")}
        >
          {status === "WATCHLIST" ? "On watchlist" : "Add to watchlist"}
        </Button>

        {isInLibrary ? (
          <Button
            tone="quiet"
            disabled={isPending}
            onClick={() => run(null, () => removeFromLibrary({ tmdbId, mediaType }))}
          >
            Remove
          </Button>
        ) : null}
      </div>

      {isWatched ? (
        <div>
          <p className="mb-2 text-sm text-fg-secondary">Your rating</p>
          <RatingInput tmdbId={tmdbId} mediaType={mediaType} value={rating} />
        </div>
      ) : null}

      {status && status !== "WATCHED" && status !== "WATCHLIST" ? (
        <p className="text-sm text-fg-muted">Currently marked as {STATUS_LABEL[status]}.</p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      ) : null}
    </div>
  );
}
