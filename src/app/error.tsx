"use client";

/**
 * Route-level error boundary. Deliberately does not print the raw error: in production the
 * message may reference internals, and the useful detail is already in the server logs.
 */
export default function ErrorBoundary({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-3 text-fg-secondary">
        The page could not be loaded. This is usually a temporary problem talking to TMDB.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
      >
        Try again
      </button>
    </main>
  );
}
