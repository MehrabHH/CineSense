import { cn } from "@/lib/utils/cn";

/** A shimmering placeholder block. `skeleton` is the utility defined in globals.css. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />;
}
