# CineSense

A film and television recommender that works from your own viewing history, explains what it
thinks your taste is, and justifies every recommendation it makes.

The point of difference is the explanation. Rather than serving "more of the same genre", the app
builds a weighted profile across genres, keywords, people, era, language, runtime and rating
behaviour, then traces each recommendation back to the specific titles that produced it.

## Status

Built in phases. Currently at the end of **Phase 0 — foundation**.

| Phase | Scope | State |
| ----- | ----- | ----- |
| 0 | Project setup, env validation, schema, TMDB client and cache, design tokens | Done |
| 1 | Title search and detail views | Next |
| 2 | Watched list, watchlist, ratings | Planned |
| 3 | Taste profile engine and the Your Taste page | Planned |
| 4 | Candidate retrieval, scoring, explanations | Planned |
| 5 | Dashboard, responsive pass, motion and polish | Planned |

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

The home page reports which pieces of configuration are still missing, so start there.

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

```bash
npm run db:migrate      # create and apply a migration
npm run db:studio       # browse the data
```

## Architecture

```
src/
  app/            routes, layouts and pages
  components/     presentational and interactive UI
  lib/
    tmdb/         TMDB client, mappers, image URLs, dev fixtures
    db/           Prisma client and queries
    recommend/    profile building, candidate retrieval, scoring, explanations
    types/        shared domain types
    utils/
  env.ts          validated environment contract
```

Some decisions worth explaining:

**Metadata is cached in Postgres, not fetched per request.** The `Title` table mirrors TMDB. The
recommender scores several hundred candidates per run, and doing that against the API directly
would mean hundreds of requests per page load and immediate rate limiting.

**One table for every user–title relationship.** `UserTitle` holds a status (`WATCHED`,
`WATCHLIST`, `DISMISSED`) rather than splitting across separate tables. Titles move between these
states constantly, and duplicated rows across tables drift out of sync.

**Recommendation logic is pure.** `lib/recommend/` contains functions over typed inputs with no
database or network access, which keeps it testable and means a different scoring strategy —
embeddings, collaborative filtering — can be added as another scorer rather than a rewrite.

**The profile is computed, never guessed.** Explanations are assembled from the facets and watched
titles that actually contributed to a score, so the app cannot claim a connection that the maths
did not produce.

**`server-only` guards the secrets.** `src/env.ts` and the TMDB client both import it, making it a
build error to reach an API key from a Client Component.

## Scripts

| Script | Does |
| ------ | ---- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply a Prisma migration |
| `npm run db:studio` | Prisma Studio |
