// src/infrastructure/database/__tests__/postgres-connector.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import { PostgresConnector } from "../postgres-connector";
import { ConnectionPool } from "../connection-pool";
import { DatabaseConnectionError, QueryTimeoutError, ValidationError } from "../../../domain/models/tool-error.model";
import { MAX_RESULT_ROWS } from "../../../config/constants";
import type { Logger } from "pino";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("pg");

/** Creates a fresh mock pg client (acquire → query → release cycle).
 *  Default query implementation resolves to {} so unstubbed calls (e.g. ROLLBACK
 *  in error-path tests) never return undefined and break `.catch()` chaining.
 */
function makeMockClient() {
  return {
    query: vi.fn().mockResolvedValue({}),
    release: vi.fn(),
  };
}

/** Creates a fresh mock pg pool. */
function makeMockPgPool(client: ReturnType<typeof makeMockClient>) {
  return {
    query: vi.fn(),
    connect: vi.fn().mockResolvedValue(client),
    end: vi.fn().mockResolvedValue(undefined),
  };
}

/** Creates a ConnectionPool stub wrapping a mock pg pool. */
function makeMockPool(pgPool: ReturnType<typeof makeMockPgPool>): ConnectionPool {
  return {
    getPool: vi.fn().mockReturnValue(pgPool),
    healthCheck: vi.fn().mockResolvedValue(true),
    shutdown: vi.fn().mockResolvedValue(undefined),
  } as unknown as ConnectionPool;
}

/** No-op Pino logger for tests. */
const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  trace: vi.fn(),
} as unknown as Logger;

// ── Test setup ────────────────────────────────────────────────────────────────

let mockClient: ReturnType<typeof makeMockClient>;
let mockPgPool: ReturnType<typeof makeMockPgPool>;
let mockPool: ConnectionPool;
let connector: PostgresConnector;

beforeEach(() => {
  vi.clearAllMocks();
  mockClient = makeMockClient();
  mockPgPool = makeMockPgPool(mockClient);
  mockPool = makeMockPool(mockPgPool);
  connector = new PostgresConnector(mockPool, mockLogger);
});

// ── connect / disconnect ──────────────────────────────────────────────────────

describe("connect", () => {
  it("connect_healthCheckPasses_resolvesWithoutError", async () => {
    // Arrange — healthCheck already returns true via mock

    // Act & Assert
    await expect(connector.connect()).resolves.toBeUndefined();
  });

  it("connect_healthCheckFails_throwsDatabaseConnectionError", async () => {
    // Arrange
    vi.mocked(mockPool.healthCheck).mockResolvedValueOnce(false);

    // Act & Assert
    await expect(connector.connect()).rejects.toBeInstanceOf(DatabaseConnectionError);
  });
});

describe("disconnect", () => {
  it("disconnect_called_shutsDownPool", async () => {
    // Arrange & Act
    await connector.disconnect();

    // Assert
    expect(mockPool.shutdown).toHaveBeenCalledOnce();
  });
});

// ── listTables ────────────────────────────────────────────────────────────────

describe("listTables", () => {
  it("listTables_withTables_returnsTableSchemaArray", async () => {
    // Arrange
    mockPgPool.query.mockResolvedValueOnce({
      rows: [
        { table_name: "customers", table_schema: "public", row_count: 150, column_count: 5 },
        { table_name: "orders",    table_schema: "public", row_count: 320, column_count: 7 },
      ],
    });

    // Act
    const result = await connector.listTables();

    // Assert
    expect(result).toHaveLength(2);
    expect(result[0].tableName).toBe("customers");
    expect(result[0].schemaName).toBe("public");
    expect(result[0].rowCount).toBe(150);
    expect(result[0].columnCount).toBe(5);
    expect(result[1].tableName).toBe("orders");
  });

  it("listTables_emptyDatabase_returnsEmptyArray", async () => {
    // Arrange
    mockPgPool.query.mockResolvedValueOnce({ rows: [] });

    // Act
    const result = await connector.listTables();

    // Assert
    expect(result).toEqual([]);
  });

  it("listTables_nullRowCount_mapsToNull", async () => {
    // Arrange — row_count is null when pg_stat_user_tables has no stats yet
    mockPgPool.query.mockResolvedValueOnce({
      rows: [{ table_name: "fresh", table_schema: "public", row_count: null, column_count: 3 }],
    });

    // Act
    const result = await connector.listTables();

    // Assert
    expect(result[0].rowCount).toBeNull();
  });

  it("listTables_poolQueryThrows_throwsDatabaseConnectionError", async () => {
    // Arrange
    mockPgPool.query.mockRejectedValueOnce(new Error("connection refused"));

    // Act & Assert
    await expect(connector.listTables()).rejects.toBeInstanceOf(DatabaseConnectionError);
  });
});

// ── describeTable ─────────────────────────────────────────────────────────────

describe("describeTable", () => {
  it("describeTable_validTableName_returnsColumnInfoArray", async () => {
    // Arrange
    mockPgPool.query.mockResolvedValueOnce({
      rows: [
        {
          column_name: "id",
          data_type: "integer",
          is_nullable: false,
          default_value: "nextval('customers_id_seq'::regclass)",
          is_primary_key: true,
          is_foreign_key: false,
          foreign_key_reference: null,
        },
        {
          column_name: "email",
          data_type: "character varying",
          is_nullable: false,
          default_value: null,
          is_primary_key: false,
          is_foreign_key: false,
          foreign_key_reference: null,
        },
      ],
    });

    // Act
    const result = await connector.describeTable("customers");

    // Assert
    expect(result).toHaveLength(2);
    expect(result[0].columnName).toBe("id");
    expect(result[0].isPrimaryKey).toBe(true);
    expect(result[0].isForeignKey).toBe(false);
    expect(result[1].columnName).toBe("email");
    expect(result[1].isNullable).toBe(false);
  });

  it("describeTable_foreignKeyColumn_mapsReferenceCorrectly", async () => {
    // Arrange
    mockPgPool.query.mockResolvedValueOnce({
      rows: [
        {
          column_name: "customer_id",
          data_type: "integer",
          is_nullable: false,
          default_value: null,
          is_primary_key: false,
          is_foreign_key: true,
          foreign_key_reference: "public.customers(id)",
        },
      ],
    });

    // Act
    const result = await connector.describeTable("orders");

    // Assert
    expect(result[0].isForeignKey).toBe(true);
    expect(result[0].foreignKeyReference).toBe("public.customers(id)");
  });

  it("describeTable_tableNotFound_returnsEmptyArray", async () => {
    // Arrange — query succeeds but returns no rows (table doesn't exist)
    mockPgPool.query.mockResolvedValueOnce({ rows: [] });

    // Act
    const result = await connector.describeTable("nonexistent");

    // Assert
    expect(result).toEqual([]);
  });

  it("describeTable_invalidTableNameWithSpaces_throwsValidationError", async () => {
    // Arrange
    const unsafeName = "customers; DROP TABLE customers--";

    // Act & Assert
    await expect(connector.describeTable(unsafeName)).rejects.toBeInstanceOf(ValidationError);
  });

  it("describeTable_invalidTableNameWithDollar_throwsValidationError", async () => {
    // Arrange
    const unsafeName = "cust$mers";

    // Act & Assert
    await expect(connector.describeTable(unsafeName)).rejects.toBeInstanceOf(ValidationError);
  });

  it("describeTable_invalidTableName_doesNotQueryDatabase", async () => {
    // Arrange
    const unsafeName = "bad-name";

    // Act
    await connector.describeTable(unsafeName).catch(() => undefined);

    // Assert — pool must NOT have been queried
    expect(mockPgPool.query).not.toHaveBeenCalled();
  });

  it("describeTable_poolQueryThrows_throwsDatabaseConnectionError", async () => {
    // Arrange
    mockPgPool.query.mockRejectedValueOnce(new Error("timeout"));

    // Act & Assert
    await expect(connector.describeTable("customers")).rejects.toBeInstanceOf(DatabaseConnectionError);
  });
});

// ── executeQuery ──────────────────────────────────────────────────────────────

describe("executeQuery", () => {
  /** Configures the mock client to succeed through the full transaction lifecycle. */
  function setupSuccessfulTransaction(
    queryRows: Record<string, unknown>[],
    fields: { name: string }[]
  ) {
    mockClient.query
      .mockResolvedValueOnce({})  // BEGIN READ ONLY
      .mockResolvedValueOnce({})  // SET LOCAL statement_timeout
      .mockResolvedValueOnce({ rows: queryRows, fields })  // actual query
      .mockResolvedValueOnce({}); // COMMIT
  }

  it("executeQuery_validSelect_returnsQueryResult", async () => {
    // Arrange
    setupSuccessfulTransaction(
      [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }],
      [{ name: "id" }, { name: "name" }]
    );

    // Act
    const result = await connector.executeQuery("SELECT id, name FROM customers");

    // Assert
    expect(result.columns).toEqual(["id", "name"]);
    expect(result.rows).toHaveLength(2);
    expect(result.rowCount).toBe(2);
    expect(result.truncated).toBe(false);
    expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
  });

  it("executeQuery_withParams_passesParamsToQuery", async () => {
    // Arrange
    setupSuccessfulTransaction([{ id: 1, name: "Alice" }], [{ name: "id" }, { name: "name" }]);

    // Act
    await connector.executeQuery("SELECT id, name FROM customers WHERE id = $1", [1]);

    // Assert — third call to client.query is the actual SQL
    const [actualSql, actualParams] = mockClient.query.mock.calls[2] as [string, unknown[]];
    expect(actualSql).toBe("SELECT id, name FROM customers WHERE id = $1");
    expect(actualParams).toEqual([1]);
  });

  it("executeQuery_resultExceedsMaxRows_truncatesAndSetsFlag", async () => {
    // Arrange — return MAX_RESULT_ROWS + 1 rows
    const manyRows = Array.from({ length: MAX_RESULT_ROWS + 1 }, (_, i) => ({ id: i }));
    setupSuccessfulTransaction(manyRows, [{ name: "id" }]);

    // Act
    const result = await connector.executeQuery("SELECT id FROM big_table");

    // Assert
    expect(result.rows).toHaveLength(MAX_RESULT_ROWS);
    expect(result.rowCount).toBe(MAX_RESULT_ROWS);
    expect(result.truncated).toBe(true);
  });

  it("executeQuery_resultUnderMaxRows_truncatedFlagIsFalse", async () => {
    // Arrange
    const rows = Array.from({ length: MAX_RESULT_ROWS }, (_, i) => ({ id: i }));
    setupSuccessfulTransaction(rows, [{ name: "id" }]);

    // Act
    const result = await connector.executeQuery("SELECT id FROM table");

    // Assert
    expect(result.truncated).toBe(false);
    expect(result.rows).toHaveLength(MAX_RESULT_ROWS);
  });

  it("executeQuery_statementTimeout_throwsQueryTimeoutError", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN READ ONLY
      .mockResolvedValueOnce({}) // SET LOCAL statement_timeout
      .mockRejectedValueOnce(
        Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" })
      );

    // Act & Assert
    await expect(connector.executeQuery("SELECT pg_sleep(60)")).rejects.toBeInstanceOf(QueryTimeoutError);
  });

  it("executeQuery_statementTimeout_releasesClient", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "57014" }))
      .mockResolvedValueOnce({}); // ROLLBACK

    // Act
    await connector.executeQuery("SELECT pg_sleep(60)").catch(() => undefined);

    // Assert — client must always be released
    expect(mockClient.release).toHaveBeenCalledOnce();
  });

  it("executeQuery_clientAcquireFails_throwsDatabaseConnectionError", async () => {
    // Arrange
    vi.mocked(mockPgPool.connect).mockRejectedValueOnce(new Error("pool exhausted"));

    // Act & Assert
    await expect(connector.executeQuery("SELECT 1")).rejects.toBeInstanceOf(DatabaseConnectionError);
  });

  it("executeQuery_rollsBackOnQueryError", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN READ ONLY
      .mockResolvedValueOnce({}) // SET LOCAL statement_timeout
      .mockRejectedValueOnce(new Error("syntax error"))
      .mockResolvedValueOnce({}); // ROLLBACK

    // Act
    await connector.executeQuery("INVALID SQL").catch(() => undefined);

    // Assert — ROLLBACK call is the 4th call
    const rollbackCall = mockClient.query.mock.calls[3] as [string];
    expect(rollbackCall[0]).toBe("ROLLBACK");
  });
});

// ── executeWrite ─────────────────────────────────────────────────────────────

describe("executeWrite", () => {
  it("executeWrite_validWrite_returnsQueryResult", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // SET statement_timeout
      .mockResolvedValueOnce({ rows: [], fields: [], rowCount: 1 }); // actual query

    // Act
    const result = await connector.executeWrite(
      "INSERT INTO customers (name) VALUES ($1)",
      ["Alice"]
    );

    // Assert
    expect(result).toBeDefined();
    expect(result.columns).toEqual([]);
    expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
  });

  it("executeWrite_withParams_passesParamsToQuery", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // SET statement_timeout
      .mockResolvedValueOnce({ rows: [], fields: [], rowCount: 1 });

    // Act
    await connector.executeWrite("INSERT INTO t (v) VALUES ($1)", ["x"]);

    // Assert — second call to client.query is the actual SQL
    const [actualSql, actualParams] = mockClient.query.mock.calls[1] as [string, unknown[]];
    expect(actualSql).toBe("INSERT INTO t (v) VALUES ($1)");
    expect(actualParams).toEqual(["x"]);
  });

  it("executeWrite_statementTimeout_throwsQueryTimeoutError", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // SET statement_timeout
      .mockRejectedValueOnce(
        Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" })
      );

    // Act & Assert
    await expect(
      connector.executeWrite("UPDATE customers SET name = $1", ["Bob"])
    ).rejects.toBeInstanceOf(QueryTimeoutError);
  });

  it("executeWrite_clientAcquireFails_throwsDatabaseConnectionError", async () => {
    // Arrange
    vi.mocked(mockPgPool.connect).mockRejectedValueOnce(new Error("pool exhausted"));

    // Act & Assert
    await expect(
      connector.executeWrite("INSERT INTO t VALUES (1)")
    ).rejects.toBeInstanceOf(DatabaseConnectionError);
  });

  it("executeWrite_queryError_alwaysReleasesClient", async () => {
    // Arrange
    mockClient.query
      .mockResolvedValueOnce({}) // SET statement_timeout
      .mockRejectedValueOnce(new Error("constraint violation"));

    // Act
    await connector.executeWrite("INSERT INTO t VALUES (1)").catch(() => undefined);

    // Assert — client must always be released even on failure
    expect(mockClient.release).toHaveBeenCalledOnce();
  });
});

// ── isHealthy ─────────────────────────────────────────────────────────────────

describe("isHealthy", () => {
  it("isHealthy_poolHealthy_returnsTrue", async () => {
    // Arrange — healthCheck already returns true

    // Act & Assert
    await expect(connector.isHealthy()).resolves.toBe(true);
  });

  it("isHealthy_poolUnhealthy_returnsFalse", async () => {
    // Arrange
    vi.mocked(mockPool.healthCheck).mockResolvedValueOnce(false);

    // Act & Assert
    await expect(connector.isHealthy()).resolves.toBe(false);
  });
});
