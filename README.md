# CineSense

A film and television recommender that works from your own viewing history, explains what it
thinks your taste is, and justifies every recommendation it makes.

The point of difference is the explanation. Rather than serving "more of the same genre", the app
builds a weighted profile across genres, keywords, people, era, language, runtime and rating
behaviour, then traces each recommendation back to the specific titles that produced it.

## Status

Built in phases. Currently at the end of **Phase 6 — TMDB matching and live candidate retrieval**.

| Phase | Scope | State |
| ----- | ----- | ----- |
| 0 | Project setup, env validation, schema, TMDB client and cache, design tokens | Done |
| 1 | Title search and detail views | Done |
| 2 | Watched list, watchlist, ratings | Done |
| 3 | Taste profile engine and the Your Taste page | Done |
| 4 | Recommendation engine: scoring, explanations, diversity | Done |
| 5 | Dashboard, responsive pass, motion and polish | Done |
| 6 | TMDB matching, enrichment and live candidate retrieval | Done |
| 7 | Import review UI for ambiguous matches | Next |

## Stack

- **Next.js 16** (App Router) with React 19 and TypeScript in strict mode
- **Tailwind CSS v4**, dark-first design tokens declared in `@theme`
- **PostgreSQL** via **Prisma 7** and the `pg` driver adapter
- **TMDB** for metadata, accessed only from the server

## Getting started

Requires Node 20 or newer.

```bash
npm install
cp .env.example .env    # then fill in the values below
npm run dev
```

The home page is the dashboard; it shows a setup notice while anything is still unconfigured.

Coming back to this after a break? See [docs/RESUMING.md](docs/RESUMING.md) — the code and
database persist, but the local Postgres and the dev server need starting.

### Environment

| Variable | Purpose |
| -------- | ------- |
| `DATABASE_URL` | Postgres connection string. A free [Neon](https://neon.tech) project works; use the **pooled** string. |
| `TMDB_ACCESS_TOKEN` | TMDB v4 *API Read Access Token* from [your API settings](https://www.themoviedb.org/settings/api). Not the short v3 key. |
| `USE_TMDB_FIXTURES` | `"true"` serves 20 bundled development titles instead of calling TMDB, so the app runs before you have a token. |

Every variable is parsed through a Zod schema in `src/env.ts` at boot, so a missing or malformed
value fails immediately with a readable message rather than surfacing as a confusing runtime error.
`.env` is gitignored; only `.env.example` is committed.

### Database

For local development, Prisma can run Postgres for you — no Docker, no cloud account:

```bash
npx prisma dev          # leave running; prints DATABASE_URL and SHADOW_DATABASE_URL
npm run db:migrate      # create and apply a migration
npm run db:studio       # browse the data
```

Point `DATABASE_URL` at a Neon pooled connection string to move the same schema to the cloud; no
code changes are needed.

## Architecture

```
src/
  app/            routes, layouts and pages
  components/     presentational and interactive UI
  lib/
    tmdb/         TMDB client, mappers, image URLs, dev fixtures
    import/       export parsing, field mapping, normalisation, duplicate detection
    taste/        rating normalisation, facets, dimension affinity, profile, summary
    recommend/    candidate sources, signals, scoring, diversity, explanations
    db/           Prisma client, title cache, library queries
    auth/         current-user seam
    recommend/    profile building, candidate retrieval, scoring, explanations
    types/        shared domain types
    utils/
  env.ts          validated environment contract
```

Some decisions worth explaining:

**Metadata is cached in Postgres, not fetched per request.** The `Title` table mirrors TMDB. The
recommender scores several hundred candidates per run, and doing that against the API directly
would mean hundreds of requests per page load and immediate rate limiting.

**One table for every user–title relationship.** `UserTitle` holds a lifecycle status
(`WATCHED`, `WATCHING`, `PAUSED`, `DROPPED`, `WATCHLIST`, `DISMISSED`) rather than splitting
across separate tables. Titles move between these states constantly, and duplicated rows across
tables drift out of sync. Flags that are not lifecycle states — favourite, rewatch, priority — are
separate columns, so "rated", "reviewed" and "favourite" can coexist with any status.

**Recommendation logic is pure.** `lib/recommend/` contains functions over typed inputs with no
database or network access, which keeps it testable and means a different scoring strategy —
embeddings, collaborative filtering — can be added as another scorer rather than a rewrite.

**The profile is computed, never guessed.** Explanations are assembled from the facets and watched
titles that actually contributed to a score, so the app cannot claim a connection that the maths
did not produce.

**Imports never write straight into history.** Rows land in `ImportedEntry` with their original
text preserved, are matched against TMDB, and only become `UserTitle` records once the match is
unambiguous or confirmed. A recommendation is also kept apart from a watch: `Recommendation` records
what the app suggested, so suggestion history can never be read back as viewing history.

**A taste profile does not wait on TMDB matching.** `UserTitle.titleId` is nullable, and an
unmatched entry carries what the source said about it in `sourceMetadata`. Requiring a match first
would silently drop everything TMDB cannot resolve — anime logged without a media type, region-
specific titles — and those are often the entries that characterise a taste most sharply.

**Preference is measured as lift over the user's own baseline, then shrunk by sample size.** "What
you watch most" and "what you like most" are different questions, and a director seen twice must not
outrank one seen thirty times. `lib/taste/facets.ts` computes both and ranks on the shrunk figure.

**Ratings are normalised against the user, not a fixed midpoint.** Someone whose ratings run 5.0-10.0
is not calling a 5 average — it is their floor. `lib/taste/rating.ts` derives neutrality from their
own distribution, with the strategy pluggable.

**The ten per-aspect dimensions are the core of the profile.** `lib/taste/dimensionAffinity.ts`
measures *leverage* — how far a dimension sits above a title's own average, correlated against
enjoyment — because raw correlation cannot discriminate when the dimensions are components of the
overall rating.

**One seam for identity.** `lib/auth/currentUser.ts` is the only place that answers "who is asking".
Version one uses an anonymous cookie; adding real authentication means changing that file, not every
query. Reads never create a user, because a Server Component cannot set a cookie during render.

**Matching never guesses.** A title alone is never conclusive, because a diary is full of remakes and
namesakes. A match needs a second fact to agree — year, media type or original language — and where
two candidates remain genuinely indistinguishable the row is kept for review with its candidates
preserved rather than resolved by coin flip. `lib/match/score.ts` is pure, so a scoring change can be
replayed over past decisions with `npm run match -- --recheck`.

**Retrieval is a batch job, not a page render.** `npm run discover` widens the local `Title` cache
from the profile — titles similar to top-rated watches, plus discovery in preferred genres and
languages — in two stages, so full metadata is only fetched for candidates that survive a cheap
pre-rank. Pages keep reading local rows and never wait on TMDB.

**Recommendation signals are weighted, not equal, and read preference rather than frequency.**
Thirteen signals each return a verdict and its evidence; every facet signal reads `weightedLift`, so
543 dramas move nothing unless they are also rated above the user's own baseline. Weights live in one
configurable record.

**The ten dimensions reach recommendations through the reference set, not by invention.** An unwatched
candidate has no per-aspect scores, so none are fabricated for it. Instead the dimensions weight
*which* watched titles form the similarity centroid, so the titles embodying what the user rewards
have more say in what "similar" means.

**Explanations quote only contributing signals.** A clause exists only if its signal scored above a
threshold and carries evidence. There is no generic fallback, because one unearned explanation
discredits every other.

**The taste profile is computed once per change, not once per view.** `lib/taste/cache.ts` keys the
stored `TasteProfile` row on a signature of the inputs it actually reads, so an unchanged library is
never recomputed, and `React.cache` deduplicates within a single render. This took `/taste` from
1.04s to 0.46s and `/recommendations` from 0.81s to 0.22s.

**`server-only` guards the secrets.** `src/env.ts` and the TMDB client both import it, making it a
build error to reach an API key from a Client Component.

## Importing existing history

CineSense can adopt a Notion-style export (a Cinema Diary, or the `Cinema Logs …csv` this project
was built against) rather than starting from an empty list.

Column names are resolved through an alias table in `src/lib/import/fieldMap.ts`, so a renamed or
reordered export still maps correctly without restructuring the file. Per-aspect rating columns —
acting, dialogue, pacing, ending, rewatchability and so on — are recognised as score dimensions and
kept, because they say far more about taste than one overall number does.

To see what an export would produce without touching anything:

```bash
npm run import:preview -- "path/to/export.csv"
```

It reports the column mapping, how each row would be classified, how much rating signal exists,
which rows are ambiguous, and which look like duplicates. It writes nothing.

Notion's CSV export contains only database properties, not page bodies — so written reviews live in
the "Markdown & CSV" zip export rather than the CSV. The `ImportSource.NOTION_ZIP` case exists for
that.

## Scripts

| Script | Does |
| ------ | ---- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply a Prisma migration |
| `npm run db:studio` | Prisma Studio |
| `npm run import:preview -- <file.csv>` | Dry-run an export and print what would be imported. Reads only. |
| `npm run verify:library` | Exercise the library data layer against the real database. |
| `npm run verify:taste` | Check the taste engine, including that opposite histories give opposite results. |
| `npm run verify:recommend` | Check the recommendation engine against synthetic and real histories. |
| `npm run seed:candidates` | Populate the shared title cache so there is something to recommend. |
| `npm run import:run -- <file.csv>` | Import an export into the database. Entries stay unmatched until TMDB matching runs. |
| `npm run match` | Match imported entries against TMDB. Resumable; add `--sample`, `--dry-run`, `--recheck`. |
| `npm run discover` | Expand the candidate pool from the taste profile. |
