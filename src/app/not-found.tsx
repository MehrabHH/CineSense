import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center px-6 text-center">
      <p className="text-xs font-medium tracking-[0.2em] text-accent uppercase">404</p>
      <h1 className="mt-3 text-3xl font-semibold">We could not find that</h1>
      <p className="mt-3 text-fg-secondary">
        The title may not exist on TMDB, or the link may be malformed.
      </p>
      <Link
        href="/search"
        className="mt-8 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-accent-strong"
      >
        Search for something else
      </Link>
    </main>
  );
}
