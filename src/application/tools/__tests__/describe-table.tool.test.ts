// src/application/tools/__tests__/describe-table.tool.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import { DescribeTableTool } from "../describe-table.tool";
import { IDatabaseConnector } from "../../../domain/interfaces/database-connector.interface";
import { IRateLimiter } from "../../../domain/interfaces/rate-limiter.interface";
import { DatabaseConnectionError, ValidationError } from "../../../domain/models/tool-error.model";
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

const testContext: ToolContext = { clientId: "test-client", requestId: "req-002" };

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let rateLimiter: IRateLimiter;
let tool: DescribeTableTool;

beforeEach(() => {
  vi.clearAllMocks();
  connector = makeMockConnector();
  rateLimiter = makeMockRateLimiter();
  tool = new DescribeTableTool(connector, rateLimiter, mockLogger);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DescribeTableTool.handle", () => {
  it("handle_validTable_returnsColumnMetadata", async () => {
    // Arrange
    vi.mocked(connector.describeTable).mockResolvedValueOnce([
      {
        columnName: "id",
        dataType: "integer",
        isNullable: false,
        defaultValue: "nextval('customers_id_seq'::regclass)",
        isPrimaryKey: true,
        isForeignKey: false,
        foreignKeyReference: null,
      },
      {
        columnName: "email",
        dataType: "character varying",
        isNullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: false,
        foreignKeyReference: null,
      },
    ]);

    // Act
    const result = await tool.handle({ table_name: "customers" }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    const text = result.content[0].text;
    expect(text).toContain("id");
    expect(text).toContain("integer");
    expect(text).toContain("email");
    expect(text).toContain("customers");
  });

  it("handle_foreignKeyColumn_showsReference", async () => {
    // Arrange
    vi.mocked(connector.describeTable).mockResolvedValueOnce([
      {
        columnName: "customer_id",
        dataType: "integer",
        isNullable: false,
        defaultValue: null,
        isPrimaryKey: false,
        isForeignKey: true,
        foreignKeyReference: "public.customers(id)",
      },
    ]);

    // Act
    const result = await tool.handle({ table_name: "orders" }, testContext);

    // Assert
    expect(result.content[0].text).toContain("public.customers(id)");
  });

  it("handle_tableNotFound_returnsNotFoundMessage", async () => {
    // Arrange
    vi.mocked(connector.describeTable).mockResolvedValueOnce([]);

    // Act
    const result = await tool.handle({ table_name: "nonexistent" }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("nonexistent");
    expect(result.content[0].text).toContain("not found");
  });

  it("handle_invalidTableName_returnsErrorResult", async () => {
    // Arrange — connector throws ValidationError for unsafe table name
    vi.mocked(connector.describeTable).mockRejectedValueOnce(
      new ValidationError("Table name 'bad-name' is invalid")
    );

    // Act
    const result = await tool.handle({ table_name: "bad-name" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("bad-name");
  });

  it("handle_rateLimitExceeded_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(rateLimiter.isAllowed).mockReturnValueOnce(false);

    // Act
    const result = await tool.handle({ table_name: "customers" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_RATE_LIMIT);
    expect(connector.describeTable).not.toHaveBeenCalled();
  });

  it("handle_connectionError_returnsErrorResult", async () => {
    // Arrange
    vi.mocked(connector.describeTable).mockRejectedValueOnce(
      new DatabaseConnectionError("pool exhausted")
    );

    // Act
    const result = await tool.handle({ table_name: "customers" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("pool exhausted");
  });
});
