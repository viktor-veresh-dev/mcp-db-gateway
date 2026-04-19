# Domain — Context File
**File**: `src/domain/interfaces/`, `src/domain/models/`
**Layer**: Domain
**Pattern(s)**: Repository (IDatabaseConnector), Strategy (IQueryValidator, IRateLimiter), Template Method (ToolError hierarchy)
**Last updated**: 2026-04-15
**Updated by session**: Task 2 — Domain layer: interfaces and models

---

## 1 · Purpose

Defines the pure business contracts and data shapes that the rest of the application
depends on. This layer has **zero imports from infrastructure, application, or transport**
— it is the innermost ring of the Clean Architecture.

Three interface files declare what the application layer may call; three model files
declare the data that flows between layers; one error hierarchy gives every layer a
discriminable, typed failure signal.

The domain layer does NOT: connect to databases, send HTTP requests, parse environment
variables, or perform I/O of any kind.

---

## 2 · Public interface

### Interfaces

```
// database-connector.interface.ts
IDatabaseConnector
  Promise<void>           connect()                               — warm up pool; throws DatabaseConnectionError
  Promise<void>           disconnect()                            — release all connections; idempotent
  Promise<TableSchema[]>  listTables()                            — all tables in public schema
  Promise<ColumnInfo[]>   describeTable(tableName: string)        — column metadata; throws ValidationError for bad names
  Promise<QueryResult>    executeQuery(sql, params?: unknown[])   — run SQL; throws QueryTimeoutError / DatabaseConnectionError
  Promise<boolean>        isHealthy()                             — lightweight SELECT 1 ping

// query-validator.interface.ts
IQueryValidator
  ValidationResult        validate(sql: string)                   — full rule check; returns isValid + errors[]
  boolean                 isReadOnly(sql: string)                 — syntactic SELECT/WITH prefix check

// rate-limiter.interface.ts
IRateLimiter
  boolean                 isAllowed(clientId: string)             — check + record; returns false when quota exhausted
  number                  getRemainingRequests(clientId: string)  — read-only quota peek
  void                    reset(clientId: string)                 — clear client history (admin/test use)
```

### Models

```
// table-schema.model.ts
TableSchema     { tableName, schemaName, rowCount: number|null, columnCount }
ColumnInfo      { columnName, dataType, isNullable, defaultValue: string|null,
                  isPrimaryKey, isForeignKey, foreignKeyReference: string|null }

// query-result.model.ts
QueryResult     { columns: string[], rows: Record<string,unknown>[],
                  rowCount, truncated, executionTimeMs }

// tool-error.model.ts
ToolError                  extends Error         — base; code: string (default ERROR_CODE_TOOL)
  ValidationError          extends ToolError     — code: ERROR_CODE_VALIDATION
  QueryTimeoutError        extends ToolError     — code: ERROR_CODE_QUERY_TIMEOUT
  RateLimitError           extends ToolError     — code: ERROR_CODE_RATE_LIMIT
  AuthenticationError      extends ToolError     — code: ERROR_CODE_AUTHENTICATION
  DatabaseConnectionError  extends ToolError     — code: ERROR_CODE_DATABASE_CONNECTION
```

---

## 3 · Constructor / factory dependencies

All types in this layer are pure interfaces or plain classes — no injected dependencies.

`ToolError` subclasses import error-code constants from `src/config/constants.ts` only.
`IDatabaseConnector` and `IQueryValidator` reference model types from within `src/domain/models/`.
`IQueryValidator` references `ValidationResult` from `src/types/mcp.types.ts`.

---

## 4 · Constants used

```
ERROR_CODE_TOOL                  src/config/constants.ts   — default ToolError code
ERROR_CODE_VALIDATION            src/config/constants.ts   — ValidationError code
ERROR_CODE_QUERY_TIMEOUT         src/config/constants.ts   — QueryTimeoutError code
ERROR_CODE_RATE_LIMIT            src/config/constants.ts   — RateLimitError code
ERROR_CODE_AUTHENTICATION        src/config/constants.ts   — AuthenticationError code
ERROR_CODE_DATABASE_CONNECTION   src/config/constants.ts   — DatabaseConnectionError code
```

---

## 5 · Data models / DTOs

```
TableSchema      src/domain/models/table-schema.model.ts    — listTables() return element
ColumnInfo       src/domain/models/table-schema.model.ts    — describeTable() return element
QueryResult      src/domain/models/query-result.model.ts    — executeQuery() return value
ValidationResult src/types/mcp.types.ts                     — validate() return value (shared type)
```

---

## 6 · Events emitted / consumed

None. Domain layer is side-effect-free.

---

## 7 · Connections to other modules

```
Depends on:
  - src/config/constants.ts    (error code strings only)
  - src/types/mcp.types.ts     (ValidationResult)

Depended on by:
  - src/domain/validators/sql-validator.ts          (Task 3) — implements IQueryValidator
  - src/infrastructure/database/postgres-connector.ts (Task 4) — implements IDatabaseConnector
  - src/infrastructure/auth/api-key-auth.ts          (Task 5) — throws AuthenticationError
  - src/infrastructure/rate-limiting/sliding-window-limiter.ts (Task 5) — implements IRateLimiter
  - src/application/tools/*.tool.ts                  (Task 6) — catch/throw ToolError subclasses
  - src/transport/mcp-server.ts                      (Task 7) — error-type discrimination
```

---

## 8 · Error types thrown

```
ValidationError          — bad SQL / bad table name (thrown by implementations of IDatabaseConnector and IQueryValidator)
QueryTimeoutError        — query exceeded QUERY_TIMEOUT_MS (thrown by PostgresConnector)
RateLimitError           — quota exceeded (thrown by SlidingWindowLimiter / tool handlers)
AuthenticationError      — missing or invalid API key (thrown by ApiKeyAuth)
DatabaseConnectionError  — pool/network failure (thrown by PostgresConnector)
```

---

## 9 · Design decisions & constraints

- `IDatabaseConnector` is intentionally unaware of SQL validation — that concern belongs to `IQueryValidator`. The connector simply executes whatever SQL the application layer passes, trusting that it has been validated upstream.
- `ColumnInfo.foreignKeyReference` uses a human-readable `"schema.table(column)"` string rather than structured sub-objects, keeping the model flat and easy to serialise for the MCP text response.
- `QueryResult.rows` uses `Record<string, unknown>` (not `any`) to preserve type safety while allowing arbitrary PostgreSQL row shapes. Callers must narrow before use.
- `ToolError` calls `Object.setPrototypeOf(this, new.target.prototype)` to ensure `instanceof` checks work correctly in CommonJS compilation. Without this, a `ValidationError` would not be recognised as `instanceof ValidationError` after being caught as `Error`.
- `ValidationResult` is defined in `src/types/mcp.types.ts` (not here) because it is returned by `IQueryValidator` but also used in the transport layer. Defining it in the shared types file prevents a circular dependency if transport ever needed to import it directly.

---

## 10 · Known limitations / tech debt

```
- [DEBT-004] QueryResult has no cursor or offset fields. LLM clients must refine their
  SQL queries to paginate large result sets.
```

---

## 11 · Test coverage summary

```
Covered (src/domain/models/__tests__/tool-error.test.ts — 27 tests):
  - ToolError: message, code, default code, instanceof Error, instanceof ToolError, stack trace, name
  - ValidationError: code, instanceof ToolError, instanceof Error, message, stack
  - QueryTimeoutError: code, instanceof ToolError, stack
  - RateLimitError: code, instanceof ToolError, stack
  - AuthenticationError: code, instanceof ToolError, stack
  - DatabaseConnectionError: code, instanceof ToolError, stack
  - Cross-cutting: all subclasses caught as ToolError and discriminated by code
  - Cross-cutting: subclasses are NOT cross-assignable (instanceof guard)

Skipped / TODO:
  - TableSchema, ColumnInfo, QueryResult: pure interface types — no runtime logic to test.
  - IDatabaseConnector, IQueryValidator, IRateLimiter: interfaces — tested through their
    concrete implementations in Tasks 3–5.
```

---

## 12 · Changelog

```
[2026-04-15] Task 2 — Domain layer: interfaces and models
  - Created IDatabaseConnector, IQueryValidator, IRateLimiter interfaces
  - Created TableSchema, ColumnInfo, QueryResult, ToolError models
  - Added ERROR_CODE_* constants to src/config/constants.ts
  - 27 tests for ToolError hierarchy — all passing
```
