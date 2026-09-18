import type { TitleSummary } from "@/lib/types/domain";

import { TitleCard, TitleCardSkeleton } from "./TitleCard";

/**
 * Responsive poster grid: two columns on a phone up to six on a wide desktop, so posters stay
 * large enough to recognise at every width instead of shrinking to thumbnails.
 */
const GRID = "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

export function TitleGrid({ titles }: { titles: TitleSummary[] }) {
  return (
    <div className={GRID}>
      {titles.map((title, index) => (
        <TitleCard
          key={`${title.mediaType}-${title.tmdbId}`}
          title={title}
          // Only the first row is above the fold; eager-loading the rest would fight the grid.
          priority={index < 6}
        />
      ))}
    </div>
  );
}

export function TitleGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className={GRID}>
      {Array.from({ length: count }, (_, index) => (
        <TitleCardSkeleton key={index} />
      ))}
    </div>
  );
}
