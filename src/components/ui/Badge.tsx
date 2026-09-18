import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

type BadgeTone = "neutral" | "accent" | "cool" | "solid";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-border bg-surface/80 text-fg-secondary",
  accent: "border-accent/30 bg-accent/10 text-accent",
  cool: "border-cool/30 bg-cool/10 text-cool",
  solid: "border-transparent bg-canvas/80 text-fg backdrop-blur-sm",
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
