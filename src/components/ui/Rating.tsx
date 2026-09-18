import { cn } from "@/lib/utils/cn";

/**
 * A compact score chip. Colour is graded rather than uniform so a wall of posters can be scanned
 * for quality at a glance without reading every number.
 */
export function Rating({
  value,
  className,
}: {
  value: number | null | undefined;
  className?: string;
}) {
  if (value === null || value === undefined || value <= 0) return null;

  const tone =
    value >= 8 ? "text-positive" : value >= 6.5 ? "text-accent" : "text-fg-secondary";

  return (
    <span className={cn("inline-flex items-baseline gap-0.5 font-medium tabular-nums", tone, className)}>
      <span aria-hidden className="text-[0.85em]">
        &#9733;
      </span>
      {value.toFixed(1)}
    </span>
  );
}
