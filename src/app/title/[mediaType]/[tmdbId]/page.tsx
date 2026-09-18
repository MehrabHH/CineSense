import Image from "next/image";
import { notFound } from "next/navigation";

import { LibraryActions } from "@/components/library/LibraryActions";
import { PosterImage } from "@/components/title/PosterImage";
import { Badge } from "@/components/ui/Badge";
import { Rating } from "@/components/ui/Rating";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { getEntryForTitle } from "@/lib/db/library";
import { getTitleDetail, TmdbError } from "@/lib/tmdb/client";
import { backdropUrl, profileUrl } from "@/lib/tmdb/images";
import type { CreditPerson, TitleDetail } from "@/lib/types/domain";
import { parseMediaTypeSegment } from "@/lib/utils/routes";

interface RouteParams {
  mediaType: string;
  tmdbId: string;
}

/** Validate the URL before it reaches TMDB, so a malformed link 404s instead of erroring. */
function parseParams(params: RouteParams) {
  const mediaType = parseMediaTypeSegment(params.mediaType);
  const tmdbId = Number.parseInt(params.tmdbId, 10);

  if (!mediaType || !Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  return { mediaType, tmdbId };
}

async function loadTitle(params: RouteParams): Promise<TitleDetail | null> {
  const parsed = parseParams(params);
  if (!parsed) return null;

  try {
    return await getTitleDetail(parsed.tmdbId, parsed.mediaType);
  } catch (error) {
    // A 404 from TMDB is a genuine "no such title"; anything else is worth surfacing.
    if (error instanceof TmdbError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: PageProps<"/title/[mediaType]/[tmdbId]">) {
  const title = await loadTitle(await params).catch(() => null);

  if (!title) return { title: "Title not found" };

  return {
    title: title.year ? `${title.name} (${title.year})` : title.name,
    description: title.overview ?? undefined,
  };
}

function formatRuntime(minutes: number | null, mediaType: TitleDetail["mediaType"]) {
  if (!minutes) return null;
  if (mediaType === "TV") return `${minutes} min episodes`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

function PersonList({ people, heading }: { people: CreditPerson[]; heading: string }) {
  if (people.length === 0) return null;

  return (
    <section>
      <h2 className="text-sm font-medium text-fg-secondary">{heading}</h2>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-4">
        {people.map((person) => {
          const avatar = profileUrl(person.profilePath, "w185");

          return (
            <li key={`${person.id}-${person.role ?? ""}`} className="flex items-center gap-3">
              <div className="relative size-10 shrink-0 overflow-hidden rounded-full bg-surface-raised">
                {avatar ? (
                  <Image src={avatar} alt="" fill sizes="40px" className="object-cover" />
                ) : null}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm text-fg">{person.name}</p>
                {person.role ? (
                  <p className="truncate text-xs text-fg-muted">{person.role}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function TitlePage({ params }: PageProps<"/title/[mediaType]/[tmdbId]">) {
  const title = await loadTitle(await params);
  if (!title) notFound();

  // Null until this visitor has stored something; browsing never creates a user.
  const userId = await getCurrentUserId();
  const entry = userId ? await getEntryForTitle(userId, title.tmdbId, title.mediaType) : null;

  const backdrop = backdropUrl(title.backdropPath, "w1280");
  const runtime = formatRuntime(title.runtime, title.mediaType);

  const facts = [
    title.year ? String(title.year) : null,
    runtime,
    title.mediaType === "TV" && title.seasonCount
      ? `${title.seasonCount} ${title.seasonCount === 1 ? "season" : "seasons"}`
      : null,
    title.mediaType === "TV" && title.episodeCount ? `${title.episodeCount} episodes` : null,
    title.language ? title.language.toUpperCase() : null,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <article>
      <div className="relative">
        {backdrop ? (
          <div className="absolute inset-0 -z-10 h-[60vh] max-h-[520px] overflow-hidden">
            <Image
              src={backdrop}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-top opacity-40"
            />
            {/* Fade the artwork into the page rather than ending it on a hard edge. */}
            <div className="absolute inset-0 bg-gradient-to-b from-canvas/40 via-canvas/80 to-canvas" />
          </div>
        ) : null}

        <div className="mx-auto w-full max-w-7xl px-4 pt-10 pb-12 sm:px-6 sm:pt-16">
          <div className="flex flex-col gap-8 sm:flex-row sm:gap-10">
            <div className="w-40 shrink-0 sm:w-56">
              <PosterImage
                path={title.posterPath}
                name={title.name}
                size="w500"
                sizes="(min-width: 640px) 224px, 160px"
                priority
                className="shadow-[0_24px_60px_-24px_rgb(0_0_0/0.9)]"
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{title.mediaType === "TV" ? "Series" : "Film"}</Badge>
                {title.genres.map((genre) => (
                  <Badge key={genre}>{genre}</Badge>
                ))}
              </div>

              <h1 className="mt-4 text-3xl font-semibold sm:text-5xl">{title.name}</h1>

              {title.originalName && title.originalName !== title.name ? (
                <p className="mt-2 text-fg-muted">{title.originalName}</p>
              ) : null}

              {title.tagline ? (
                <p className="mt-3 text-lg text-fg-secondary italic">{title.tagline}</p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-secondary">
                {title.voteAverage ? (
                  <span className="flex items-center gap-1.5">
                    <Rating value={title.voteAverage} className="text-base" />
                    {title.voteCount ? (
                      <span className="text-fg-muted">
                        ({title.voteCount.toLocaleString()} votes)
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {facts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
              </div>

              {title.overview ? (
                <p className="mt-6 max-w-2xl leading-relaxed text-fg-secondary">
                  {title.overview}
                </p>
              ) : null}

              <LibraryActions
                className="mt-7"
                tmdbId={title.tmdbId}
                mediaType={title.mediaType}
                status={entry?.status ?? null}
                rating={entry?.rating ?? null}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl space-y-12 px-4 pb-20 sm:px-6">
        <PersonList
          people={title.credits.directors}
          heading={title.mediaType === "TV" ? "Created by" : "Directed by"}
        />
        <PersonList people={title.credits.writers.slice(0, 6)} heading="Written by" />
        <PersonList people={title.credits.cast} heading="Cast" />

        {title.keywords.length > 0 ? (
          <section>
            <h2 className="text-sm font-medium text-fg-secondary">Themes and keywords</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {title.keywords.slice(0, 18).map((keyword) => (
                <Badge key={keyword} tone="cool">
                  {keyword}
                </Badge>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </article>
  );
}
