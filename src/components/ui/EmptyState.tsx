import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface/40 px-6 py-16 text-center",
        className,
      )}
    >
      <h2 className="text-lg font-medium text-fg">{title}</h2>
      {description ? (
        <p className="mt-2 max-w-md text-sm text-fg-secondary">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
