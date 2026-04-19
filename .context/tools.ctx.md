# MCP Tool Handlers — Context File
**Files**:
- `src/application/tools/tool-result.ts`
- `src/application/tools/list-tables.tool.ts`
- `src/application/tools/describe-table.tool.ts`
- `src/application/tools/query.tool.ts`
- `src/application/tools/execute.tool.ts`
- `src/application/tool-registry.ts`
**Layer**: Application
**Pattern(s)**: Command (each tool encapsulates one use-case), Registry (tool-registry)
**Last updated**: 2026-04-15
**Updated by session**: Task 6 — MCP tool handlers

---

## 1 · Purpose

The application layer orchestrates each MCP tool call:
1. Enforce rate limit
2. Validate inputs
3. Delegate to infrastructure (connector, validator)
4. Format results as markdown
5. Return `McpToolResult` (or an error block)

No tool handler throws — all errors are caught and surfaced as `{ isError: true }` result blocks.

---

## 2 · Public interface

### tool-result.ts

```
textResult(text: string): McpToolResult      — wraps text in success content block
errorResult(text: string): McpToolResult     — wraps text in error content block (isError: true)
```

### ListTablesTool

```
ListTablesTool(connector, rateLimiter, logger)
handle(context: ToolContext): Promise<McpToolResult>
  — rate limit → listTables() → markdown table
  — Empty DB: "No tables found in the public schema."
  — Null rowCount → "N/A"
```

### DescribeTableTool

```
DescribeTableTool(connector, rateLimiter, logger)
handle(args: { table_name: string }, context: ToolContext): Promise<McpToolResult>
  — rate limit → describeTable() → markdown table with PK/FK columns
  — Table not found / no rows: "Table 'name' was not found or has no columns."
```

### QueryTool

```
QueryTool(connector, validator, rateLimiter, logger)
handle(args: { sql: string; params?: unknown[] }, context: ToolContext): Promise<McpToolResult>
  — rate limit → validate() → isReadOnly() check → executeQuery() → markdown table
  — Truncated results flagged in header: "... (truncated — N of more rows shown)"
  — Empty result: "No rows returned."
```

### ExecuteTool

```
ExecuteTool(connector, validator, rateLimiter, logger, allowWrite: boolean)
handle(args: { sql: string; params?: unknown[] }, context: ToolContext): Promise<McpToolResult>
  — allowWrite=false gate → rate limit → validate() → executeWrite()
  — Success: "Executed successfully in Nms | N row(s) affected"
```

### registerTools

```
registerTools(
  server: McpServer,
  connector: IDatabaseConnector,
  validator: IQueryValidator,
  rateLimiter: IRateLimiter,
  logger: Logger,
  allowWrite: boolean
): void
  — Instantiates all 4 tool handler classes
  — Registers each on the McpServer with Zod input schemas
  — ToolContext.clientId is fixed "mcp-client" (stdio single-client assumption)
  — Task 7 should override makeContext() for SSE with connection-derived identity
```

---

## 3 · Constructor / factory dependencies

| Class | Dependencies |
|---|---|
| ListTablesTool | IDatabaseConnector, IRateLimiter, Logger |
| DescribeTableTool | IDatabaseConnector, IRateLimiter, Logger |
| QueryTool | IDatabaseConnector, IQueryValidator, IRateLimiter, Logger |
| ExecuteTool | IDatabaseConnector, IQueryValidator, IRateLimiter, Logger, boolean |
| registerTools | McpServer, IDatabaseConnector, IQueryValidator, IRateLimiter, Logger, boolean |

---

## 4 · Constants used

```
TOOL_ERROR_RATE_LIMIT          — returned when isAllowed() is false
TOOL_ERROR_WRITE_DISABLED      — returned by ExecuteTool when allowWrite=false
TOOL_ERROR_READ_ONLY_REQUIRED  — returned by QueryTool when isReadOnly() is false
TOOL_NAME_LIST_TABLES          — "list_tables"
TOOL_NAME_DESCRIBE_TABLE       — "describe_table"
TOOL_NAME_QUERY                — "query"
TOOL_NAME_EXECUTE_SQL          — "execute_sql"
TOOL_SQL_PARAM                 — "sql"
TOOL_PARAMS_PARAM              — "params"
TOOL_TABLE_NAME_PARAM          — "table_name"
```

---

## 5 · Data models / DTOs

- **Input**: `ToolContext { clientId: string; requestId: string }` from `src/types/mcp.types.ts`
- **Output**: `McpToolResult { content: TextContent[]; isError?: boolean }` from `src/types/mcp.types.ts`
- `registerTools` generates `ToolContext` via `makeContext()` — fixed clientId + `crypto.randomUUID()`

---

## 6 · Events emitted / consumed

None. All tool handlers are request-response (no streams, no events).

---

## 7 · Connections to other modules

```
Depends on:
  - src/domain/interfaces/database-connector.interface.ts
  - src/domain/interfaces/query-validator.interface.ts
  - src/domain/interfaces/rate-limiter.interface.ts
  - src/domain/models/tool-error.model.ts  (error instance-checks in query.tool.ts)
  - src/config/constants.ts
  - src/types/mcp.types.ts
  - @modelcontextprotocol/sdk/server/mcp.js  (tool-registry only)

Depended on by:
  - src/transport/mcp-server.ts  (Task 7) — calls registerTools(server, ...)
```

---

## 8 · Error types thrown

Tool handlers do NOT throw. All errors are caught and returned as `errorResult()`.
Error sources and what they produce:

| Source | Error type | Tool response |
|---|---|---|
| rateLimiter.isAllowed() === false | — | errorResult(TOOL_ERROR_RATE_LIMIT) |
| ExecuteTool allowWrite=false | — | errorResult(TOOL_ERROR_WRITE_DISABLED) |
| validator.validate() | ValidationResult | errorResult(errors.join("; ")) |
| validator.isReadOnly() === false | — | errorResult(TOOL_ERROR_READ_ONLY_REQUIRED) |
| connector.describeTable() | ValidationError | errorResult(error.message) |
| connector.executeQuery() | QueryTimeoutError / DatabaseConnectionError | errorResult(error.message) |
| connector.executeWrite() | QueryTimeoutError / DatabaseConnectionError | errorResult(error.message) |

---

## 9 · Design decisions & constraints

- **No throwing**: Tools catch all errors and convert to `{ isError: true }` blocks. The MCP
  SDK will still surface these correctly to the LLM client.
- **Validation order in QueryTool**: rate limit → `validate()` → `isReadOnly()` → execute.
  Cheap checks run first; database round-trips only happen when all guards pass.
- **Validation order in ExecuteTool**: `allowWrite` gate → rate limit → `validate()` → execute.
  The write gate is checked before consuming a rate-limit slot — disabled writes don't count.
- **`makeContext()` clientId**: Fixed "mcp-client" for stdio. Task 7 must wire proper
  connection identity for SSE multi-client scenarios.
- **Zod input schemas in registry**: `params` uses `z.array(z.unknown()).optional()` — the MCP
  SDK will coerce positional parameters to `unknown[]`. Type-casting in handler is safe.

---

## 10 · Known limitations / tech debt

```
[DEBT-005] ToolContext.clientId is always "mcp-client" for stdio transport.
           SSE transport (Task 7) must derive clientId from connection metadata
           for per-connection rate limiting to function correctly.
```

---

## 11 · Test coverage summary

```
tool-result.ts — covered via integration through all 4 tool test files

list-tables.tool.test.ts (5 tests):
  tablesExist → formatted markdown table with header row
  emptyDatabase → "No tables found" message
  nullRowCount → "N/A" in table
  rateLimitExceeded → errorResult with TOOL_ERROR_RATE_LIMIT; connector not called
  connectionError → errorResult with error message

describe-table.tool.test.ts (6 tests):
  validTable → column names, types, nullable, PK/FK columns present
  foreignKeyColumn → reference string shown
  tableNotFound → "not found" message
  invalidTableName → errorResult with error message
  rateLimitExceeded → errorResult; connector not called
  connectionError → errorResult with error message

query.tool.test.ts (8 tests):
  validSelect → formatted markdown table with column headers + rows
  withParams → params forwarded to connector
  blockedSql → validation error returned; connector not called
  nonReadOnlySql → TOOL_ERROR_READ_ONLY_REQUIRED; connector not called
  rateLimitExceeded → TOOL_ERROR_RATE_LIMIT; connector not called
  queryTimeout → error message contains "timed out"
  truncatedResults → truncation note in header
  emptyResultSet → "No rows returned" message

execute.tool.test.ts (6 tests):
  allowWriteFalse → TOOL_ERROR_WRITE_DISABLED; connector not called
  allowWriteTrue → success with row count message
  withParams → params forwarded to executeWrite()
  invalidSql → validation error; connector not called
  rateLimitExceeded → TOOL_ERROR_RATE_LIMIT; connector not called
  connectionError → errorResult with error message

executeWrite (postgres-connector.test.ts — 5 new tests):
  validWrite → returns QueryResult
  withParams → params forwarded to pg client
  statementTimeout → throws QueryTimeoutError
  clientAcquireFails → throws DatabaseConnectionError
  queryError → always releases client
```

---

## 12 · Changelog

```
[2026-04-15] Task 6 — MCP tool handlers
  - Created tool-result.ts (textResult, errorResult helpers)
  - Created ListTablesTool, DescribeTableTool, QueryTool, ExecuteTool
  - Created registerTools() in tool-registry.ts
  - Added 5 executeWrite tests to postgres-connector.test.ts
  - 170 tests total across project (all passing)
```
