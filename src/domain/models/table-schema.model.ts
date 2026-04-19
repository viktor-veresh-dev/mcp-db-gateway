// src/domain/models/table-schema.model.ts

/**
 * Domain models describing the structural metadata of a PostgreSQL database.
 * These types are pure data shapes — no ORM decorators, no persistence logic.
 */

// ── TableSchema ───────────────────────────────────────────────────────────────

/**
 * High-level summary of a single database table, returned by `IDatabaseConnector.listTables()`.
 *
 * @example
 * ```ts
 * const schema: TableSchema = {
 *   tableName: "customers",
 *   schemaName: "public",
 *   rowCount: 1500,
 *   columnCount: 6,
 * };
 * ```
 */
export interface TableSchema {
  /** Unqualified table name (e.g. "customers"). */
  tableName: string;
  /** PostgreSQL schema that owns the table (e.g. "public"). */
  schemaName: string;
  /**
   * Approximate row count from `pg_stat_user_tables`.
   * `null` if statistics have not been gathered yet (e.g. table was just created).
   */
  rowCount: number | null;
  /** Number of columns in the table. */
  columnCount: number;
}

// ── ColumnInfo ────────────────────────────────────────────────────────────────

/**
 * Detailed metadata for a single column, returned by `IDatabaseConnector.describeTable()`.
 *
 * @example
 * ```ts
 * const col: ColumnInfo = {
 *   columnName: "id",
 *   dataType: "integer",
 *   isNullable: false,
 *   defaultValue: "nextval('customers_id_seq'::regclass)",
 *   isPrimaryKey: true,
 *   isForeignKey: false,
 *   foreignKeyReference: null,
 * };
 * ```
 */
export interface ColumnInfo {
  /** Column name as it appears in the table definition. */
  columnName: string;
  /** PostgreSQL data type (e.g. "integer", "character varying", "timestamp with time zone"). */
  dataType: string;
  /** Whether the column accepts NULL values. */
  isNullable: boolean;
  /** Column default expression, or `null` if no default is defined. */
  defaultValue: string | null;
  /** Whether this column is part of the table's primary key. */
  isPrimaryKey: boolean;
  /** Whether this column is a foreign key referencing another table. */
  isForeignKey: boolean;
  /**
   * Human-readable FK target in "schema.table(column)" format,
   * or `null` if `isForeignKey` is `false`.
   */
  foreignKeyReference: string | null;
}
