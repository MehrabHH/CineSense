/**
 * TMDB image URL helpers.
 *
 * Kept free of `server-only` and of any env access so Client Components can import it; TMDB
 * serves images from a public CDN that needs no API key.
 */

const IMAGE_BASE_URL = "https://image.tmdb.org/t/p";

export const POSTER_SIZES = ["w154", "w185", "w342", "w500", "original"] as const;
export const BACKDROP_SIZES = ["w300", "w780", "w1280", "original"] as const;
export const PROFILE_SIZES = ["w45", "w185", "h632", "original"] as const;

export type PosterSize = (typeof POSTER_SIZES)[number];
export type BackdropSize = (typeof BACKDROP_SIZES)[number];
export type ProfileSize = (typeof PROFILE_SIZES)[number];

function buildUrl(path: string | null | undefined, size: string): string | null {
  if (!path) return null;
  return `${IMAGE_BASE_URL}/${size}${path}`;
}

export function posterUrl(path: string | null | undefined, size: PosterSize = "w342") {
  return buildUrl(path, size);
}

export function backdropUrl(path: string | null | undefined, size: BackdropSize = "w1280") {
  return buildUrl(path, size);
}

export function profileUrl(path: string | null | undefined, size: ProfileSize = "w185") {
  return buildUrl(path, size);
}

export const TMDB_IMAGE_HOSTNAME = "image.tmdb.org";
