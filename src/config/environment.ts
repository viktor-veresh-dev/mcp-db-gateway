// src/config/environment.ts

/**
 * Typed environment variable loader.
 * Validates all required and optional configuration at startup using Zod.
 * Throws immediately if required variables are absent — fail-fast principle.
 */

import { z } from "zod";
import { DEFAULT_LOG_LEVEL, DEFAULT_PORT } from "./constants";

// ── Schema ────────────────────────────────────────────────────────────────────

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace"] as const;
const NODE_ENVS = ["development", "production", "test"] as const;

/**
 * Zod schema that describes and coerces all environment variables used by the
 * gateway. Booleans are represented as the strings "true"/"false" in the process
 * environment and transformed here.
 */
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  API_KEY: z.string().min(1, "API_KEY is required"),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(LOG_LEVELS).default(DEFAULT_LOG_LEVEL as (typeof LOG_LEVELS)[number]),
  ALLOW_WRITE: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  NODE_ENV: z.enum(NODE_ENVS).default("development"),
  RATE_LIMIT_ENABLED: z
    .string()
    .default("true")
    .transform((value) => value !== "false"),
});

// ── Exported interface ────────────────────────────────────────────────────────

/** Fully typed configuration object available to all layers after validation. */
export type EnvironmentConfig = z.infer<typeof envSchema>;

// ── Loader ────────────────────────────────────────────────────────────────────

/**
 * Parses and validates the environment configuration.
 * Accepts an optional `env` map to simplify unit testing without process mutation.
 *
 * @param env - Source of environment variables (defaults to `process.env`).
 * @returns Validated, typed `EnvironmentConfig`.
 * @throws `Error` if any required variable is missing or a value fails coercion.
 *
 * @example
 * ```ts
 * const config = loadEnvironment();
 * console.log(config.PORT); // 3100
 * ```
 */
export function loadEnvironment(env: Record<string, string | undefined> = process.env): EnvironmentConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const messages = result.error.errors
      .map((issue) => `  • ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");

    throw new Error(`Invalid environment configuration:\n${messages}`);
  }

  return result.data;
}
