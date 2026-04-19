// src/application/tools/__tests__/execute.tool.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import { ExecuteTool } from "../execute.tool";
import { IDatabaseConnector } from "../../../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../../../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../../../domain/interfaces/rate-limiter.interface";
import { DatabaseConnectionError } from "../../../domain/models/tool-error.model";
import { ToolContext, ValidationResult } from "../../../types/mcp.types";
import {
  TOOL_ERROR_RATE_LIMIT,
  TOOL_ERROR_WRITE_DISABLED,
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
    isReadOnly: vi.fn().mockReturnValue(false),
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

const testContext: ToolContext = { clientId: "test-client", requestId: "req-004" };

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let validator: IQueryValidator;
let rateLimiter: IRateLimiter;

beforeEach(() => {
  vi.clearAllMocks();
  connector = makeMockConnector();
  validator = makeMockValidator();
  rateLimiter = makeMockRateLimiter();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ExecuteTool.handle", () => {
  it("handle_allowWriteFalse_returnsWriteDisabledError", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, false);

    // Act
    const result = await tool.handle({ sql: "INSERT INTO t VALUES (1)" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_WRITE_DISABLED);
    expect(connector.executeWrite).not.toHaveBeenCalled();
  });

  it("handle_allowWriteTrue_executesAndReturnsSuccess", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, true);
    vi.mocked(connector.executeWrite).mockResolvedValueOnce({
      columns: [],
      rows: [],
      rowCount: 1,
      truncated: false,
      executionTimeMs: 8,
    });

    // Act
    const result = await tool.handle({ sql: "INSERT INTO customers (name) VALUES ($1)", params: ["Alice"] }, testContext);

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain("Executed successfully");
    expect(result.content[0].text).toContain("1 row(s) affected");
  });

  it("handle_allowWriteTrue_withParams_passesParamsToConnector", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, true);
    vi.mocked(connector.executeWrite).mockResolvedValueOnce({
      columns: [],
      rows: [],
      rowCount: 2,
      truncated: false,
      executionTimeMs: 5,
    });

    // Act
    await tool.handle({ sql: "UPDATE t SET v = $1 WHERE id = $2", params: ["x", 1] }, testContext);

    // Assert
    expect(connector.executeWrite).toHaveBeenCalledWith(
      "UPDATE t SET v = $1 WHERE id = $2",
      ["x", 1]
    );
  });

  it("handle_invalidSql_returnsValidationError", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, true);
    vi.mocked(validator.validate).mockReturnValueOnce({
      isValid: false,
      errors: ["SQL comments are not allowed"],
    });

    // Act
    const result = await tool.handle({ sql: "INSERT INTO t VALUES (1) -- comment" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("SQL comments");
    expect(connector.executeWrite).not.toHaveBeenCalled();
  });

  it("handle_rateLimitExceeded_returnsErrorResult", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, true);
    vi.mocked(rateLimiter.isAllowed).mockReturnValueOnce(false);

    // Act
    const result = await tool.handle({ sql: "INSERT INTO t VALUES (1)" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TOOL_ERROR_RATE_LIMIT);
    expect(connector.executeWrite).not.toHaveBeenCalled();
  });

  it("handle_connectionError_returnsErrorResult", async () => {
    // Arrange
    const tool = new ExecuteTool(connector, validator, rateLimiter, mockLogger, true);
    vi.mocked(connector.executeWrite).mockRejectedValueOnce(
      new DatabaseConnectionError("connection refused")
    );

    // Act
    const result = await tool.handle({ sql: "INSERT INTO t VALUES (1)" }, testContext);

    // Assert
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("connection refused");
  });
});
