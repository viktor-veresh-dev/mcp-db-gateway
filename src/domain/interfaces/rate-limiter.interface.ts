// src/domain/interfaces/rate-limiter.interface.ts

/**
 * Contract for request-rate enforcement.
 * The interface is intentionally client-agnostic — implementations choose how
 * to derive a stable `clientId` (API key hash, IP address, etc.).
 *
 * Pattern: Strategy
 */

/**
 * Enforces per-client request quotas using any sliding-window or token-bucket
 * algorithm. Implementations must not share state across instances unless they
 * are explicitly designed to do so (e.g. Redis-backed).
 *
 * [DEBT-001] The default in-memory implementation resets on process restart.
 *
 * @example
 * ```ts
 * const limiter: IRateLimiter = new SlidingWindowLimiter(60_000, 30);
 * if (!limiter.isAllowed(clientId)) {
 *   throw new RateLimitError("Rate limit exceeded. Try again later.");
 * }
 * ```
 */
export interface IRateLimiter {
  /**
   * Checks whether the client is within quota and, if so, records the request.
   * This is a read-modify-write operation — each call consumes one slot.
   *
   * @param clientId - Stable identifier for the calling client.
   * @returns `true` if the request is permitted; `false` if the quota is exhausted.
   */
  isAllowed(clientId: string): boolean;

  /**
   * Returns how many more requests the client may make in the current window.
   * Returns `0` when the quota is exhausted (does NOT record a request).
   *
   * @param clientId - Stable identifier for the calling client.
   */
  getRemainingRequests(clientId: string): number;

  /**
   * Clears the client's request history, immediately restoring their full quota.
   * Intended for administrative use or test teardown — not for normal request handling.
   *
   * @param clientId - Stable identifier for the calling client.
   */
  reset(clientId: string): void;
}
