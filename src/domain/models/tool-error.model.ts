// src/domain/models/tool-error.model.ts

/**
 * Custom error hierarchy for mcp-db-gateway.
 * Every failure that crosses a layer boundary is wrapped in one of these types
 * so callers can discriminate on `code` without string-matching `message`.
 *
 * Pattern: Template Method (base class defines structure; subclasses supply code)
 */

import {
  ERROR_CODE_AUTHENTICATION,
  ERROR_CODE_DATABASE_CONNECTION,
  ERROR_CODE_QUERY_TIMEOUT,
  ERROR_CODE_RATE_LIMIT,
  ERROR_CODE_TOOL,
  ERROR_CODE_VALIDATION,
} from "../../config/constants";

// ── Base ──────────────────────────────────────────────────────────────────────

/**
 * Base class for all domain errors in mcp-db-gateway.
 * Extends the native `Error` with a machine-readable `code` string.
 *
 * @example
 * ```ts
 * throw new ToolError("Something went wrong", ERROR_CODE_TOOL);
 * ```
 */
export class ToolError extends Error {
  /** Machine-readable error code. Consumers switch on this rather than on `message`. */
  public readonly code: string;

  /**
   * @param message - Human-readable description of what went wrong.
   * @param code    - Stable machine-readable identifier (use an `ERROR_CODE_*` constant).
   */
  constructor(message: string, code: string = ERROR_CODE_TOOL) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;

    // Restore the correct prototype chain so that `instanceof` checks work
    // reliably even when TypeScript is compiled to CommonJS.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ── Subclasses ────────────────────────────────────────────────────────────────

/**
 * Thrown when user-supplied input (SQL, table name, tool arguments) fails validation.
 * Maps to HTTP 400 / MCP validation failure.
 */
export class ValidationError extends ToolError {
  /**
   * @param message - Explanation of the validation rule that was violated.
   */
  constructor(message: string) {
    super(message, ERROR_CODE_VALIDATION);
  }
}

/**
 * Thrown when a SQL query exceeds the configured `QUERY_TIMEOUT_MS` deadline.
 * Maps to HTTP 504 / MCP timeout.
 */
export class QueryTimeoutError extends ToolError {
  /**
   * @param message - Description of the timed-out operation.
   */
  constructor(message: string) {
    super(message, ERROR_CODE_QUERY_TIMEOUT);
  }
}

/**
 * Thrown when a client exceeds the sliding-window request quota.
 * Maps to HTTP 429 / MCP rate-limit response.
 */
export class RateLimitError extends ToolError {
  /**
   * @param message - Explanation including when the client may retry.
   */
  constructor(message: string) {
    super(message, ERROR_CODE_RATE_LIMIT);
  }
}

/**
 * Thrown when a request carries a missing or invalid API key.
 * Maps to HTTP 401 / MCP authentication failure.
 * Never log the supplied key — only log that authentication failed.
 */
export class AuthenticationError extends ToolError {
  /**
   * @param message - Generic message safe to return to the caller.
   */
  constructor(message: string) {
    super(message, ERROR_CODE_AUTHENTICATION);
  }
}

/**
 * Thrown when the PostgreSQL connection pool cannot reach the database.
 * Maps to HTTP 503 / MCP infrastructure failure.
 */
export class DatabaseConnectionError extends ToolError {
  /**
   * @param message - Description of the connection failure.
   */
  constructor(message: string) {
    super(message, ERROR_CODE_DATABASE_CONNECTION);
  }
}
