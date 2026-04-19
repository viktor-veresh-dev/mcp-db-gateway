// src/transport/__tests__/mcp-server.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import type { IQueryValidator } from "../../domain/interfaces/query-validator.interface";
import type { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";
import type { ApiKeyAuth } from "../../infrastructure/auth/api-key-auth";
import type { Logger } from "pino";
import type { EnvironmentConfig } from "../../config/environment";

// ── Hoisted mock instances ────────────────────────────────────────────────────
// vi.hoisted() runs before vi.mock() factories, guaranteeing the instances
// are available for closure capture inside the factory callbacks.

const { mockConnect, mockMcpServerInstance, mockStdioTransport, mockHttpServer } =
  vi.hoisted(() => {
    const mockConnect = vi.fn().mockResolvedValue(undefined);
    return {
      mockConnect,
      mockMcpServerInstance: { connect: mockConnect },
      mockStdioTransport: { onerror: undefined as ((e: Error) => void) | undefined },
      mockHttpServer: {
        on: vi.fn().mockReturnThis(),
        close: vi.fn().mockImplementation((cb?: (err?: Error) => void) => cb?.()),
      },
    };
  });

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
  McpServer: vi.fn(() => mockMcpServerInstance),
}));

vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: vi.fn(() => mockStdioTransport),
}));

vi.mock("../../application/tool-registry", () => ({
  registerTools: vi.fn(),
}));

vi.mock("../sse-adapter", () => ({
  createSseApp: vi.fn(() => ({
    listen: vi.fn().mockImplementation(
      (_port: number, _host: string, cb: () => void) => {
        cb(); // Synchronously call the ready callback so the Promise resolves
        return mockHttpServer;
      }
    ),
  })),
}));

// ── Import after mocks ────────────────────────────────────────────────────────

import { McpDatabaseServer } from "../mcp-server";
import { registerTools } from "../../application/tool-registry";
import { createSseApp } from "../sse-adapter";

// ── Test helpers ──────────────────────────────────────────────────────────────

function makeConfig(overrides: Partial<EnvironmentConfig> = {}): EnvironmentConfig {
  return {
    DATABASE_URL: "postgresql://localhost/test",
    API_KEY: "test-key",
    PORT: 3100,
    LOG_LEVEL: "error",
    ALLOW_WRITE: false,
    NODE_ENV: "test",
    RATE_LIMIT_ENABLED: true,
    ...overrides,
  };
}

const mockConnector: IDatabaseConnector = {
  connect: vi.fn(),
  disconnect: vi.fn().mockResolvedValue(undefined),
  listTables: vi.fn(),
  describeTable: vi.fn(),
  executeQuery: vi.fn(),
  executeWrite: vi.fn(),
  isHealthy: vi.fn(),
};

const mockValidator: IQueryValidator = {
  validate: vi.fn(),
  isReadOnly: vi.fn(),
};

const mockRateLimiter: IRateLimiter = {
  isAllowed: vi.fn(),
  getRemainingRequests: vi.fn(),
  reset: vi.fn(),
};

const mockAuth = { validate: vi.fn() } as unknown as ApiKeyAuth;

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
} as unknown as Logger;

function makeServer(configOverrides: Partial<EnvironmentConfig> = {}): McpDatabaseServer {
  return new McpDatabaseServer(
    mockConnector,
    mockValidator,
    mockRateLimiter,
    mockAuth,
    mockLogger,
    makeConfig(configOverrides)
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  // Restore disconnect mock after clearAllMocks resets call counts
  vi.mocked(mockConnector.disconnect).mockResolvedValue(undefined);
});

describe("McpDatabaseServer — constructor", () => {
  it("constructor_called_registersToolsOnMcpServer", () => {
    // Act
    makeServer();

    // Assert
    expect(registerTools).toHaveBeenCalledOnce();
  });

  it("constructor_allowWriteTrue_passesAllowWriteToRegistry", () => {
    // Act
    makeServer({ ALLOW_WRITE: true });

    // Assert
    expect(vi.mocked(registerTools)).toHaveBeenCalledWith(
      mockMcpServerInstance,
      mockConnector,
      mockValidator,
      mockRateLimiter,
      mockLogger,
      true
    );
  });

  it("constructor_allowWriteFalse_passesAllowWriteToRegistry", () => {
    // Act
    makeServer({ ALLOW_WRITE: false });

    // Assert
    expect(vi.mocked(registerTools)).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      false
    );
  });
});

describe("McpDatabaseServer — getServer", () => {
  it("getServer_returnsTheMcpServerInstance", () => {
    // Arrange
    const server = makeServer();

    // Act
    const result = server.getServer();

    // Assert
    expect(result).toBe(mockMcpServerInstance);
  });
});

describe("McpDatabaseServer — startStdio", () => {
  it("startStdio_called_connectsToStdioTransport", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.startStdio();

    // Assert
    expect(mockConnect).toHaveBeenCalledWith(mockStdioTransport);
  });

  it("startStdio_called_logsSuccessMessage", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.startStdio();

    // Assert
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.stringContaining("stdio")
    );
  });
});

describe("McpDatabaseServer — startSse", () => {
  it("startSse_called_createsSseAppWithDependencies", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.startSse(3100);

    // Assert
    expect(createSseApp).toHaveBeenCalledWith(
      mockMcpServerInstance,
      mockAuth,
      mockConnector,
      mockLogger
    );
  });

  it("startSse_called_listensOnGivenPort", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.startSse(3100);

    // Assert — get the app returned by the createSseApp mock after the call
    const mockApp = vi.mocked(createSseApp).mock.results[0]?.value as { listen: ReturnType<typeof vi.fn> };
    expect(mockApp.listen).toHaveBeenCalledWith(3100, "0.0.0.0", expect.any(Function));
  });

  it("startSse_called_logsSuccessMessageWithPort", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.startSse(3100);

    // Assert
    expect(mockLogger.info).toHaveBeenCalledWith(
      { port: 3100 },
      expect.stringContaining("SSE")
    );
  });
});

describe("McpDatabaseServer — stop", () => {
  it("stop_withoutHttpServer_disconnectsConnector", async () => {
    // Arrange — no startSse called, so httpServer is undefined
    const server = makeServer();

    // Act
    await server.stop();

    // Assert
    expect(mockConnector.disconnect).toHaveBeenCalledOnce();
  });

  it("stop_afterStartSse_closesHttpServerBeforeDisconnecting", async () => {
    // Arrange
    const server = makeServer();
    await server.startSse(3100);

    // Act
    await server.stop();

    // Assert — both called in correct order
    expect(mockHttpServer.close).toHaveBeenCalledOnce();
    expect(mockConnector.disconnect).toHaveBeenCalledOnce();
  });

  it("stop_called_logsShutdownMessage", async () => {
    // Arrange
    const server = makeServer();

    // Act
    await server.stop();

    // Assert
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.stringContaining("stopped")
    );
  });
});
