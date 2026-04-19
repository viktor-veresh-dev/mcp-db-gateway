// src/infrastructure/health/health-router.ts

/**
 * Express router for the /health endpoint.
 * Reports overall service health including database connectivity.
 * Used by Docker health checks and monitoring systems.
 *
 * Pattern: Factory function (returns a configured Router)
 */

import { Router } from "express";
import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";

// ── createHealthRouter ────────────────────────────────────────────────────────

/**
 * Builds an Express Router that handles `GET /`.
 * Mount it at `HEALTH_ENDPOINT_PATH` in the parent Express app.
 *
 * Response shape:
 * ```json
 * { "status": "ok"|"degraded"|"error", "uptime": 42.1, "database": "connected"|"disconnected"|"error", "timestamp": "..." }
 * ```
 *
 * HTTP status:
 * - 200 when the database is healthy
 * - 503 when the database is unreachable or the health check throws
 *
 * @param connector - Used to call `isHealthy()` on each request.
 * @param logger    - Errors during the health check are logged at ERROR level.
 */
export function createHealthRouter(
  connector: IDatabaseConnector,
  logger: Logger
): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    try {
      const isDatabaseHealthy = await connector.isHealthy();
      res.status(isDatabaseHealthy ? 200 : 503).json({
        status: isDatabaseHealthy ? "ok" : "degraded",
        uptime: process.uptime(),
        database: isDatabaseHealthy ? "connected" : "disconnected",
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      logger.error({ err: error }, "Health check failed");
      res.status(503).json({
        status: "error",
        uptime: process.uptime(),
        database: "error",
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
