// src/transport/__tests__/sse-adapter.test.ts

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import type { ApiKeyAuth } from "../../infrastructure/auth/api-key-auth";
import type { Logger } from "pino";
import { AuthenticationError } from "../../domain/models/tool-error.model";
import {
  API_KEY_HEADER,
  HEALTH_ENDPOINT_PATH,
  MESSAGES_ENDPOINT_PATH,
  SSE_ENDPOINT_PATH,
} from "../../config/constants";

// ── SDK mock ──────────────────────────────────────────────────────────────────
// SSEServerTransport must be mocked so it does not open a real SSE stream,
// which would hold the HTTP connection open indefinitely in tests.

const mockSseTransportInstance = {
  sessionId: "mock-session",
  onclose: undefined as (() => void) | undefined,
  onerror: undefined as ((e: Error) => void) | undefined,
  handlePostMessage: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
};

vi.mock("@modelcontextprotocol/sdk/server/sse.js", () => ({
  SSEServerTransport: vi.fn(() => mockSseTransportInstance),
}));

// ── Import after mocks ────────────────────────────────────────────────────────

import { createSseApp } from "../sse-adapter";

// ── Test helpers ──────────────────────────────────────────────────────────────

function makeMockConnector(): IDatabaseConnector {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    listTables: vi.fn(),
    describeTable: vi.fn(),
    executeQuery: vi.fn(),
    executeWrite: vi.fn(),
    isHealthy: vi.fn().mockResolvedValue(true),
  };
}

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
} as unknown as Logger;

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let mockAuth: ApiKeyAuth;
let mockMcpServer: { connect: ReturnType<typeof vi.fn> };
let server: Server;
let baseUrl: string;

beforeEach(() => {
  vi.clearAllMocks();

  connector = makeMockConnector();
  mockAuth = { validate: vi.fn() } as unknown as ApiKeyAuth;
  mockMcpServer = { connect: vi.fn().mockResolvedValue(undefined) };

  const app = createSseApp(
    mockMcpServer as never,
    mockAuth,
    connector,
    mockLogger
  );
  server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://localhost:${port}`;
});

afterEach(() => {
  // closeAllConnections ensures any lingering SSE connections don't block close()
  server.closeAllConnections?.();
  server.close();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("createSseApp — health endpoint", () => {
  it("GET_health_databaseHealthy_returns200", async () => {
    // Act
    const response = await fetch(`${baseUrl}${HEALTH_ENDPOINT_PATH}`);
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
  });
});

describe("createSseApp — SSE endpoint auth", () => {
  it("GET_sse_noApiKey_returns401", async () => {
    // Arrange — auth.validate throws on missing key
    vi.mocked(mockAuth.validate).mockImplementation(() => {
      throw new AuthenticationError("API key is missing");
    });

    // Act
    const response = await fetch(`${baseUrl}${SSE_ENDPOINT_PATH}`);
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(401);
    expect(body.error).toBe("API key is missing");
  });

  it("GET_sse_invalidApiKey_returns401", async () => {
    // Arrange
    vi.mocked(mockAuth.validate).mockImplementation(() => {
      throw new AuthenticationError("Invalid API key");
    });

    // Act
    const response = await fetch(`${baseUrl}${SSE_ENDPOINT_PATH}`, {
      headers: { [API_KEY_HEADER]: "wrong-key" },
    });
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(401);
    expect(body.error).toBe("Invalid API key");
  });

  it("GET_sse_validApiKey_callsMcpServerConnect", async () => {
    // Arrange — auth.validate does not throw (default mock)
    // Use AbortController to cancel the SSE stream after connect is called
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300);

    // Act — the GET will hang (SSE) so we abort after connect is verified
    try {
      await fetch(`${baseUrl}${SSE_ENDPOINT_PATH}`, {
        headers: { [API_KEY_HEADER]: "valid-key" },
        signal: controller.signal,
      });
    } catch {
      // AbortError is expected — the SSE stream was opened but we cancelled it
    } finally {
      clearTimeout(timeoutId);
    }

    // Assert
    expect(mockMcpServer.connect).toHaveBeenCalledWith(mockSseTransportInstance);
  });
});

describe("createSseApp — messages endpoint", () => {
  it("POST_messages_unknownSession_returns404", async () => {
    // Act
    const response = await fetch(
      `${baseUrl}${MESSAGES_ENDPOINT_PATH}?sessionId=nonexistent`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
    );
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(404);
    expect(body.error).toBe("Session not found");
  });

  it("POST_messages_noSessionId_returns404", async () => {
    // Act
    const response = await fetch(
      `${baseUrl}${MESSAGES_ENDPOINT_PATH}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
    );
    await response.json();

    // Assert
    expect(response.status).toBe(404);
  });
});
