// src/infrastructure/health/__tests__/health-router.test.ts

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createHealthRouter } from "../health-router";
import type { IDatabaseConnector } from "../../../domain/interfaces/database-connector.interface";
import type { Logger } from "pino";
import { HEALTH_ENDPOINT_PATH } from "../../../config/constants";

// ── Helpers ───────────────────────────────────────────────────────────────────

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

/** Starts the health router on a random port and returns the URL + server. */
function startTestServer(connector: IDatabaseConnector): { url: string; server: Server } {
  const app = express();
  app.use(HEALTH_ENDPOINT_PATH, createHealthRouter(connector, mockLogger));
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  return { url: `http://localhost:${port}${HEALTH_ENDPOINT_PATH}`, server };
}

// ── Test setup ────────────────────────────────────────────────────────────────

let connector: IDatabaseConnector;
let server: Server;
let url: string;

beforeEach(() => {
  vi.clearAllMocks();
  connector = makeMockConnector();
  ({ url, server } = startTestServer(connector));
});

afterEach(() => {
  server.close();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("createHealthRouter", () => {
  it("GET_databaseHealthy_returns200WithOkStatus", async () => {
    // Arrange — isHealthy already returns true

    // Act
    const response = await fetch(url);
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(typeof body.uptime).toBe("number");
    expect(typeof body.timestamp).toBe("string");
  });

  it("GET_databaseUnhealthy_returns503WithDegradedStatus", async () => {
    // Arrange
    vi.mocked(connector.isHealthy).mockResolvedValueOnce(false);

    // Act
    const response = await fetch(url);
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("disconnected");
  });

  it("GET_isHealthyThrows_returns503WithErrorStatus", async () => {
    // Arrange
    vi.mocked(connector.isHealthy).mockRejectedValueOnce(new Error("pool exhausted"));

    // Act
    const response = await fetch(url);
    const body = await response.json() as Record<string, unknown>;

    // Assert
    expect(response.status).toBe(503);
    expect(body.status).toBe("error");
    expect(body.database).toBe("error");
    expect(mockLogger.error).toHaveBeenCalledOnce();
  });
});
