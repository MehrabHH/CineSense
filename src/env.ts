import "server-only";

import { z } from "zod";

/**
 * Environment contract. Imported for its side effect of validating at module load, so a
 * missing or malformed variable fails immediately with a readable message instead of
 * surfacing later as a confusing runtime error deep inside a request.
 *
 * `server-only` makes it a build error to reach this from a Client Component, which is what
 * keeps the TMDB token out of the browser bundle.
 */

const booleanFlag = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((value) => value === "true" || value === "1");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    DATABASE_URL: z
      .string()
      .min(1)
      .refine((value) => /^postgres(ql)?:\/\//.test(value), {
        message: "must be a postgres:// or postgresql:// connection string",
      }),

    /** TMDB v4 "API Read Access Token" (a long eyJ... bearer token). */
    TMDB_ACCESS_TOKEN: z.string().default(""),

    /** Serve bundled fixtures instead of calling TMDB. Lets the app run with no token. */
    USE_TMDB_FIXTURES: booleanFlag,
  })
  .refine((value) => value.USE_TMDB_FIXTURES || value.TMDB_ACCESS_TOKEN.length > 0, {
    path: ["TMDB_ACCESS_TOKEN"],
    message:
      'required unless USE_TMDB_FIXTURES="true". Get one at https://www.themoviedb.org/settings/api',
  });

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid environment variables:\n${details}\n\nCopy .env.example to .env and fill in the missing values.`,
    );
  }

  return parsed.data;
}

export const env = loadEnv();

export type Env = typeof env;

/** True while DATABASE_URL is still the untouched .env.example placeholder. */
export const hasPlaceholderDatabaseUrl = env.DATABASE_URL.includes("USER:PASSWORD");
