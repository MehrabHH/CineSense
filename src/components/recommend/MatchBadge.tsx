import { cn } from "@/lib/utils/cn";

/**
 * The match percentage.
 *
 * A number, not a bar: it sits over poster artwork where a bar would compete with the image, and the
 * figure itself is what a reader compares between cards.
 */
export function MatchBadge({ match, className }: { match: number; className?: string }) {
  const strong = match >= 70;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums backdrop-blur-sm",
        strong
          ? "border-accent/40 bg-canvas/85 text-accent"
          : "border-border bg-canvas/85 text-fg-secondary",
        className,
      )}
      title={`${match}% match with your taste profile`}
    >
      {match}% match
    </span>
  );
}
