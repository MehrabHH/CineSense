import { env } from "@/env";
import { checkDatabase } from "@/lib/db/health";
import { FIXTURE_TITLES } from "@/lib/tmdb/fixtures";
import { cn } from "@/lib/utils/cn";

/**
 * Phase 0 setup screen. It proves the whole foundation is wired — env validation, the Prisma
 * client, the TMDB layer and the design tokens — and is replaced by the real dashboard later.
 *
 * Forced dynamic because it touches the database: a prerender at build time would try to
 * connect with whatever DATABASE_URL happened to exist on the build machine.
 */
export const dynamic = "force-dynamic";

type CheckState = "ok" | "pending" | "warn";

function StatusDot({ state }: { state: CheckState }) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-2 size-2 shrink-0 rounded-full",
        state === "ok" && "bg-positive shadow-[0_0_12px] shadow-positive/50",
        state === "warn" && "bg-negative shadow-[0_0_12px] shadow-negative/50",
        state === "pending" && "bg-fg-muted",
      )}
    />
  );
}

function Check({
  state,
  label,
  detail,
  action,
}: {
  state: CheckState;
  label: string;
  detail: string;
  action?: string;
}) {
  const stateLabel = state === "ok" ? "ready" : state === "warn" ? "needs attention" : "not set up";

  return (
    <li className="flex gap-4 border-b border-border px-5 py-4 last:border-b-0">
      <StatusDot state={state} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="font-medium text-fg">{label}</h3>
          <span className="text-xs uppercase tracking-wider text-fg-muted">{stateLabel}</span>
        </div>
        <p className="mt-1 text-sm text-fg-secondary">{detail}</p>
        {action ? (
          <p className="mt-2 font-mono text-xs text-accent/90 break-all">{action}</p>
        ) : null}
      </div>
    </li>
  );
}

export default async function SetupPage() {
  const database = await checkDatabase();

  const databaseCheck =
    database.state === "connected" && database.migrated
      ? {
          state: "ok" as const,
          detail: "Connected, and the schema has been migrated.",
        }
      : database.state === "connected"
        ? {
            state: "warn" as const,
            detail: "Connected, but the tables do not exist yet.",
            action: "npx prisma migrate dev --name init",
          }
        : database.state === "unconfigured"
          ? {
              state: "pending" as const,
              detail:
                "DATABASE_URL is still the placeholder. Create a free Neon project and paste its pooled connection string into .env.",
              action: "https://neon.tech",
            }
          : {
              state: "warn" as const,
              detail: `Could not connect: ${database.message}`,
            };

  const tmdbCheck = env.USE_TMDB_FIXTURES
    ? {
        state: "pending" as const,
        detail: `Serving ${FIXTURE_TITLES.length} bundled development titles. Add a TMDB read access token for the real catalogue.`,
        action: 'TMDB_ACCESS_TOKEN="…"  and  USE_TMDB_FIXTURES="false"',
      }
    : {
        state: "ok" as const,
        detail: "Live TMDB access token configured.",
      };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-6 py-16">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Phase 0</p>
        <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">CineSense</h1>
        <p className="mt-4 max-w-prose text-fg-secondary">
          Foundation is in place. This screen reports what still needs configuring before the
          search and recommendation features come online.
        </p>
      </header>

      <section
        aria-label="Setup status"
        className="mt-10 overflow-hidden rounded-card border border-border bg-surface"
      >
        <ul>
          <Check state="ok" label="Application shell" detail="Next.js, TypeScript and the dark design tokens are rendering." />
          <Check state="ok" label="Environment validation" detail="All required variables parsed and type-checked at boot." />
          <Check
            state={databaseCheck.state}
            label="Database"
            detail={databaseCheck.detail}
            action={"action" in databaseCheck ? databaseCheck.action : undefined}
          />
          <Check state={tmdbCheck.state} label="TMDB" detail={tmdbCheck.detail} action={tmdbCheck.action} />
        </ul>
      </section>

      <footer className="mt-8 text-sm text-fg-muted">
        Next up: title search, then the watched list, then the taste profile.
      </footer>
    </main>
  );
}
