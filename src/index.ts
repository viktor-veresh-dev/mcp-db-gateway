// src/index.ts

/**
 * Application entry point.
 * Loads configuration, wires all dependencies via constructor injection,
 * connects to the database, then starts the MCP server on the transport
 * selected by the CLI flag (--stdio or --sse).
 *
 * Graceful shutdown is triggered by SIGTERM and SIGINT.
 */

import "dotenv/config";
import { loadEnvironment } from "./config/environment";
import { createLogger } from "./config/logger";
import { ConnectionPool } from "./infrastructure/database/connection-pool";
import { PostgresConnector } from "./infrastructure/database/postgres-connector";
import { SqlValidator } from "./domain/validators/sql-validator";
import { SlidingWindowLimiter } from "./infrastructure/rate-limiting/sliding-window-limiter";
import { ApiKeyAuth } from "./infrastructure/auth/api-key-auth";
import { McpDatabaseServer } from "./transport/mcp-server";
import {
  CONNECTION_POOL_MAX,
  CONNECTION_POOL_MIN,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_MS,
  TRANSPORT_MODE_SSE,
} from "./config/constants";

async function main(): Promise<void> {
  // ── 1. Configuration ─────────────────────────────────────────────────────
  const config = loadEnvironment();
  const logger = createLogger(config.LOG_LEVEL, config.NODE_ENV === "development");
  logger.info(
    { port: config.PORT, nodeEnv: config.NODE_ENV, allowWrite: config.ALLOW_WRITE },
    "Starting mcp-db-gateway"
  );

  // ── 2. Infrastructure ────────────────────────────────────────────────────
  const pool = new ConnectionPool({
    connectionString: config.DATABASE_URL,
    min: CONNECTION_POOL_MIN,
    max: CONNECTION_POOL_MAX,
  });
  const connector = new PostgresConnector(pool, logger);

  // ── 3. Domain ────────────────────────────────────────────────────────────
  const validator = new SqlValidator();

  // When rate limiting is disabled, use an effectively unlimited cap so the
  // SlidingWindowLimiter always returns true without changing its interface.
  // Number.MAX_SAFE_INTEGER ensures `timestamps.length >= maxRequests` is never true.
  const rateLimitMax = config.RATE_LIMIT_ENABLED
    ? RATE_LIMIT_MAX_REQUESTS
    : Number.MAX_SAFE_INTEGER;
  const rateLimiter = new SlidingWindowLimiter(RATE_LIMIT_WINDOW_MS, rateLimitMax);
  const auth = new ApiKeyAuth(config.API_KEY);

  // ── 4. Database connection (fail fast) ───────────────────────────────────
  await connector.connect();

  // ── 5. Transport ─────────────────────────────────────────────────────────
  const server = new McpDatabaseServer(
    connector,
    validator,
    rateLimiter,
    auth,
    logger,
    config
  );

  // ── 6. Graceful shutdown ─────────────────────────────────────────────────
  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, "Received signal — starting graceful shutdown");
    try {
      await server.stop();
    } catch (error) {
      logger.error({ err: error }, "Error during graceful shutdown");
    }
    process.exit(0);
  };

  process.on("SIGTERM", () => { shutdown("SIGTERM").catch(() => process.exit(1)); });
  process.on("SIGINT",  () => { shutdown("SIGINT").catch(() => process.exit(1)); });

  // ── 7. Start server ──────────────────────────────────────────────────────
  const isSse = process.argv.includes(TRANSPORT_MODE_SSE);
  if (isSse) {
    await server.startSse(config.PORT);
  } else {
    await server.startStdio();
  }
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console -- logger is not available when startup itself fails
  console.error("Fatal startup error:", error);
  process.exit(1);
});
