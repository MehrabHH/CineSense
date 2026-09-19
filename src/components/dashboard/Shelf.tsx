import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

/**
 * A horizontal shelf of titles.
 *
 * Scrolls sideways at every width rather than reflowing into a grid. A dashboard is a set of
 * *glances* — one row per question — and a wrapping grid turns each row into a block that pushes the
 * next question off the screen, which is exactly what a dashboard should not do. Scroll snapping
 * keeps the sideways movement from feeling loose.
 *
 * Items size themselves; the shelf only handles layout, overflow and the heading.
 */
export function Shelf({
  title,
  subtitle,
  href,
  linkLabel = "See all",
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rise-in min-w-0", className)}>
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-fg-secondary">{subtitle}</p> : null}
        </div>

        {href ? (
          <Link
            href={href}
            className="shrink-0 text-sm text-fg-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            {linkLabel}
          </Link>
        ) : null}
      </header>

      {/*
        Negative margin plus matching padding lets the row bleed to the screen edge while keeping the
        first and last cards clear of it, so a scrolled shelf does not look clipped.
      */}
      <div className="scrollbar-none -mx-0 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:gap-5 sm:px-6">
        {children}
      </div>
    </section>
  );
}

/** One slot on a shelf. Fixed width so cards stay a consistent size as the row scrolls. */
export function ShelfItem({ children }: { children: ReactNode }) {
  return (
    <div className="w-[9.5rem] shrink-0 snap-start sm:w-44 lg:w-48">{children}</div>
  );
}

export function ShelfEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="mx-4 flex-1 rounded-card border border-dashed border-border bg-surface/40 px-5 py-8 text-sm text-fg-muted sm:mx-6">
      {children}
    </div>
  );
}
