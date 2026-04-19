// src/infrastructure/auth/api-key-auth.ts

/**
 * Validates incoming API keys against a pre-configured expected value.
 * Uses constant-time comparison to prevent timing-oracle attacks.
 *
 * Pattern: Strategy (pluggable auth guard, injectable into tool handlers)
 *
 * Security notes:
 *  - Never log the provided or expected key — not even at DEBUG level.
 *  - timingSafeEqual prevents an attacker from measuring byte-by-byte match time.
 *  - Buffers are padded to equal length BEFORE comparison to prevent the
 *    length check from leaking key content timing.
 */

import { timingSafeEqual } from "crypto";
import { AuthenticationError } from "../../domain/models/tool-error.model";
import { AUTH_ERROR_INVALID_KEY, AUTH_ERROR_MISSING_KEY } from "../../config/constants";

// ── ApiKeyAuth ────────────────────────────────────────────────────────────────

/**
 * Guards tool calls by comparing the caller's API key against the configured
 * expected value using a constant-time byte comparison.
 *
 * @example
 * ```ts
 * const auth = new ApiKeyAuth(config.API_KEY);
 * auth.validate(request.headers["x-api-key"]); // throws if invalid
 * ```
 */
export class ApiKeyAuth {
  private readonly validKeyBuffer: Buffer;

  /**
   * @param validApiKey - The expected API key (from `EnvironmentConfig.API_KEY`).
   *                      Must be a non-empty string; enforced by `loadEnvironment`.
   */
  constructor(validApiKey: string) {
    this.validKeyBuffer = Buffer.from(validApiKey, "utf8");
  }

  /**
   * Validates `providedKey` against the configured expected key.
   * Throws `AuthenticationError` for any mismatch — including undefined and empty string.
   * Returns `void` on success (no return value avoids truthy/falsy misuse).
   *
   * @param providedKey - The key supplied by the caller (header value or tool argument).
   * @throws {AuthenticationError} if the key is absent, empty, or does not match.
   */
  validate(providedKey: string | undefined): void {
    if (providedKey === undefined || providedKey === "") {
      throw new AuthenticationError(AUTH_ERROR_MISSING_KEY);
    }

    const providedBuffer = Buffer.from(providedKey, "utf8");
    const isValid = this.timingSafeCompare(this.validKeyBuffer, providedBuffer);

    if (!isValid) {
      throw new AuthenticationError(AUTH_ERROR_INVALID_KEY);
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Compares two Buffers in constant time regardless of their lengths.
   * Pads the shorter buffer so `timingSafeEqual` never throws on unequal lengths.
   * Length inequality is checked separately AFTER the content comparison to avoid
   * short-circuiting that would leak timing information about the key content.
   *
   * @returns `true` only when both length and content match exactly.
   */
  private timingSafeCompare(expected: Buffer, provided: Buffer): boolean {
    const maxLength = Math.max(expected.length, provided.length);

    const paddedExpected = Buffer.concat([expected, Buffer.alloc(maxLength - expected.length)]);
    const paddedProvided = Buffer.concat([provided, Buffer.alloc(maxLength - provided.length)]);

    // Content check first (constant-time), then length check (O(1) integer compare)
    const isContentMatch = timingSafeEqual(paddedExpected, paddedProvided);
    const isLengthMatch = expected.length === provided.length;

    return isContentMatch && isLengthMatch;
  }
}
