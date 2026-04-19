// src/application/tools/__tests__/list-tables.tool.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import { ListTablesTool } from "../list-tables.tool";
import { IDatabaseConnector } from "../../../domain/interfaces/database-connector.interface";
import { IRateLimiter } from "../../../domain/interfaces/rate-limiter.interface";
import { DatabaseConnectionError } from "../../../domain/models/tool-error.model";
import { ToolContext } from "../../../types/mcp.types";
import { TOOL_ERROR_RATE_LIMIT } from "../../../config/constants";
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

const testContext: ToolContext = { clientId: "test-client", requestId: "req-001" };

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let rateLimiter: IRateLimiter;
let tool: ListTablesTool;

beforeEach(() => {
  vi.clearAllMocks();
  connector = makeMockConnector();
  rateLimiter = makeMockRateLimiter();
  tool = new ListTablesTool(connector, rateLimiter, mockLogger);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ListTablesTool.handle", () => {
  it("handle_tablesExist_returnsFormattedMarkdownTable", async () => {
    // Arrange
    vi.mocked(connector.listTables).mockResolvedValueOnce([
      { tableName: "customers", schemaName: "public", rowCount: 150, columnCount: 5 },
      { tableName: "orders",    schemaName: "public", rowCount: 320, columnCount: 7 },
    ]);

    // Act
    const result = await tool.handle(testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("customers");
    expect(result.content[0].text).toContain("orders");
    expect(result.content[0].text).toContain("150");
    expect(result.content[0].text).toContain("| Table | Schema | Rows | Columns |");
  });

  it("handle_emptyDatabase_returnsNoTablesMessage", async () => {
    // Arrange
    vi.mocked(connector.listTables).mockResolvedValueOnce([]);

    // Act
    const result = await tool.handle(testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("No tables found");
  });

  it("handle_nullRowCount_displaysNa", async () => {
    // Arrange
    vi.mocked(connector.listTables).mockResolvedValueOnce([
      { tableName: "fresh", schemaName: "public", rowCount: null, columnCount: 3 },
    ]);

    // Act
    const result = await tool.handle(testContext);

    // Assert
    expect(result.content[0].text).toContain("N/A");
  });

  it("handle_rateLimitExceeded_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(rateLimiter.isAllowed).mockReturnValueOnce(false);

    // Act
    const result = await tool.handle(testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_RATE_LIMIT);
    expect(connector.listTables).not.toHaveBeenCalled();
  });

  it("handle_connectionError_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(connector.listTables).mockRejectedValueOnce(
      new DatabaseConnectionError("connection refused")
    );

    // Act
    const result = await tool.handle(testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("connection refused");
  });
});
