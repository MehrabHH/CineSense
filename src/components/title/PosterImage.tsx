import Image from "next/image";

import { posterUrl, type PosterSize } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils/cn";

/** Two letters derived from the title, used when no poster art exists. */
function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * A poster in a fixed 2:3 frame.
 *
 * Falls back to a lettered gradient rather than a broken-image icon or a grey box, because a
 * missing poster is common — unreleased titles, obscure titles, and every development fixture —
 * and the grid should still look deliberate when art is absent.
 */
export function PosterImage({
  path,
  name,
  size = "w342",
  sizes = "(min-width: 1280px) 16vw, (min-width: 768px) 25vw, 45vw",
  priority = false,
  className,
}: {
  path: string | null | undefined;
  name: string;
  size?: PosterSize;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const url = posterUrl(path, size);

  return (
    <div
      className={cn(
        "relative aspect-poster w-full overflow-hidden rounded-card bg-surface-raised",
        className,
      )}
    >
      {url ? (
        <Image
          src={url}
          alt={`Poster for ${name}`}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover"
        />
      ) : (
        <div
          aria-hidden
          className="flex size-full items-center justify-center bg-gradient-to-br from-surface-raised via-surface to-canvas"
        >
          <span className="text-2xl font-semibold tracking-tight text-fg-muted/70">
            {initials(name)}
          </span>
        </div>
      )}
    </div>
  );
}
