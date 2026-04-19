# Config — Context File
**File**: `src/config/constants.ts`, `src/config/environment.ts`, `src/config/logger.ts`, `src/types/mcp.types.ts`
**Layer**: Shared (used by all layers)
**Pattern(s)**: Factory (logger), Value Object (constants)
**Last updated**: 2026-04-15
**Updated by session**: Task 1 — Project scaffold and configuration

---

## 1 · Purpose

Provides the foundational configuration primitives for every other module in
`mcp-db-gateway`. Responsibilities are split across four files:

- **`constants.ts`** — single source of truth for every magic number and string.
- **`environment.ts`** — Zod-validated, type-safe loader for `process.env`. Throws on startup if required vars are absent (fail-fast).
- **`logger.ts`** — Pino structured-JSON logger factory. Supports pino-pretty in development.
- **`mcp.types.ts`** — shared TypeScript interfaces (`ValidationResult`, `TextContent`, `McpToolResult`, `ToolContext`) that cross layer boundaries without creating circular imports.

What it does NOT do: it does not own business logic, connect to databases, or
handle HTTP requests.

---

## 2 · Public interface

```
// environment.ts
EnvironmentConfig                               — exported Zod-inferred type
loadEnvironment(env?: Record<string,string|undefined>): EnvironmentConfig
  — Parses and validates env vars. Throws Error on missing required fields.

// logger.ts
createLogger(level?: string, isDev?: boolean): pino.Logger
  — Returns a named Pino logger. isDev enables pino-pretty transport.

// constants.ts  (all exports are named constants — no functions)
SERVER_NAME                   "mcp-db-gateway"
SERVER_VERSION                "1.0.0"
DEFAULT_PORT                  3100
DEFAULT_DB_PORT               5432
MAX_QUERY_LENGTH              5000
MAX_RESULT_ROWS               500
RATE_LIMIT_WINDOW_MS          60_000
RATE_LIMIT_MAX_REQUESTS       30
CONNECTION_POOL_MIN           2
CONNECTION_POOL_MAX           10
QUERY_TIMEOUT_MS              15_000
HEALTH_CHECK_INTERVAL_MS      30_000
ALLOWED_QUERY_TYPES           ["SELECT", "WITH"] as const
BLOCKED_SQL_KEYWORDS          ["DROP","DELETE","TRUNCATE","ALTER","GRANT",
                               "REVOKE","CREATE","INSERT","UPDATE","EXEC"] as const
DEFAULT_LOG_LEVEL             "info"
API_KEY_HEADER                "x-api-key"
TOOL_SQL_PARAM                "sql"
TOOL_PARAMS_PARAM             "params"
TOOL_TABLE_NAME_PARAM         "table_name"
SAFE_TABLE_NAME_PATTERN       /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/

// mcp.types.ts
ValidationResult              { isValid: boolean; errors: string[] }
TextContent                   { type: "text"; text: string }
McpToolResult                 { content: TextContent[]; isError?: boolean }
ToolContext                   { clientId: string; requestId: string }
```

---

## 3 · Constructor / factory dependencies

```
// createLogger
pino     (npm package)   — structured JSON logger
```

`loadEnvironment` has no injected dependencies — it accepts raw `Record<string, string | undefined>`.

---

## 4 · Constants used

`environment.ts` and `logger.ts` import from `constants.ts`:

```
DEFAULT_PORT          src/config/constants.ts   — PORT fallback
DEFAULT_LOG_LEVEL     src/config/constants.ts   — LOG_LEVEL fallback
SERVER_NAME           src/config/constants.ts   — Pino logger name
```

---

## 5 · Data models / DTOs

```
EnvironmentConfig    src/config/environment.ts   — Zod-inferred, used by all layers
ValidationResult     src/types/mcp.types.ts      — SQL validation outcome
TextContent          src/types/mcp.types.ts      — MCP content block
McpToolResult        src/types/mcp.types.ts      — Tool handler return shape
ToolContext          src/types/mcp.types.ts      — Per-request metadata
```

---

## 6 · Events emitted / consumed

None. Config layer is purely synchronous and event-free.

---

## 7 · Connections to other modules

```
Depends on:
  - pino (npm)
  - zod  (npm)

Depended on by:
  - Every other module in the project (all layers import from config/)
  - src/domain/validators/sql-validator.ts        — BLOCKED_SQL_KEYWORDS, ALLOWED_QUERY_TYPES, MAX_QUERY_LENGTH, SAFE_TABLE_NAME_PATTERN
  - src/infrastructure/database/postgres-connector.ts — QUERY_TIMEOUT_MS, MAX_RESULT_ROWS, CONNECTION_POOL_MIN/MAX
  - src/infrastructure/rate-limiting/sliding-window-limiter.ts — RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS
  - src/infrastructure/auth/api-key-auth.ts       — API_KEY_HEADER
  - src/transport/mcp-server.ts                   — SERVER_NAME, SERVER_VERSION
  - src/index.ts                                  — all of the above via EnvironmentConfig
```

---

## 8 · Error types thrown

```
Error   — thrown by loadEnvironment when Zod validation fails.
          Message format: "Invalid environment configuration:\n  • FIELD: reason"
```

---

## 9 · Design decisions & constraints

- `loadEnvironment` accepts an optional `env` parameter (default `process.env`) specifically to enable unit-testing without mutating the real process environment.
- Boolean env vars (`ALLOW_WRITE`, `RATE_LIMIT_ENABLED`) are stored as strings in `process.env` and transformed by the Zod schema. The transform makes intent explicit and prevents accidental truthy/falsy coercion surprises.
- `pino-pretty` is listed as a dev dependency. In production (`isDev = false`) no pretty transport is attached — output is raw JSON for log aggregators.
- `SAFE_TABLE_NAME_PATTERN` lives in constants (not inline in the validator) so it can be shared by both the SQL validator and the PostgreSQL connector without duplication.
- `mcp.types.ts` has zero imports from any project layer — it is the only file that every layer can safely import without risking circular dependency.

---

## 10 · Known limitations / tech debt

None for this module. Config layer is intentionally thin.

---

## 11 · Test coverage summary

```
Covered (src/config/__tests__/environment.test.ts — 17 tests):
  - loadEnvironment: valid config with both required fields
  - loadEnvironment: missing DATABASE_URL throws
  - loadEnvironment: missing API_KEY throws
  - loadEnvironment: both required missing throws
  - loadEnvironment: PORT defaults to DEFAULT_PORT
  - loadEnvironment: PORT parses string to number
  - loadEnvironment: LOG_LEVEL defaults to "info"
  - loadEnvironment: LOG_LEVEL parses supplied value
  - loadEnvironment: ALLOW_WRITE defaults to false
  - loadEnvironment: ALLOW_WRITE "true" → true
  - loadEnvironment: ALLOW_WRITE "false" → false
  - loadEnvironment: RATE_LIMIT_ENABLED defaults to true
  - loadEnvironment: RATE_LIMIT_ENABLED "false" → false
  - loadEnvironment: NODE_ENV defaults to "development"
  - loadEnvironment: NODE_ENV "production" → "production"
  - loadEnvironment: empty DATABASE_URL throws
  - loadEnvironment: empty API_KEY throws

Skipped / TODO:
  - createLogger: unit tests omitted — Pino's own test suite covers its factory.
    Integration tests (Task 7) will verify log output end-to-end.
  - constants.ts: pure value exports, no logic paths to test.
```

---

## 12 · Changelog

```
[2026-04-15] Task 1 — Project scaffold and configuration
  - Created package.json, tsconfig.json, vitest.config.ts
  - Created src/config/constants.ts with all magic values
  - Created src/config/environment.ts with Zod-validated loadEnvironment()
  - Created src/config/logger.ts with Pino factory
  - Created src/types/mcp.types.ts with shared interfaces
  - Created Dockerfile (multi-stage), docker-compose.yml, .env.example
  - Created .gitignore, .dockerignore
  - All 17 environment tests passing
```
