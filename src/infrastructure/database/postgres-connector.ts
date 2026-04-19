// src/infrastructure/database/postgres-connector.ts

/**
 * PostgreSQL implementation of IDatabaseConnector.
 * All public methods are wrapped in try/catch and re-throw domain error types.
 * Read-only queries run inside a `BEGIN READ ONLY` transaction block.
 *
 * Pattern: Repository
 */

import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import { ColumnInfo, TableSchema } from "../../domain/models/table-schema.model";
import { QueryResult } from "../../domain/models/query-result.model";
import {
  DatabaseConnectionError,
  QueryTimeoutError,
  ToolError,
  ValidationError,
} from "../../domain/models/tool-error.model";
import {
  MAX_RESULT_ROWS,
  QUERY_TIMEOUT_MS,
  SAFE_TABLE_NAME_PATTERN,
} from "../../config/constants";
import { ConnectionPool } from "./connection-pool";
import type { QueryResult as PgQueryResult } from "pg";

// ── Module-level SQL constants ────────────────────────────────────────────────
// These are scoped to this file and are NOT the shared global constants.ts
// (MASTER_PROMPT §1.12: "one dedicated constants file per module").

const PG_ERROR_CODE_QUERY_CANCELED = "57014";

const SQL_BEGIN_READ_ONLY = "BEGIN READ ONLY";
const SQL_COMMIT = "COMMIT";
const SQL_ROLLBACK = "ROLLBACK";
const SQL_SET_STATEMENT_TIMEOUT = `SET LOCAL statement_timeout = ${QUERY_TIMEOUT_MS}`;

const SQL_LIST_TABLES = `
  SELECT
    t.table_name,
    t.table_schema,
    s.n_live_tup::integer  AS row_count,
    COUNT(c.column_name)::integer AS column_count
  FROM information_schema.tables t
  LEFT JOIN pg_stat_user_tables s
    ON s.schemaname = t.table_schema AND s.relname = t.table_name
  LEFT JOIN information_schema.columns c
    ON c.table_schema = t.table_schema AND c.table_name = t.table_name
  WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
  GROUP BY t.table_name, t.table_schema, s.n_live_tup
  ORDER BY t.table_name
`.trim();

const SQL_DESCRIBE_TABLE = `
  SELECT
    c.column_name,
    c.data_type,
    (c.is_nullable = 'YES')        AS is_nullable,
    c.column_default               AS default_value,
    COALESCE(pk.is_primary_key, false) AS is_primary_key,
    COALESCE(fk.is_foreign_key, false) AS is_foreign_key,
    fk.foreign_key_reference
  FROM information_schema.columns c
  LEFT JOIN (
    SELECT kcu.column_name, true AS is_primary_key
    FROM information_schema.key_column_usage kcu
    INNER JOIN information_schema.table_constraints tc
      ON  tc.constraint_name = kcu.constraint_name
      AND tc.table_schema    = kcu.table_schema
      AND tc.table_name      = kcu.table_name
    WHERE tc.constraint_type = 'PRIMARY KEY'
      AND kcu.table_schema   = 'public'
      AND kcu.table_name     = $1
  ) pk ON pk.column_name = c.column_name
  LEFT JOIN (
    SELECT
      kcu.column_name,
      true AS is_foreign_key,
      ccu.table_schema || '.' || ccu.table_name || '(' || ccu.column_name || ')' AS foreign_key_reference
    FROM information_schema.key_column_usage kcu
    INNER JOIN information_schema.table_constraints tc
      ON  tc.constraint_name = kcu.constraint_name
      AND tc.table_schema    = kcu.table_schema
      AND tc.table_name      = kcu.table_name
    INNER JOIN information_schema.constraint_column_usage ccu
      ON  ccu.constraint_name = tc.constraint_name
      AND ccu.table_schema    = tc.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND kcu.table_schema   = 'public'
      AND kcu.table_name     = $1
  ) fk ON fk.column_name = c.column_name
  WHERE c.table_schema = 'public'
    AND c.table_name   = $1
  ORDER BY c.ordinal_position
`.trim();

// ── Row shape interfaces (internal only) ─────────────────────────────────────

interface ListTablesRow {
  table_name: string;
  table_schema: string;
  row_count: number | null;
  column_count: number;
}

interface DescribeTableRow {
  column_name: string;
  data_type: string;
  is_nullable: boolean;
  default_value: string | null;
  is_primary_key: boolean;
  is_foreign_key: boolean;
  foreign_key_reference: string | null;
}

// ── PostgresConnector ─────────────────────────────────────────────────────────

/**
 * Concrete database connector backed by a `pg.Pool`.
 * Injected with a `ConnectionPool` (for pool access) and a Pino `Logger`.
 *
 * @example
 * ```ts
 * const pool = new ConnectionPool({ connectionString: DATABASE_URL });
 * const connector = new PostgresConnector(pool, logger);
 * await connector.connect();
 * const tables = await connector.listTables();
 * ```
 */
export class PostgresConnector implements IDatabaseConnector {
  private readonly pool: ConnectionPool;
  private readonly logger: Logger;

  constructor(pool: ConnectionPool, logger: Logger) {
    this.pool = pool;
    this.logger = logger;
  }

  /**
   * Verifies the database is reachable. Throws `DatabaseConnectionError` on failure.
   */
  async connect(): Promise<void> {
    const isUp = await this.pool.healthCheck();
    if (!isUp) {
      throw new DatabaseConnectionError("Cannot reach the database — health check failed at startup");
    }
    this.logger.info("Database connection pool ready");
  }

  /**
   * Drains the connection pool. Safe to call multiple times.
   */
  async disconnect(): Promise<void> {
    await this.pool.shutdown();
    this.logger.info("Database connection pool closed");
  }

  /**
   * Returns all tables in the `public` schema with row and column counts.
   *
   * @throws {DatabaseConnectionError} on pool or network failure.
   */
  async listTables(): Promise<TableSchema[]> {
    try {
      const result = await this.pool.getPool().query<ListTablesRow>(SQL_LIST_TABLES);
      this.logger.debug({ tableCount: result.rows.length }, "listTables completed");
      return result.rows.map(this.mapRowToTableSchema);
    } catch (error) {
      throw this.wrapError(error, "listTables failed");
    }
  }

  /**
   * Returns column-level metadata for `tableName`.
   *
   * @param tableName - Must match `SAFE_TABLE_NAME_PATTERN` (alphanumeric + underscore).
   * @throws {ValidationError}         on unsafe table name.
   * @throws {DatabaseConnectionError} on pool or network failure.
   */
  async describeTable(tableName: string): Promise<ColumnInfo[]> {
    if (!SAFE_TABLE_NAME_PATTERN.test(tableName)) {
      throw new ValidationError(
        `Table name '${tableName}' is invalid — only letters, digits, and underscores are allowed`
      );
    }

    try {
      const result = await this.pool.getPool().query<DescribeTableRow>(SQL_DESCRIBE_TABLE, [tableName]);
      this.logger.debug({ tableName, columnCount: result.rows.length }, "describeTable completed");
      return result.rows.map(this.mapRowToColumnInfo);
    } catch (error) {
      throw this.wrapError(error, `describeTable failed for '${tableName}'`);
    }
  }

  /**
   * Executes `sql` in a read-only transaction with a statement timeout.
   * Results are truncated at `MAX_RESULT_ROWS`.
   *
   * @param sql    - Parameterised SQL (already validated by SqlValidator upstream).
   * @param params - Positional parameters for `$1`, `$2`, … placeholders.
   * @throws {QueryTimeoutError}       if the query exceeds `QUERY_TIMEOUT_MS`.
   * @throws {DatabaseConnectionError} on pool or network failure.
   */
  async executeQuery(sql: string, params?: unknown[]): Promise<QueryResult> {
    const client = await this.acquireClient();
    const startTime = Date.now();

    try {
      await client.query(SQL_BEGIN_READ_ONLY);
      await client.query(SQL_SET_STATEMENT_TIMEOUT);

      // TYPE_UNSAFE: pg types params as any[] — unknown[] is safe here because
      // pg serialises values by calling toString() on each element.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pgResult = await client.query(sql, params as any[]);

      await client.query(SQL_COMMIT);

      const executionTimeMs = Date.now() - startTime;
      this.logger.debug({ executionTimeMs, rowCount: pgResult.rows.length }, "executeQuery completed");
      return this.buildQueryResult(pgResult, executionTimeMs);
    } catch (error) {
      await client.query(SQL_ROLLBACK).catch(() => undefined);
      throw this.wrapError(error, "executeQuery failed");
    } finally {
      client.release();
    }
  }

  /**
   * Executes a write SQL statement without a read-only transaction.
   * Uses `SET statement_timeout` at session level for the duration of the call.
   * Auto-commits (PostgreSQL default for single statements outside a transaction).
   *
   * @param sql    - Parameterised write SQL.
   * @param params - Optional positional parameters.
   * @throws {QueryTimeoutError}       if execution exceeds `QUERY_TIMEOUT_MS`.
   * @throws {DatabaseConnectionError} on infrastructure failure.
   */
  async executeWrite(sql: string, params?: unknown[]): Promise<QueryResult> {
    const client = await this.acquireClient();
    const startTime = Date.now();

    try {
      await client.query(`SET statement_timeout = ${QUERY_TIMEOUT_MS}`);
      // TYPE_UNSAFE: same rationale as executeQuery
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pgResult = await client.query(sql, params as any[]);
      const executionTimeMs = Date.now() - startTime;
      this.logger.debug({ executionTimeMs, rowCount: pgResult.rowCount }, "executeWrite completed");
      return this.buildQueryResult(pgResult, executionTimeMs);
    } catch (error) {
      throw this.wrapError(error, "executeWrite failed");
    } finally {
      client.release();
    }
  }

  /**
   * Returns `true` if the database responds to a lightweight ping.
   */
  async isHealthy(): Promise<boolean> {
    return this.pool.healthCheck();
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /** Acquires a pool client, wrapping acquisition failures in DatabaseConnectionError. */
  private async acquireClient() {
    try {
      return await this.pool.getPool().connect();
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to acquire database client: ${(error as Error).message}`
      );
    }
  }

  private mapRowToTableSchema(row: ListTablesRow): TableSchema {
    return {
      tableName: row.table_name,
      schemaName: row.table_schema,
      rowCount: row.row_count !== null ? Number(row.row_count) : null,
      columnCount: Number(row.column_count),
    };
  }

  private mapRowToColumnInfo(row: DescribeTableRow): ColumnInfo {
    return {
      columnName: row.column_name,
      dataType: row.data_type,
      isNullable: Boolean(row.is_nullable),
      defaultValue: row.default_value,
      isPrimaryKey: Boolean(row.is_primary_key),
      isForeignKey: Boolean(row.is_foreign_key),
      foreignKeyReference: row.foreign_key_reference ?? null,
    };
  }

  private buildQueryResult(pgResult: PgQueryResult, executionTimeMs: number): QueryResult {
    const allRows = pgResult.rows as Record<string, unknown>[];
    const isTruncated = allRows.length > MAX_RESULT_ROWS;
    const rows = isTruncated ? allRows.slice(0, MAX_RESULT_ROWS) : allRows;

    return {
      columns: pgResult.fields.map((field) => field.name),
      rows,
      rowCount: rows.length,
      truncated: isTruncated,
      executionTimeMs,
    };
  }

  /**
   * Maps raw pg / unknown errors to typed domain errors.
   * Already-wrapped `ToolError` instances are re-thrown as-is.
   */
  private wrapError(error: unknown, context: string): ToolError {
    if (error instanceof ToolError) {
      return error;
    }

    const pgError = error as { code?: string; message?: string };

    if (pgError.code === PG_ERROR_CODE_QUERY_CANCELED) {
      return new QueryTimeoutError(`Query timed out after ${QUERY_TIMEOUT_MS}ms`);
    }

    const message = pgError.message ?? "Unknown database error";
    return new DatabaseConnectionError(`${context}: ${message}`);
  }
}
