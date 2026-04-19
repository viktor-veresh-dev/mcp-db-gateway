// src/transport/mcp-server.ts

/**
 * Bootstraps the MCP server and manages its transport lifecycle.
 * Supports two transport modes:
 *   - stdio  — for use by LLM clients that launch the server as a subprocess
 *   - SSE    — for remote/web clients that connect over HTTP
 *
 * Pattern: Facade (hides SDK wiring and transport selection behind a clean API)
 */

import type { Server as HttpServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Logger } from "pino";
import { IDatabaseConnector } from "../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../domain/interfaces/rate-limiter.interface";
import { ApiKeyAuth } from "../infrastructure/auth/api-key-auth";
import { EnvironmentConfig } from "../config/environment";
import { SERVER_NAME, SERVER_VERSION } from "../config/constants";
import { registerTools } from "../application/tool-registry";
import { createSseApp } from "./sse-adapter";

// ── McpDatabaseServer ─────────────────────────────────────────────────────────

/**
 * Owns the MCP server instance and provides methods to start it on either
 * the stdio or SSE transport. Also handles graceful shutdown.
 *
 * @example
 * ```ts
 * const server = new McpDatabaseServer(connector, validator, limiter, auth, logger, config);
 * await server.startStdio();   // blocks until process is killed
 * // or
 * await server.startSse(3100);
 * // later:
 * await server.stop();
 * ```
 */
export class McpDatabaseServer {
  private readonly server: McpServer;
  private httpServer?: HttpServer;

  constructor(
    private readonly connector: IDatabaseConnector,
    private readonly validator: IQueryValidator,
    private readonly rateLimiter: IRateLimiter,
    private readonly auth: ApiKeyAuth,
    private readonly logger: Logger,
    private readonly config: EnvironmentConfig
  ) {
    this.server = this.buildServer();
  }

  /**
   * Returns the underlying `McpServer` instance.
   * Exposed for testing and for transport-layer introspection.
   */
  getServer(): McpServer {
    return this.server;
  }

  /**
   * Connects the MCP server to a `StdioServerTransport` and begins reading
   * from stdin / writing to stdout. Resolves once the connection is established;
   * the process stays alive until the parent closes stdin.
   *
   * @throws Any error thrown by `McpServer.connect()`.
   */
  async startStdio(): Promise<void> {
    const transport = new StdioServerTransport();
    transport.onerror = (error) => {
      this.logger.error({ err: error }, "Stdio transport error");
    };
    await this.server.connect(transport);
    this.logger.info("MCP server running on stdio transport");
  }

  /**
   * Starts an Express HTTP server on `port` with SSE and health endpoints.
   * Resolves once the server is bound and listening.
   *
   * @param port - TCP port to listen on (bound to 0.0.0.0 for Docker compatibility).
   * @throws If the port is already in use or the server fails to bind.
   */
  async startSse(port: number): Promise<void> {
    const app = createSseApp(this.server, this.auth, this.connector, this.logger);
    await new Promise<void>((resolve, reject) => {
      this.httpServer = app.listen(port, "0.0.0.0", () => {
        this.logger.info({ port }, "MCP server running on SSE transport");
        resolve();
      });
      this.httpServer.on("error", reject);
    });
  }

  /**
   * Graceful shutdown: closes the HTTP server (if running) then drains the
   * database connection pool. Safe to call when stdio transport is in use —
   * `httpServer` will be undefined and only the pool is shut down.
   *
   * @throws If closing the HTTP server or disconnecting the pool fails.
   */
  async stop(): Promise<void> {
    if (this.httpServer) {
      await new Promise<void>((resolve, reject) => {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        // Non-null assertion is safe: httpServer existence is checked on the line above.
        this.httpServer!.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }
    await this.connector.disconnect();
    this.logger.info("MCP server stopped");
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private buildServer(): McpServer {
    const mcpServer = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
    registerTools(
      mcpServer,
      this.connector,
      this.validator,
      this.rateLimiter,
      this.logger,
      this.config.ALLOW_WRITE
    );
    return mcpServer;
  }
}
