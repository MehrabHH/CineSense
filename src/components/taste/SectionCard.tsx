import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

/** A titled panel. `note` carries methodology caveats so they sit with the figures they qualify. */
export function SectionCard({
  title,
  subtitle,
  note,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-card border border-border bg-surface", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-fg-secondary">{subtitle}</p> : null}
        </div>
        {action}
      </header>

      <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>

      {note ? (
        <footer className="border-t border-border px-5 py-3 text-xs leading-relaxed text-fg-muted sm:px-6">
          {note}
        </footer>
      ) : null}
    </section>
  );
}
