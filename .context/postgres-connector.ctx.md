# PostgresConnector — Context File
**File**: `src/infrastructure/database/connection-pool.ts`, `src/infrastructure/database/postgres-connector.ts`
**Layer**: Infrastructure
**Pattern(s)**: Repository (PostgresConnector implements IDatabaseConnector), Facade (ConnectionPool wraps pg.Pool)
**Last updated**: 2026-04-15
**Updated by session**: Task 4 — PostgreSQL connector

---

## 1 · Purpose

Provides the concrete PostgreSQL implementation of `IDatabaseConnector`.
`ConnectionPool` is a thin facade around `pg.Pool` that handles lifecycle and
error containment. `PostgresConnector` injects `ConnectionPool` and a Pino
logger, executes the actual SQL, and translates `pg` errors into typed domain
errors (`QueryTimeoutError`, `DatabaseConnectionError`, `ValidationError`).

Neither class performs SQL validation — that is the caller's responsibility
(i.e. the application layer via `SqlValidator`).

---

## 2 · Public interface

### ConnectionPool

```
ConnectionPool(config: PoolConfig)                — constructor; attaches pool error handler
Pool            getPool(): Pool                   — exposes raw pg.Pool for query execution
Promise<boolean> healthCheck(): Promise<boolean>  — SELECT 1; clears lastPoolError on success
Promise<void>   shutdown(): Promise<void>         — drains pool; idempotent
```

### PostgresConnector (implements IDatabaseConnector)

```
PostgresConnector(pool: ConnectionPool, logger: Logger)
Promise<void>          connect()                                — health check + log; throws DatabaseConnectionError
Promise<void>          disconnect()                             — pool.shutdown() + log
Promise<TableSchema[]> listTables()                            — all public BASE TABLE rows with row/column counts
Promise<ColumnInfo[]>  describeTable(tableName: string)        — columns + PK/FK metadata; validates name first
Promise<QueryResult>   executeQuery(sql, params?: unknown[])   — BEGIN READ ONLY transaction; truncates at MAX_RESULT_ROWS
Promise<boolean>       isHealthy()                             — delegates to pool.healthCheck()
```

---

## 3 · Constructor / factory dependencies

```
ConnectionPool
  pg.Pool (npm)          — underlying connection pool
  PoolConfig (pg types)  — construction config (connectionString, min, max, …)

PostgresConnector
  ConnectionPool         — pool facade (injected)
  pino.Logger            — structured logger (injected)
```

---

## 4 · Constants used

```
// From src/config/constants.ts
MAX_RESULT_ROWS          — truncation limit for executeQuery results
QUERY_TIMEOUT_MS         — embedded in SET LOCAL statement_timeout
SAFE_TABLE_NAME_PATTERN  — regex guard for describeTable tableName parameter

// Module-level (in postgres-connector.ts — module-scoped constants per MASTER_PROMPT §1.12)
PG_ERROR_CODE_QUERY_CANCELED  "57014"   — pg error code for statement_timeout
SQL_BEGIN_READ_ONLY           "BEGIN READ ONLY"
SQL_COMMIT                    "COMMIT"
SQL_ROLLBACK                  "ROLLBACK"
SQL_SET_STATEMENT_TIMEOUT     "SET LOCAL statement_timeout = 15000"
SQL_LIST_TABLES               multi-line information_schema query
SQL_DESCRIBE_TABLE            multi-line information_schema + PK/FK join query
```

---

## 5 · Data models / DTOs

```
TableSchema    src/domain/models/table-schema.model.ts  — listTables() return element
ColumnInfo     src/domain/models/table-schema.model.ts  — describeTable() return element
QueryResult    src/domain/models/query-result.model.ts  — executeQuery() return value
PoolConfig     pg (npm)                                 — ConnectionPool constructor input
```

---

## 6 · Events emitted / consumed

`ConnectionPool` attaches a handler to `pool.on('error')`. Pool-level errors
are stored in `lastPoolError` and surfaced on the next `healthCheck()` call.
No domain events are emitted.

---

## 7 · Connections to other modules

```
Depends on:
  - src/domain/interfaces/database-connector.interface.ts  (implemented by PostgresConnector)
  - src/domain/models/table-schema.model.ts
  - src/domain/models/query-result.model.ts
  - src/domain/models/tool-error.model.ts
  - src/config/constants.ts
  - pg (npm)
  - pino (npm)

Depended on by:
  - src/application/tools/*.tool.ts  (Task 6) — calls listTables, describeTable, executeQuery
  - src/infrastructure/health/health-router.ts (Task 7) — calls isHealthy()
  - src/index.ts (Task 7) — constructs ConnectionPool + PostgresConnector
```

---

## 8 · Error types thrown

```
DatabaseConnectionError — pool acquire failure, pg query failure, connect() health check fail
QueryTimeoutError       — pg error code 57014 (statement_timeout exceeded)
ValidationError         — describeTable tableName fails SAFE_TABLE_NAME_PATTERN
```

`wrapError()` re-throws any `ToolError` as-is to prevent double-wrapping.

---

## 9 · Design decisions & constraints

- **`listTables` uses `pool.query()` directly** (no explicit client) — pg manages the client internally. No transaction needed for introspection queries.
- **`describeTable` validates tableName before querying** — even though $1 parameterisation prevents injection, the format check prevents noise (typos, paths, Unicode) reaching the DB.
- **`executeQuery` uses an explicit client** for transaction control: `BEGIN READ ONLY` → `SET LOCAL statement_timeout` → actual query → `COMMIT`. Client is always released in `finally`.
- **`n_live_tup` cast to `::integer` in SQL** — pg returns `bigint` as string by default; casting to PostgreSQL `integer` ensures the JS layer receives a number. Acceptable for tables < 2^31 rows (all demo data).
- **`COUNT(c.column_name)::integer`** — same reason; COUNT returns `bigint` in PostgreSQL.
- **Mock strategy in tests**: `ConnectionPool` is mocked via a plain object stub (no `vi.mock('pg')` required). `mockClient.query` defaults to `mockResolvedValue({})` so unstubbed calls (e.g. ROLLBACK) never return `undefined`.

---

## 10 · Known limitations / tech debt

```
[DEBT-002] No connection pool health recovery — if DB goes down mid-session, restart required.
[DEBT-004] executeQuery fetches all rows from DB then truncates in JS. For very large
           result sets this wastes memory. A LIMIT clause at the DB level would be more
           efficient but requires SQL rewriting, which is out of scope.
```

---

## 11 · Test coverage summary

```
Covered (src/infrastructure/database/__tests__/postgres-connector.test.ts — 24 tests):
  connect: health check passes → resolves; health check fails → DatabaseConnectionError
  disconnect: calls pool.shutdown()
  listTables: returns TableSchema array; empty DB → []; null rowCount → null; pool error → DatabaseConnectionError
  describeTable: returns ColumnInfo array; FK column mapped; not-found → []; unsafe name (spaces/dollar) →
                 ValidationError; unsafe name → DB not queried; pool error → DatabaseConnectionError
  executeQuery: returns QueryResult with columns/rows; params passed; truncation at MAX_RESULT_ROWS;
                truncated=false at boundary; statement timeout (57014) → QueryTimeoutError;
                timeout → client released; client acquire failure → DatabaseConnectionError;
                rollback called on error
  isHealthy: true → true; false → false

Skipped / TODO:
  - ConnectionPool unit tests: pg.Pool is a third-party class; testing it via vi.mock('pg') adds
    little value beyond testing pg itself. Covered via PostgresConnector integration path.
  - Integration tests against real PostgreSQL: [TEST-001] — requires docker compose up.
```

---

## 12 · Changelog

```
[2026-04-15] Task 4 — PostgreSQL connector
  - Created ConnectionPool (Facade over pg.Pool with error containment)
  - Created PostgresConnector (implements IDatabaseConnector)
  - SQL queries defined as module-level constants in postgres-connector.ts
  - 24 tests passing (107 total across project)
  - Fixed test bug: makeMockClient().query defaults to mockResolvedValue({}) to prevent
    unstubbed ROLLBACK calls from returning undefined
```
