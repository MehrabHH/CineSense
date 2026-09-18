import type { MediaType } from "@/lib/types/domain";

/** URL segment for a media type. Lowercase in links, uppercase in the domain and database. */
export function mediaTypeSegment(mediaType: MediaType): "movie" | "tv" {
  return mediaType === "TV" ? "tv" : "movie";
}

export function parseMediaTypeSegment(segment: string): MediaType | null {
  if (segment === "movie") return "MOVIE";
  if (segment === "tv") return "TV";
  return null;
}

export function titleHref(mediaType: MediaType, tmdbId: number): string {
  return `/title/${mediaTypeSegment(mediaType)}/${tmdbId}`;
}

export function searchHref(query: string): string {
  return query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : "/search";
}
