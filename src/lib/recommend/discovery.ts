import "server-only";

import { prisma } from "@/lib/db/prisma";
import { ensureTitle } from "@/lib/db/titles";
import {
  discoverCandidates,
  getGenreIdsByName,
  getSimilarCandidates,
  type TmdbCandidate,
} from "@/lib/tmdb/client";
import type { TasteProfile } from "@/lib/taste/types";
import type { MediaType } from "@/lib/types/domain";

/**
 * Finding titles worth scoring.
 *
 * Scoring is cheap; retrieval is the hard part. TMDB holds around a million titles and the scorer can
 * only rank what it is given, so this decides which few hundred are worth the fetch.
 *
 * Two stages, because full metadata costs a request per title. A broad, cheap sweep gathers several
 * hundred candidates from list endpoints, a coarse pre-rank throws away the obviously irrelevant, and
 * only the survivors are fetched in detail. Fetching everything would mean hundreds of requests to
 * discard most of the results.
 *
 * Results land in the shared `Title` cache, so the recommendation page keeps reading local rows and
 * never waits on TMDB during a render.
 */

export interface DiscoveryOptions {
  /** How many titles to fetch full metadata for. */
  enrich?: number;
  /** Cap on cheap list requests, to keep a run bounded. */
  maxSweeps?: number;
  onProgress?: (message: string) => void;
}

/** Coarse score from the fields list endpoints return, used only to decide what to fetch. */
function preRank(candidate: TmdbCandidate, profile: TasteProfile): number {
  let score = 0;

  const languages = new Set(
    profile.facets.languages.filter((item) => item.weightedLift > 0).map((item) => item.key),
  );
  if (candidate.originalLanguage && languages.has(candidate.originalLanguage)) score += 3;

  const eras = new Set(
    profile.facets.eras.filter((item) => item.weightedLift > 0).map((item) => item.label),
  );
  if (candidate.year !== null && eras.has(`${Math.floor(candidate.year / 10) * 10}s`)) score += 2;

  const mediaTypes = new Map(profile.facets.mediaTypes.map((item) => [item.key, item.weightedLift]));
  score += (mediaTypes.get(candidate.mediaType.toLowerCase()) ?? 0) * 4;

  // Reception, heavily damped: enough to prefer a known title over an unrated one, not enough to
  // make the pool nothing but blockbusters.
  score += Math.min(2.5, Math.log10((candidate.voteCount ?? 0) + 1));

  return score;
}

/** The genres this user actually rates above their own baseline, not the ones they watch most. */
function preferredGenreIds(profile: TasteProfile, ids: Map<string, number>): number[] {
  return profile.facets.genres
    .filter((item) => item.weightedLift > 0 && item.confidence >= 0.4)
    .slice(0, 4)
    .map((item) => ids.get(item.key))
    .filter((id): id is number => id !== undefined);
}

export async function discoverCandidatePool(
  userId: string,
  profile: TasteProfile,
  options: DiscoveryOptions = {},
): Promise<{ fetched: number; considered: number; sources: Record<string, number> }> {
  const enrich = options.enrich ?? 80;
  const maxSweeps = options.maxSweeps ?? 24;
  const report = options.onProgress ?? (() => {});

  const genreIds = await getGenreIdsByName();
  const collected = new Map<string, { candidate: TmdbCandidate; source: string }>();
  const sources: Record<string, number> = {};

  const add = (candidates: TmdbCandidate[], source: string) => {
    for (const candidate of candidates) {
      const key = `${candidate.mediaType}:${candidate.tmdbId}`;
      if (collected.has(key)) continue;
      collected.set(key, { candidate, source });
      sources[source] = (sources[source] ?? 0) + 1;
    }
  };

  let sweeps = 0;

  // --- 1. Titles TMDB considers similar to ones this user rated highly ---------
  // The most targeted source available: it starts from a specific thing they loved rather than from
  // a genre label, so it surfaces neighbours a genre filter would never reach.
  const seeds = await prisma.userTitle.findMany({
    where: { userId, status: "WATCHED", titleId: { not: null }, rating: { not: null } },
    orderBy: { rating: "desc" },
    take: 10,
    select: { title: { select: { tmdbId: true, mediaType: true, name: true } } },
  });

  for (const seed of seeds) {
    if (!seed.title || sweeps >= maxSweeps) break;
    sweeps += 1;
    add(
      await getSimilarCandidates(seed.title.tmdbId, seed.title.mediaType),
      `similar:${seed.title.name}`,
    );
    report(`similar to ${seed.title.name}`);
  }

  // --- 2. Discovery from the preferred genres ---------------------------------
  const preferred = preferredGenreIds(profile, genreIds);
  const mediaTypes: MediaType[] = ["MOVIE", "TV"];

  for (const mediaType of mediaTypes) {
    for (const genreId of preferred) {
      if (sweeps >= maxSweeps) break;
      sweeps += 1;
      add(
        await discoverCandidates({ mediaType, genreIds: [genreId], minVoteCount: 150 }),
        `discover:genre`,
      );
    }
  }

  // --- 3. Discovery in the languages they rate highest -------------------------
  const languages = profile.facets.languages
    .filter((item) => item.weightedLift > 0 && item.count >= 3)
    .slice(0, 3)
    .map((item) => item.key);

  for (const language of languages) {
    for (const mediaType of mediaTypes) {
      if (sweeps >= maxSweeps) break;
      sweeps += 1;
      add(
        await discoverCandidates({ mediaType, language, minVoteCount: 80 }),
        `discover:${language}`,
      );
    }
  }

  report(`${collected.size} candidates from ${sweeps} list requests`);

  // --- 4. Drop anything already in the library --------------------------------
  const owned = await prisma.userTitle.findMany({
    where: { userId, titleId: { not: null } },
    select: { title: { select: { tmdbId: true, mediaType: true } } },
  });
  const ownedKeys = new Set(
    owned.map((row) => `${row.title?.mediaType}:${row.title?.tmdbId}`),
  );

  const fresh = [...collected.values()].filter(
    (entry) => !ownedKeys.has(`${entry.candidate.mediaType}:${entry.candidate.tmdbId}`),
  );

  // --- 5. Fetch full metadata for the most promising ---------------------------
  const ranked = fresh
    .map((entry) => ({ ...entry, rank: preRank(entry.candidate, profile) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, enrich);

  let fetched = 0;
  for (const entry of ranked) {
    try {
      await ensureTitle(entry.candidate.tmdbId, entry.candidate.mediaType);
      fetched += 1;
      if (fetched % 20 === 0) report(`enriched ${fetched}/${ranked.length}`);
    } catch {
      // One unavailable title should not end a discovery run.
    }
  }

  return { fetched, considered: collected.size, sources };
}
