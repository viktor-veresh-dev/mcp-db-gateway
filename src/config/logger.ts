// src/config/logger.ts

/**
 * Pino logger factory.
 * Creates a structured JSON logger with ISO timestamps.
 * In development (when NODE_ENV is not "production"), the logger is configured
 * to emit human-readable output via pino-pretty when the TTY supports it.
 *
 * Pattern: Factory
 */

import pino, { Logger, LoggerOptions } from "pino";
import { DEFAULT_LOG_LEVEL, SERVER_NAME } from "./constants";

// ── Factory ───────────────────────────────────────────────────────────────────

/**
 * Creates and returns a configured Pino logger instance.
 *
 * @param level   - Minimum log level to emit (default: "info").
 * @param isDev   - When `true`, enables pino-pretty formatting for readability.
 * @returns A Pino `Logger` scoped to the server name.
 *
 * @example
 * ```ts
 * const logger = createLogger("debug", true);
 * logger.info({ requestId: "abc" }, "Request received");
 * ```
 */
export function createLogger(
  level: string = DEFAULT_LOG_LEVEL,
  isDev: boolean = false
): Logger {
  const options: LoggerOptions = {
    name: SERVER_NAME,
    level,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label: string) {
        return { level: label };
      },
    },
  };

  if (isDev) {
    options.transport = {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname",
      },
    };
  }

  return pino(options);
}
