import type { RatingProfile } from "@/lib/taste/types";

/**
 * Distribution of the user's own ratings.
 *
 * Worth a chart rather than a statistic because the *shape* is the point: where the ratings stop is
 * what shows that a low score for this user is nowhere near the bottom of the nominal scale. The
 * median is marked directly, since it is the value the rest of the profile is measured against.
 *
 * The container grows with its content instead of fixing a height, so the axis band is never
 * clipped into a nested scrollbar.
 */
export function RatingHistogram({ ratings }: { ratings: RatingProfile }) {
  const { histogram, distribution } = ratings;

  if (distribution.count === 0) {
    return <p className="text-sm text-fg-muted">No ratings yet.</p>;
  }

  const max = Math.max(...histogram.map((bucket) => bucket.count), 1);
  const medianBucket = Math.floor(distribution.median);

  return (
    <div>
      <div className="flex items-end gap-1.5 sm:gap-2" style={{ height: "9rem" }}>
        {histogram.map((bucket) => {
          const height = (bucket.count / max) * 100;
          const isMedian = bucket.from === medianBucket;

          return (
            <div key={bucket.from} className="flex h-full flex-1 flex-col justify-end">
              {bucket.count > 0 ? (
                <span className="mb-1 text-center text-[0.65rem] tabular-nums text-fg-muted">
                  {bucket.count}
                </span>
              ) : null}
              <div
                title={`${bucket.count} titles rated ${bucket.from}-${bucket.to}`}
                className="w-full rounded-t-[4px] bg-chart-positive"
                style={{
                  height: `${Math.max(bucket.count > 0 ? 3 : 0, height)}%`,
                  // The median bucket is the reference point; the rest recede.
                  opacity: isMedian ? 1 : 0.55,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Axis band, inside the same growing container. */}
      <div className="mt-2 flex gap-1.5 border-t border-border pt-2 sm:gap-2">
        {histogram.map((bucket) => (
          <span key={bucket.from} className="flex-1 text-center text-[0.65rem] tabular-nums text-fg-muted">
            {bucket.from}
          </span>
        ))}
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        {[
          ["Lowest", distribution.min.toFixed(1)],
          ["Median", distribution.median.toFixed(1)],
          ["Mean", distribution.mean.toFixed(2)],
          ["Highest", distribution.max.toFixed(1)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs tracking-wide text-fg-muted uppercase">{label}</dt>
            <dd className="mt-0.5 tabular-nums text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
