// src/application/tools/__tests__/query.tool.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryTool } from "../query.tool";
import { IDatabaseConnector } from "../../../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../../../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../../../domain/interfaces/rate-limiter.interface";
import { QueryTimeoutError } from "../../../domain/models/tool-error.model";
import { ToolContext, ValidationResult } from "../../../types/mcp.types";
import {
  TOOL_ERROR_RATE_LIMIT,
  TOOL_ERROR_READ_ONLY_REQUIRED,
} from "../../../config/constants";
import type { Logger } from "pino";

// ── Mocks ─────────────────────────────────────────────────────────────────────

function makeMockConnector(): IDatabaseConnector {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    listTables: vi.fn(),
    describeTable: vi.fn(),
    executeQuery: vi.fn(),
    executeWrite: vi.fn(),
    isHealthy: vi.fn(),
  };
}

function makeMockValidator(): IQueryValidator {
  return {
    validate: vi.fn().mockReturnValue({ isValid: true, errors: [] } satisfies ValidationResult),
    isReadOnly: vi.fn().mockReturnValue(true),
  };
}

function makeMockRateLimiter(): IRateLimiter {
  return {
    isAllowed: vi.fn().mockReturnValue(true),
    getRemainingRequests: vi.fn().mockReturnValue(30),
    reset: vi.fn(),
  };
}

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
} as unknown as Logger;

const testContext: ToolContext = { clientId: "test-client", requestId: "req-003" };

/** Builds a minimal QueryResult for mock responses. */
function makeQueryResult(rows: Record<string, unknown>[], columns: string[]) {
  return {
    columns,
    rows,
    rowCount: rows.length,
    truncated: false,
    executionTimeMs: 10,
  };
}

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let validator: IQueryValidator;
let rateLimiter: IRateLimiter;
let tool: QueryTool;

beforeEach(() => {
  vi.clearAllMocks();
  connector = makeMockConnector();
  validator = makeMockValidator();
  rateLimiter = makeMockRateLimiter();
  tool = new QueryTool(connector, validator, rateLimiter, mockLogger);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("QueryTool.handle", () => {
  it("handle_validSelect_returnsFormattedResults", async () => {
    // Arrange
    vi.mocked(connector.executeQuery).mockResolvedValueOnce(
      makeQueryResult([{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }], ["id", "name"])
    );

    // Act
    const result = await tool.handle({ sql: "SELECT id, name FROM customers" }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    const text = result.content[0].text;
    expect(text).toContain("id");
    expect(text).toContain("name");
    expect(text).toContain("Alice");
    expect(text).toContain("Bob");
    expect(text).toContain("Rows: 2");
  });

  it("handle_validSelect_withParams_passesParamsToConnector", async () => {
    // Arrange
    vi.mocked(connector.executeQuery).mockResolvedValueOnce(
      makeQueryResult([{ id: 1 }], ["id"])
    );

    // Act
    await tool.handle({ sql: "SELECT id FROM customers WHERE id = $1", params: [1] }, testContext);

    // Assert
    expect(connector.executeQuery).toHaveBeenCalledWith(
      "SELECT id FROM customers WHERE id = $1",
      [1]
    );
  });

  it("handle_blockedSql_returnsValidationError", async () => {
    // Arrange
    vi.mocked(validator.validate).mockReturnValueOnce({
      isValid: false,
      errors: ["SQL keyword is not permitted: DROP"],
    });

    // Act
    const result = await tool.handle({ sql: "DROP TABLE customers" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("DROP");
    expect(connector.executeQuery).not.toHaveBeenCalled();
  });

  it("handle_nonReadOnlySql_returnsReadOnlyError", async () => {
    // Arrange — validate passes but isReadOnly fails
    vi.mocked(validator.isReadOnly).mockReturnValueOnce(false);

    // Act
    const result = await tool.handle({ sql: "INSERT INTO t VALUES (1)" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_READ_ONLY_REQUIRED);
    expect(connector.executeQuery).not.toHaveBeenCalled();
  });

  it("handle_rateLimitExceeded_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(rateLimiter.isAllowed).mockReturnValueOnce(false);

    // Act
    const result = await tool.handle({ sql: "SELECT 1" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_RATE_LIMIT);
    expect(connector.executeQuery).not.toHaveBeenCalled();
  });

  it("handle_queryTimeout_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(connector.executeQuery).mockRejectedValueOnce(
      new QueryTimeoutError("Query timed out after 15000ms")
    );

    // Act
    const result = await tool.handle({ sql: "SELECT pg_sleep(60)" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("timed out");
  });

  it("handle_truncatedResults_includesTruncationNote", async () => {
    // Arrange
    vi.mocked(connector.executeQuery).mockResolvedValueOnce({
      columns: ["id"],
      rows: [{ id: 1 }],
      rowCount: 1,
      truncated: true,
      executionTimeMs: 5,
    });

    // Act
    const result = await tool.handle({ sql: "SELECT id FROM big_table" }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("truncated");
  });

  it("handle_emptyResultSet_returnsNoRowsMessage", async () => {
    // Arrange
    vi.mocked(connector.executeQuery).mockResolvedValueOnce(
      makeQueryResult([], ["id", "name"])
    );

    // Act
    const result = await tool.handle({ sql: "SELECT id, name FROM customers WHERE 1=0" }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("No rows returned");
  });
});
