import { cn } from "@/lib/utils/cn";

/**
 * A single figure. Used instead of a chart wherever the story is one number — a one-bar bar chart
 * would carry no more information and a lot more furniture.
 */
export function StatTile({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: string | number;
  detail?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-card border border-border bg-surface px-4 py-4", className)}>
      <p className="text-xs tracking-wide text-fg-muted uppercase">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {detail ? <p className="mt-1 text-xs text-fg-muted">{detail}</p> : null}
    </div>
  );
}
