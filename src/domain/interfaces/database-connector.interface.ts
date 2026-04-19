// src/domain/interfaces/database-connector.interface.ts

/**
 * Contract that any database backend must satisfy.
 * The application layer depends on this interface; the infrastructure layer
 * provides the concrete implementation (PostgresConnector).
 *
 * Pattern: Repository
 */

import { ColumnInfo, TableSchema } from "../models/table-schema.model";
import { QueryResult } from "../models/query-result.model";

/**
 * Abstracts all database I/O for the mcp-db-gateway.
 * Implementations must be independently testable with mocked connections.
 *
 * @example
 * ```ts
 * class MockConnector implements IDatabaseConnector {
 *   async listTables() { return []; }
 *   // ...
 * }
 * ```
 */
export interface IDatabaseConnector {
  /**
   * Establishes the database connection (or warms up the connection pool).
   * Must be called before any query methods are used.
   *
   * @throws {DatabaseConnectionError} if the initial connection attempt fails.
   */
  connect(): Promise<void>;

  /**
   * Gracefully releases all database connections.
   * Safe to call multiple times (idempotent).
   */
  disconnect(): Promise<void>;

  /**
   * Returns high-level metadata for every user table in the `public` schema.
   *
   * @returns Array of `TableSchema` objects, one per table. Empty array when no tables exist.
   * @throws {DatabaseConnectionError} on pool exhaustion or network failure.
   */
  listTables(): Promise<TableSchema[]>;

  /**
   * Returns column-level metadata for a specific table.
   *
   * @param tableName - Unqualified table name. Must match `SAFE_TABLE_NAME_PATTERN`.
   * @returns Array of `ColumnInfo` objects in column ordinal order.
   * @throws {ValidationError}         if `tableName` fails the safety pattern check.
   * @throws {DatabaseConnectionError} on infrastructure failure.
   */
  describeTable(tableName: string): Promise<ColumnInfo[]>;

  /**
   * Executes a SQL statement and returns the structured result.
   * Read-only queries are run inside a `SET TRANSACTION READ ONLY` block.
   * Results are truncated at `MAX_RESULT_ROWS`.
   *
   * @param sql    - Parameterised SQL string.
   * @param params - Optional positional parameter values for the `$1`, `$2`, … placeholders.
   * @returns `QueryResult` including rows, column names, row count, truncation flag, and timing.
   * @throws {QueryTimeoutError}       if execution exceeds `QUERY_TIMEOUT_MS`.
   * @throws {DatabaseConnectionError} on infrastructure failure.
   */
  executeQuery(sql: string, params?: unknown[]): Promise<QueryResult>;

  /**
   * Executes a write SQL statement (INSERT, UPDATE, DELETE, etc.) outside of a
   * read-only transaction. Only called when `ALLOW_WRITE=true` is set.
   * Results include affected row count in `rowCount`.
   *
   * @param sql    - Parameterised write SQL (already validated by SqlValidator upstream).
   * @param params - Optional positional parameters.
   * @throws {QueryTimeoutError}       if execution exceeds `QUERY_TIMEOUT_MS`.
   * @throws {DatabaseConnectionError} on infrastructure failure.
   */
  executeWrite(sql: string, params?: unknown[]): Promise<QueryResult>;

  /**
   * Performs a lightweight connectivity check (e.g. `SELECT 1`).
   *
   * @returns `true` if the database responded within the health-check timeout.
   */
  isHealthy(): Promise<boolean>;
}
