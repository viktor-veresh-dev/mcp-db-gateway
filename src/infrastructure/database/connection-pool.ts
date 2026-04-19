// src/infrastructure/database/connection-pool.ts

/**
 * Thin wrapper around a `pg.Pool` instance.
 * Centralises pool construction, error containment, health-checking, and shutdown.
 * Consumers obtain the raw Pool via `getPool()` to run queries.
 *
 * Pattern: Facade
 */

import { Pool, PoolClient, PoolConfig } from "pg";

// ── Module constants ──────────────────────────────────────────────────────────

const SQL_HEALTH_CHECK = "SELECT 1";

// ── ConnectionPool ────────────────────────────────────────────────────────────

/**
 * Manages the lifecycle of a `pg.Pool` for the mcp-db-gateway.
 *
 * Pool-level errors (e.g. an idle client whose TCP connection was silently
 * dropped) are captured internally rather than being re-thrown — Node.js would
 * otherwise crash on an unhandled 'error' event. These errors surface on the
 * next call to `healthCheck()`.
 *
 * @example
 * ```ts
 * const pool = new ConnectionPool({ connectionString: process.env.DATABASE_URL, max: 10 });
 * const isUp = await pool.healthCheck();
 * ```
 */
export class ConnectionPool {
  private readonly pool: Pool;
  private lastPoolError: Error | null = null;

  /**
   * @param config - Standard `pg.PoolConfig`. Use `connectionString` for DATABASE_URL.
   *                 Pool size defaults (min/max) should come from `constants.ts`.
   */
  constructor(config: PoolConfig) {
    this.pool = new Pool(config);

    // Prevent unhandled 'error' event from crashing the process.
    // Errors are stored and surfaced on the next healthCheck().
    this.pool.on("error", (err: Error, _client: PoolClient) => {
      this.lastPoolError = err;
    });
  }

  /**
   * Returns the underlying `pg.Pool` for direct query execution.
   * Do not call `pool.end()` directly — use `shutdown()` instead.
   */
  getPool(): Pool {
    return this.pool;
  }

  /**
   * Verifies connectivity by executing `SELECT 1`.
   * Clears any stored pool error on success.
   *
   * @returns `true` if the database responded; `false` on any failure.
   */
  async healthCheck(): Promise<boolean> {
    if (this.lastPoolError !== null) {
      this.lastPoolError = null;
      return false;
    }

    try {
      await this.pool.query(SQL_HEALTH_CHECK);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Drains and closes all pool connections.
   * Safe to call multiple times — subsequent calls are no-ops (pg handles idempotency).
   */
  async shutdown(): Promise<void> {
    await this.pool.end();
  }
}
