// src/transport/sse-adapter.ts

/**
 * Builds an Express Application configured for MCP-over-SSE transport.
 * Exposes three routes:
 *   GET  /sse      — opens a persistent SSE stream after API key validation
 *   POST /messages — receives JSON-RPC messages from the client and routes
 *                    them to the correct SSE session by ?sessionId query param
 *   GET  /health   — health check delegated to createHealthRouter
 *
 * Pattern: Factory function / Adapter (wraps SSEServerTransport into Express)
 *
 * Security: API key is validated on every GET /sse connection.
 *           POST /messages does NOT re-validate auth — the client must have
 *           established a session via GET /sse first.
 *
 * [DEBT-003] No CORS configuration — not safe for cross-origin browser clients.
 */

import express from "express";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Logger } from "pino";
import { ApiKeyAuth } from "../infrastructure/auth/api-key-auth";
import { IDatabaseConnector } from "../domain/interfaces/database-connector.interface";
import { createHealthRouter } from "../infrastructure/health/health-router";
import {
  API_KEY_HEADER,
  HEALTH_ENDPOINT_PATH,
  MESSAGES_ENDPOINT_PATH,
  SSE_ENDPOINT_PATH,
} from "../config/constants";

// ── createSseApp ──────────────────────────────────────────────────────────────

/**
 * Creates and returns an Express application wired for MCP-over-SSE transport.
 * Call `app.listen(port)` to start serving.
 *
 * One `SSEServerTransport` is created per client connection and stored in an
 * in-process Map keyed by session ID. Transports are removed when the SSE
 * connection closes.
 *
 * @param mcpServer - The fully configured MCP server to connect transports to.
 * @param auth      - Used to validate the API key on each new SSE connection.
 * @param connector - Passed to the health router for database liveness checks.
 * @param logger    - Pino logger for connection lifecycle events.
 */
export function createSseApp(
  mcpServer: McpServer,
  auth: ApiKeyAuth,
  connector: IDatabaseConnector,
  logger: Logger
): express.Application {
  const app = express();
  const transports = new Map<string, SSEServerTransport>();

  app.use(express.json());
  app.use(HEALTH_ENDPOINT_PATH, createHealthRouter(connector, logger));

  // ── GET /sse — open SSE stream ─────────────────────────────────────────────
  app.get(SSE_ENDPOINT_PATH, async (req, res) => {
    try {
      auth.validate(req.headers[API_KEY_HEADER] as string | undefined);
    } catch (error) {
      logger.warn({ err: error }, "SSE connection rejected — auth failed");
      res.status(401).json({ error: (error as Error).message });
      return;
    }

    const transport = new SSEServerTransport(MESSAGES_ENDPOINT_PATH, res);
    const sessionId = transport.sessionId;
    transports.set(sessionId, transport);

    transport.onclose = () => {
      transports.delete(sessionId);
      logger.debug({ sessionId }, "SSE session closed");
    };

    transport.onerror = (error) => {
      logger.error({ err: error, sessionId }, "SSE transport error");
    };

    logger.info({ sessionId }, "SSE session opened");

    try {
      await mcpServer.connect(transport);
    } catch (error) {
      logger.error({ err: error, sessionId }, "Failed to connect MCP server to SSE transport");
      transports.delete(sessionId);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  // ── POST /messages — route JSON-RPC message to session ────────────────────
  app.post(MESSAGES_ENDPOINT_PATH, async (req, res) => {
    const sessionId = req.query["sessionId"] as string | undefined;
    const transport = sessionId ? transports.get(sessionId) : undefined;

    if (!transport) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    try {
      await transport.handlePostMessage(req, res);
    } catch (error) {
      logger.error({ err: error, sessionId }, "Failed to handle POST message");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  return app;
}
