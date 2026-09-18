import { Skeleton } from "@/components/ui/Skeleton";

export default function TitleLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-10 pb-12 sm:px-6 sm:pt-16">
      <div className="flex flex-col gap-8 sm:flex-row sm:gap-10">
        <Skeleton className="aspect-poster w-40 shrink-0 rounded-card sm:w-56" />
        <div className="flex-1 space-y-4">
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="h-4 w-1/3" />
          <div className="space-y-2 pt-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    </div>
  );
}
