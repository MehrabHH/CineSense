import "server-only";

/**
 * A polite request gate for TMDB.
 *
 * TMDB removed its published per-window limit and now asks for reasonable use instead, returning no
 * rate-limit headers to react to. That makes self-restraint the only option: an unbounded loop over a
 * thousand titles is exactly the traffic pattern that gets a key throttled, and there is no signal to
 * tell you it is happening until requests start failing.
 *
 * Two controls, because they solve different problems. The token bucket caps the average rate; the
 * concurrency cap stops a burst of parallel requests all leaving at once the moment tokens refill.
 */

export interface RateLimitOptions {
  /** Sustained requests per second. */
  ratePerSecond?: number;
  /** Requests allowed to be in flight at the same time. */
  concurrency?: number;
}

const DEFAULT_RATE = 16;
const DEFAULT_CONCURRENCY = 6;

export class RateLimiter {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly concurrency: number;

  private tokens: number;
  private lastRefill = Date.now();
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(options: RateLimitOptions = {}) {
    const rate = options.ratePerSecond ?? DEFAULT_RATE;
    this.capacity = rate;
    this.tokens = rate;
    this.refillPerMs = rate / 1000;
    this.concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  }

  private refill() {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + (now - this.lastRefill) * this.refillPerMs);
    this.lastRefill = now;
  }

  private release() {
    this.active -= 1;
    const next = this.queue.shift();
    if (next) next();
  }

  /** Run `task` once a token and a concurrency slot are both free. */
  async run<T>(task: () => Promise<T>): Promise<T> {
    for (;;) {
      this.refill();

      if (this.tokens >= 1 && this.active < this.concurrency) {
        this.tokens -= 1;
        this.active += 1;
        try {
          return await task();
        } finally {
          this.release();
        }
      }

      if (this.active >= this.concurrency) {
        // Wait to be woken by a finishing request rather than polling.
        await new Promise<void>((resolve) => this.queue.push(resolve));
        continue;
      }

      // Short of tokens: sleep exactly long enough for one to arrive.
      const waitMs = Math.max(5, Math.ceil((1 - this.tokens) / this.refillPerMs));
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

/** Shared across the process, so every caller counts against the same budget. */
export const tmdbLimiter = new RateLimiter();

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry on the failures worth retrying: a 429, and the 5xx/network blips that happen over a long
 * batch. A 404 or a 401 is a fact about the request, so retrying it only wastes the budget.
 */
export async function withRetry<T>(
  task: () => Promise<T>,
  options: { attempts?: number; onRetry?: (attempt: number, error: unknown) => void } = {},
): Promise<T> {
  const attempts = options.attempts ?? 4;

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      const status =
        typeof error === "object" && error !== null && "status" in error
          ? Number((error as { status: unknown }).status)
          : undefined;

      const retryable = status === 429 || status === 0 || (status !== undefined && status >= 500);

      if (!retryable || attempt >= attempts) throw error;

      options.onRetry?.(attempt, error);
      // Exponential backoff, generous on a 429 because the point is to stop asking for a while.
      await sleep((status === 429 ? 2000 : 400) * 2 ** (attempt - 1));
    }
  }
}
