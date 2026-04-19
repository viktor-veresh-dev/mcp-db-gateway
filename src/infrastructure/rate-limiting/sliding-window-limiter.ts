// src/infrastructure/rate-limiting/sliding-window-limiter.ts

/**
 * In-memory sliding-window rate limiter.
 * Stores per-client request timestamps and prunes expired entries on every check.
 *
 * Pattern: Strategy (implements IRateLimiter)
 *
 * [DEBT-001] State is in-process only — resets on restart and does not scale
 *            horizontally. A Redis-backed implementation would be needed for
 *            multi-instance deployments.
 */

import { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";

// ── SlidingWindowLimiter ──────────────────────────────────────────────────────

/**
 * Tracks per-client request timestamps within a rolling time window.
 * Each call to `isAllowed()` both checks and records the request atomically.
 *
 * @example
 * ```ts
 * const limiter = new SlidingWindowLimiter(RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS);
 * if (!limiter.isAllowed(clientId)) {
 *   throw new RateLimitError("Rate limit exceeded. Try again in 60 seconds.");
 * }
 * ```
 */
export class SlidingWindowLimiter implements IRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  /** Maps clientId → sorted array of request timestamps (ms since epoch). */
  private readonly requestLog: Map<string, number[]> = new Map();

  /**
   * @param windowMs    - Duration of the sliding window in milliseconds.
   * @param maxRequests - Maximum number of requests allowed within the window.
   */
  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  /**
   * Checks whether the client is within quota.
   * If allowed, records the request timestamp before returning.
   *
   * @param clientId - Stable identifier for the calling client.
   * @returns `true` if the request is permitted; `false` if the quota is exhausted.
   */
  isAllowed(clientId: string): boolean {
    const now = Date.now();
    const timestamps = this.pruneExpired(clientId, now);

    if (timestamps.length >= this.maxRequests) {
      this.requestLog.set(clientId, timestamps);
      return false;
    }

    timestamps.push(now);
    this.requestLog.set(clientId, timestamps);
    return true;
  }

  /**
   * Returns how many requests the client may still make in the current window.
   * Does NOT record a request — purely observational.
   *
   * @param clientId - Stable identifier for the calling client.
   */
  getRemainingRequests(clientId: string): number {
    const now = Date.now();
    const timestamps = this.pruneExpired(clientId, now);
    this.requestLog.set(clientId, timestamps);
    return Math.max(0, this.maxRequests - timestamps.length);
  }

  /**
   * Resets the client's request history, immediately restoring the full quota.
   * Intended for administrative use or test teardown only.
   *
   * @param clientId - Stable identifier for the calling client.
   */
  reset(clientId: string): void {
    this.requestLog.delete(clientId);
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Returns the client's timestamp log with all entries older than `now - windowMs`
   * removed. Operates on a copy — callers must write back to `requestLog`.
   */
  private pruneExpired(clientId: string, now: number): number[] {
    const windowStart = now - this.windowMs;
    const existing = this.requestLog.get(clientId) ?? [];
    return existing.filter((ts) => ts > windowStart);
  }
}
