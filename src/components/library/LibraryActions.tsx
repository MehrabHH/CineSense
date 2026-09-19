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
  compact = false,
  tone = "default",
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  tone?: "default" | "primary" | "quiet";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "rounded-full font-medium transition-colors disabled:opacity-60",
        compact ? "px-2.5 py-1 text-xs" : "px-4 py-2 text-sm",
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
  compact = false,
  className,
}: {
  tmdbId: number;
  mediaType: MediaType;
  status: Status;
  rating: number | null;
  /**
   * Tighter layout for a card in a grid. Drops the rating control and the status line, which need
   * more horizontal room than a two-column phone layout has, and shortens the labels. The full
   * controls stay one tap away on the title page.
   */
  compact?: boolean;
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
    <div className={cn(compact ? "space-y-2" : "space-y-4", className)}>
      <div className={cn("flex flex-wrap items-center", compact ? "gap-1.5" : "gap-2")}>
        <Button
          active={status === "WATCHED"}
          disabled={isPending}
          compact={compact}
          onClick={() => move("WATCHED")}
        >
          {status === "WATCHED" ? "Watched" : compact ? "Watched" : "Mark watched"}
        </Button>

        <Button
          active={status === "WATCHLIST"}
          disabled={isPending}
          compact={compact}
          onClick={() => move("WATCHLIST")}
        >
          {status === "WATCHLIST" ? "Saved" : compact ? "Save" : "Add to watchlist"}
        </Button>

        {isInLibrary && !compact ? (
          <Button
            tone="quiet"
            disabled={isPending}
            onClick={() => run(null, () => removeFromLibrary({ tmdbId, mediaType }))}
          >
            Remove
          </Button>
        ) : null}
      </div>

      {isWatched && !compact ? (
        <div>
          <p className="mb-2 text-sm text-fg-secondary">Your rating</p>
          <RatingInput tmdbId={tmdbId} mediaType={mediaType} value={rating} />
        </div>
      ) : null}

      {!compact && status && status !== "WATCHED" && status !== "WATCHLIST" ? (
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
