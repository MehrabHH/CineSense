/**
 * Lives apart from `client.ts` so the fixture layer can raise the same error type without an
 * import cycle. Fixtures emulating TMDB's 404 means the not-found path is exercised identically
 * whether the app is running on live data or on fixtures.
 */
export class TmdbError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(message: string, options: { status: number; path: string; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = "TmdbError";
    this.status = options.status;
    this.path = options.path;
  }
}
