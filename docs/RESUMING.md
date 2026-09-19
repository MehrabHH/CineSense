# Picking this up again

Everything below survives a shutdown: the code, the git history, the imported library, and the
database. Two *processes* do not, and they are the only things that need starting.

## 1. Start the database

```bash
cd C:\Users\USER\Desktop\cinesense
npx prisma dev
```

Leave it running in its own terminal. It serves Postgres on port **51214** and stores its data in
`C:\Users\USER\AppData\Local\prisma-dev-nodejs`, so nothing is lost between sessions.

If the port ever changes, it prints a new `DATABASE_URL` — paste that into `.env` (and the matching
`SHADOW_DATABASE_URL`) and restart the dev server.

## 2. Start the app

In a second terminal:

```bash
cd C:\Users\USER\Desktop\cinesense
npm run dev
```

Then open <http://localhost:3000>.

> **Start the database first.** Next reads `.env` once at boot and caches the Prisma client, so a dev
> server started before the database — or before a migration — keeps using stale connection details
> until it is restarted.

## 3. See your own data

The identity cookie is `httpOnly`, so it cannot be set from the browser console. This
development-only route sets it for you:

```
http://localhost:3000/api/dev/adopt?user=<YOUR_USER_ID>&to=/taste
```

The cookie lasts a year, so once visited you will not need it again on that browser.

To find your user id:

```bash
npm run verify:taste
```

It prints `user <id> — N rows` partway down.

## 4. Confirm everything is healthy

```bash
npm run typecheck
npm run lint
npm run verify:library      # 20 checks, data layer
npm run verify:taste        # 22 checks, taste engine
npm run verify:recommend    # 41 checks, recommendation engine
```

All three verify scripts talk to the real database, so they double as a connection test.

## If the library looks empty

The import is repeatable and reads the source file without modifying it:

```bash
npm run import:run -- "C:\Users\USER\Cinema Logs 23e2b1304249804bb2defa66f1910385_all.csv"
npm run seed:candidates
```

That creates a *new* user and prints its id. Pass `--user=<id>` to import into an existing one, and
add `--replace` to re-import over a previous run of the same file.

## Where things stand

| Phase | State |
| ----- | ----- |
| 0 — foundation | Done |
| 1 — search and title pages | Done |
| 2 — watched list, watchlist, ratings | Done |
| 3 — taste profile and Your Taste page | Done |
| 4 — recommendation engine | Done |
| 5 — dashboard, responsive pass, polish | Done |
| 6 — TMDB matching and live retrieval | Done |
| 7 — import review UI for ambiguous matches | Next |

The TMDB token is configured and 721 of the imported titles are matched. Outstanding:

- **242 entries need a human decision** — genuine ambiguities such as the two films named Ghajini, or
  anime where a series and a film share a name. They are stored with their candidates; a review UI is
  the next phase. Nothing is lost while they wait.
- **Neon connection string**, only needed to deploy. Swap it into `DATABASE_URL`; the schema is
  unchanged, so nothing else moves.

To widen the recommendation pool at any time: `npm run discover`.
