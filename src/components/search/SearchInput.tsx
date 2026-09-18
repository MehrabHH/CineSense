"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/utils/cn";

const DEBOUNCE_MS = 350;

/**
 * Search box that keeps the query in the URL.
 *
 * The URL is the single source of truth, so a search is shareable, survives a refresh and works
 * with the back button, and the results themselves stay a Server Component. Typing is debounced
 * and pushed with `replace` rather than `push`, so a single search does not leave twenty history
 * entries behind.
 */
export function SearchInput({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  // Track the query the URL already reflects, to avoid navigating to where we already are.
  const committed = useRef(initialQuery);

  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed === committed.current) return;

    const timer = setTimeout(() => {
      committed.current = trimmed;
      startTransition(() => {
        router.replace(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search", {
          scroll: false,
        });
      });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [value, router]);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = value.trim();
        committed.current = trimmed;
        startTransition(() => {
          router.replace(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search", {
            scroll: false,
          });
        });
      }}
      className="relative"
    >
      <label htmlFor="search-titles" className="sr-only">
        Search films and series
      </label>

      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-muted"
      >
        &#9906;
      </span>

      <input
        id="search-titles"
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search for a film or series you have watched"
        autoComplete="off"
        // Autofocus is appropriate here: searching is the only purpose of this page.
        autoFocus
        className={cn(
          "w-full rounded-full border border-border bg-surface py-3 pr-12 pl-11 text-fg",
          "placeholder:text-fg-muted",
          "transition-colors hover:border-border-strong focus:border-accent focus:outline-none",
        )}
      />

      {isPending ? (
        <span
          aria-hidden
          className="absolute top-1/2 right-4 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-border-strong border-t-accent"
        />
      ) : null}

      <span aria-live="polite" className="sr-only">
        {isPending ? "Searching" : ""}
      </span>
    </form>
  );
}
