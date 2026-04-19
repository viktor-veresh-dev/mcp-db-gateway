// src/domain/models/query-result.model.ts

/**
 * Domain model representing the outcome of a SQL query execution.
 * Returned by `IDatabaseConnector.executeQuery()` and surfaced to MCP tool handlers.
 */

// ── QueryResult ───────────────────────────────────────────────────────────────

/**
 * The structured result of a successfully executed SQL statement.
 *
 * @example
 * ```ts
 * const result: QueryResult = {
 *   columns: ["id", "name", "email"],
 *   rows: [{ id: 1, name: "Alice", email: "alice@example.com" }],
 *   rowCount: 1,
 *   truncated: false,
 *   executionTimeMs: 12,
 * };
 * ```
 */
export interface QueryResult {
  /** Ordered list of column names matching the position of values in each row. */
  columns: string[];
  /**
   * Array of result rows. Each row is a plain object mapping column name → value.
   * Values are typed as `unknown` because PostgreSQL can return any JSON-compatible type.
   */
  rows: Record<string, unknown>[];
  /**
   * Total number of rows returned **after** truncation.
   * Equals `rows.length`. Use `truncated` to detect whether the full result was omitted.
   */
  rowCount: number;
  /**
   * `true` when the database returned more rows than `MAX_RESULT_ROWS` and the result
   * set was cut off. The MCP tool will surface this fact to the LLM client.
   *
   * [DEBT-004] No cursor/pagination mechanism — the LLM must refine its query to paginate.
   */
  truncated: boolean;
  /** Wall-clock time from query submission to first row received, in milliseconds. */
  executionTimeMs: number;
}
