# Transport Layer — Context File
**Files**:
- `src/transport/mcp-server.ts`
- `src/transport/sse-adapter.ts`
- `src/infrastructure/health/health-router.ts`
- `src/index.ts`
**Layer**: Transport
**Pattern(s)**: Facade (McpDatabaseServer), Factory (createSseApp, createHealthRouter)
**Last updated**: 2026-04-16
**Updated by session**: Task 7 — implement transport layer (MCP server bootstrap, SSE adapter, health router, entry point)

---

## 1 · Purpose

`McpDatabaseServer` is the top-level facade that bootstraps the MCP protocol server and manages its
transport lifecycle. It supports two transports: stdio (for LLM clients that launch the server as a
subprocess) and SSE (for remote/web clients that connect over HTTP).

`createSseApp` wires Express with `SSEServerTransport` from the MCP SDK, handling auth enforcement,
session management, and message routing for SSE connections.

`createHealthRouter` provides a `/health` endpoint that reports database connectivity and process
uptime — used by Docker health checks and load balancers.

`src/index.ts` is the application entry point. It loads env, wires all dependencies via constructor
injection, connects to the database, registers SIGTERM/SIGINT handlers, then starts the server on
the transport selected by the `--sse` / `--stdio` CLI flag.

---

## 2 · Public interface

```
McpDatabaseServer
  McpDatabaseServer(connector, validator, rateLimiter, auth, logger, config) — constructor; registers all tools
  getServer(): McpServer                   — returns the underlying McpServer instance
  startStdio(): Promise<void>              — connects to StdioServerTransport; resolves once connected
  startSse(port: number): Promise<void>    — starts Express + SSE on 0.0.0.0:port; resolves once listening
  stop(): Promise<void>                    — closes HTTP server (if open) then disconnects DB pool

createSseApp(mcpServer, auth, connector, logger): express.Application
  — Returns configured Express app. Mount points: GET /health, GET /sse, POST /messages
  — Does NOT call app.listen() — caller controls binding

createHealthRouter(connector, logger): express.Router
  — GET /  → { status, database, uptime, timestamp }
  — 200 when healthy, 503 when degraded or error
```

---

## 3 · Constructor / factory dependencies

```
McpDatabaseServer:
  IDatabaseConnector  (PostgresConnector)       — DB operations, passed to tool registry + SSE adapter
  IQueryValidator     (SqlValidator)             — SQL validation, passed to tool registry
  IRateLimiter        (SlidingWindowLimiter)     — rate limiting, passed to tool registry
  ApiKeyAuth          (ApiKeyAuth)               — request auth, enforced in SSE adapter
  Logger              (pino Logger)              — structured logging
  EnvironmentConfig                              — config.ALLOW_WRITE and config.PORT

createSseApp:
  McpServer                                      — MCP server instance to connect transports to
  ApiKeyAuth                                     — enforces API key on /sse route
  IDatabaseConnector                             — forwarded to health router
  Logger                                         — error logging for auth failures and transport errors

createHealthRouter:
  IDatabaseConnector                             — isHealthy() called on each GET /health
  Logger                                         — error logging when isHealthy() throws
```

---

## 4 · Constants used

```
SERVER_NAME             src/config/constants.ts   — MCP server name passed to McpServer constructor
SERVER_VERSION          src/config/constants.ts   — MCP server version passed to McpServer constructor
TRANSPORT_MODE_SSE      src/config/constants.ts   — "--sse" CLI flag checked in index.ts
HEALTH_ENDPOINT_PATH    src/config/constants.ts   — "/health" mount path
SSE_ENDPOINT_PATH       src/config/constants.ts   — "/sse" GET route
MESSAGES_ENDPOINT_PATH  src/config/constants.ts   — "/messages" POST route
API_KEY_HEADER          src/config/constants.ts   — "x-api-key" header name read in sse-adapter
CONNECTION_POOL_MIN     src/config/constants.ts   — used in index.ts pool config
CONNECTION_POOL_MAX     src/config/constants.ts   — used in index.ts pool config
RATE_LIMIT_WINDOW_MS    src/config/constants.ts   — used in index.ts limiter config
RATE_LIMIT_MAX_REQUESTS src/config/constants.ts   — used in index.ts limiter config (when enabled)
```

---

## 5 · Data models / DTOs

```
EnvironmentConfig    src/config/environment.ts   — full env config; transport layer reads PORT, ALLOW_WRITE
AuthenticationError  src/domain/models/tool-error.model.ts  — thrown by ApiKeyAuth.validate(), caught in sse-adapter → 401
```

---

## 6 · Events emitted / consumed

None — transport layer uses direct method calls, no event bus.

---

## 7 · Connections to other modules

```
Depends on:
  - registerTools           (src/application/tool-registry.ts)    — registers all 4 tools onto McpServer
  - createSseApp            (src/transport/sse-adapter.ts)         — used by McpDatabaseServer.startSse
  - createHealthRouter      (src/infrastructure/health/health-router.ts)  — mounted by sse-adapter
  - IDatabaseConnector      (src/domain/interfaces/*)              — pool drain + health check
  - IQueryValidator         (src/domain/interfaces/*)              — forwarded to tool registry
  - IRateLimiter            (src/domain/interfaces/*)              — forwarded to tool registry
  - ApiKeyAuth              (src/infrastructure/auth/api-key-auth.ts) — enforced per SSE connection
  - ConnectionPool          (src/infrastructure/database/connection-pool.ts) — created in index.ts
  - PostgresConnector       (src/infrastructure/database/postgres-connector.ts) — created in index.ts
  - SqlValidator            (src/domain/validators/sql-validator.ts) — created in index.ts
  - SlidingWindowLimiter    (src/infrastructure/rate-limiting/sliding-window-limiter.ts) — created in index.ts

Depended on by:
  - src/index.ts  (entry point — owns McpDatabaseServer lifecycle)
```

---

## 8 · Error types thrown

```
AuthenticationError   — thrown by ApiKeyAuth.validate() in sse-adapter /sse route → HTTP 401
Error (generic)       — port bind failure in startSse → propagated to index.ts → process.exit(1)
Error (generic)       — connector.connect() failure in index.ts → propagated → process.exit(1)
```

---

## 9 · Design decisions & constraints

- **SSE session map in sse-adapter**: Each `GET /sse` creates a `SSEServerTransport` instance and
  stores it in a `Map<string, SSEServerTransport>`. The `POST /messages` route looks up the session
  by `sessionId` query param and calls `transport.handlePostMessage()`. This matches the SDK's
  intended pattern for stateful SSE sessions.

- **0.0.0.0 binding in startSse**: The Express server binds to `0.0.0.0` (not `127.0.0.1`) for
  Docker container compatibility. `127.0.0.1` would make the port unreachable from outside the
  container network.

- **Rate limiting disabled via Number.MAX_SAFE_INTEGER**: When `RATE_LIMIT_ENABLED=false`, the
  `SlidingWindowLimiter` is created with `maxRequests = Number.MAX_SAFE_INTEGER` so it always
  allows requests without changing the limiter's interface or adding a branch.

- **Auth only on /sse, not /messages**: `/messages` does not re-validate the API key because the
  session was already authenticated at `/sse` connection time. The session map acts as the auth
  gate — only sessions established through the authenticated `/sse` endpoint appear in the map.

- **Health endpoint is unauthenticated**: `/health` does not require an API key; it is intended
  for Docker HEALTHCHECK and load-balancer probes that cannot carry headers.

- **Graceful shutdown order**: `stop()` closes the HTTP server first (stops accepting new
  connections), then drains the DB pool. Reversing the order would risk DB errors if in-flight
  requests try to execute queries during pool shutdown.

---

## 10 · Known limitations / tech debt

- **In-memory session map**: Sessions are lost on process restart. For multi-instance deployments
  this would require shared state (Redis pub/sub). Acceptable for single-instance portfolio scope.
- **No SSE heartbeat**: Long-lived SSE connections can be dropped by proxies/load balancers that
  enforce idle timeouts. A periodic comment event (`:\n\n`) would prevent this.
- **ToolContext.clientId is hardcoded**: sse-adapter currently passes `"mcp-client"` as clientId
  for rate limiting. A production system would extract a real per-client identifier from the API
  key or session.

---

## 11 · Test coverage summary

```
Covered (health-router — 3 tests):
  - GET /health: DB healthy → 200/ok/connected
  - GET /health: DB unhealthy (returns false) → 503/degraded/disconnected
  - GET /health: isHealthy throws → 503/error, logger.error called

Covered (mcp-server — 12 tests):
  - constructor: registerTools called once
  - constructor: allowWrite=true forwarded to registerTools
  - constructor: allowWrite=false forwarded to registerTools
  - getServer: returns McpServer instance
  - startStdio: connects to StdioServerTransport
  - startStdio: logs success message containing "stdio"
  - startSse: calls createSseApp with all dependencies
  - startSse: listens on given port with 0.0.0.0
  - startSse: logs success message with port
  - stop (no HTTP): calls connector.disconnect
  - stop (after SSE): closes httpServer then disconnects
  - stop: logs shutdown message containing "stopped"

Covered (sse-adapter — 6 tests):
  - GET /health: returns 200 with ok status
  - GET /sse: no API key → 401
  - GET /sse: wrong API key → 401
  - GET /sse: valid key → mcpServer.connect called with SSEServerTransport
  - POST /messages: unknown sessionId → 404
  - POST /messages: no sessionId → 404

Skipped / TODO:
  - POST /messages: valid session (requires real SSE connection first — integration test)
  - SSE transport.onclose: session cleanup (requires integration-level test)
  - SIGTERM/SIGINT handlers in index.ts (process signal tests are out of scope for unit tests)
```

---

## 12 · Changelog

```
[2026-04-16] Task 7 — implement transport layer
  - Created src/transport/mcp-server.ts (McpDatabaseServer class)
  - Created src/transport/sse-adapter.ts (Express + SSEServerTransport)
  - Created src/infrastructure/health/health-router.ts
  - Replaced stub src/index.ts with full entry point
  - Added 5 constants to src/config/constants.ts (transport mode flags, endpoint paths)
  - Added 19 new tests (3 health-router + 12 mcp-server + 6 sse-adapter) → 191 total
```
