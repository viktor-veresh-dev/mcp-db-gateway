# SqlValidator — Context File
**File**: `src/domain/validators/sql-validator.ts`
**Layer**: Domain
**Pattern(s)**: Strategy (implements IQueryValidator)
**Last updated**: 2026-04-15
**Updated by session**: Task 3 — SQL validator

---

## 1 · Purpose

Performs fast, pure syntactic safety checks on raw SQL strings before they
reach the database layer. Acts as the first line of defence against SQL
injection, comment-based bypass, multi-statement attacks, and DDL/DML misuse.

This module does NOT: parse SQL ASTs, validate SQL syntax correctness, or
connect to any external system. It is intentionally a best-effort guard, not
a full SQL parser. Legitimate complex queries (e.g. `WITH ... SELECT`) are
allowed; only the first meaningful token is checked against the block-list.

---

## 2 · Public interface

```
// implements IQueryValidator
ValidationResult  validate(sql: string)     — run all rules; accumulate errors
boolean           isReadOnly(sql: string)   — true iff first token ∈ ALLOWED_QUERY_TYPES
```

### `validate(sql)` rules (applied in order):

| # | Rule | Error constant |
|---|---|---|
| 1 | Empty / whitespace-only → early return | `SQL_ERROR_EMPTY` |
| 2 | `sql.length > MAX_QUERY_LENGTH` | `SQL_ERROR_TOO_LONG` |
| 3 | Contains `--` or `/*` | `SQL_ERROR_COMMENT_INJECTION` |
| 4 | Contains `;` | `SQL_ERROR_MULTI_STATEMENT` |
| 5 | First token ∈ `BLOCKED_SQL_KEYWORDS` (case-insensitive) | `SQL_ERROR_BLOCKED_KEYWORD_PREFIX + " " + keyword` |

Rules 2–5 are accumulated — all violations are reported, not just the first.
Rule 1 short-circuits: remaining rules are skipped for empty input.

### `isReadOnly(sql)` logic:

Trims and uppercases `sql`, extracts the first whitespace-delimited token,
returns `true` if that token appears in `ALLOWED_QUERY_TYPES` (`["SELECT", "WITH"]`).

---

## 3 · Constructor / factory dependencies

None. `SqlValidator` is a pure-logic class — construct with `new SqlValidator()`.

---

## 4 · Constants used

```
MAX_QUERY_LENGTH               src/config/constants.ts   — length limit (5000)
BLOCKED_SQL_KEYWORDS           src/config/constants.ts   — ["DROP","DELETE","TRUNCATE",...]
ALLOWED_QUERY_TYPES            src/config/constants.ts   — ["SELECT","WITH"]
SQL_ERROR_EMPTY                src/config/constants.ts   — empty query message
SQL_ERROR_TOO_LONG             src/config/constants.ts   — length exceeded message
SQL_ERROR_COMMENT_INJECTION    src/config/constants.ts   — comment detected message
SQL_ERROR_MULTI_STATEMENT      src/config/constants.ts   — semicolon detected message
SQL_ERROR_BLOCKED_KEYWORD_PREFIX src/config/constants.ts — prefix for keyword-blocked messages
```

---

## 5 · Data models / DTOs

```
ValidationResult  src/types/mcp.types.ts  — { isValid: boolean; errors: string[] }
```

---

## 6 · Events emitted / consumed

None.

---

## 7 · Connections to other modules

```
Depends on:
  - src/domain/interfaces/query-validator.interface.ts  (implements IQueryValidator)
  - src/config/constants.ts                             (all rule parameters)
  - src/types/mcp.types.ts                              (ValidationResult)

Depended on by:
  - src/application/tools/query.tool.ts    (Task 6) — validates read-only SQL
  - src/application/tools/execute.tool.ts  (Task 6) — validates write SQL
  - src/transport/mcp-server.ts            (Task 7) — injected as IQueryValidator
```

---

## 8 · Error types thrown

`SqlValidator` does not throw. It returns `ValidationResult` with `isValid: false`
and a populated `errors` array. Callers decide whether to throw `ValidationError`.

---

## 9 · Design decisions & constraints

- **First-token check only**: `BLOCKED_SQL_KEYWORDS` is checked against the
  first meaningful token, not every word in the query. This allows legitimate
  column names like `update_time` or CTEs that contain inner `SELECT` statements.
  The trade-off is that `WITH (DELETE ...)` would pass the keyword check — this
  is a documented limitation. A full SQL parser would be the correct fix.
- **No throw**: `validate()` returns errors rather than throwing to let callers
  collect multiple violations in one pass and format the response themselves.
- **Semicolons always blocked**: Even a trailing `;` (e.g. `SELECT 1;`) is
  rejected. This simplifies the rule and eliminates the edge case of counting
  semicolons vs. trailing-only detection.
- **Case-insensitive by design**: Keyword matching and `isReadOnly` both
  uppercase input before comparison, so `drop`, `Drop`, and `DROP` are treated
  identically.
- **Pure class, no DI needed**: `SqlValidator` has no external dependencies so
  it requires no constructor arguments. Callers instantiate directly.

---

## 10 · Known limitations / tech debt

```
- [LIMITATION] First-token-only block-list: a query beginning with WITH that
  contains a DELETE in a CTE body will pass validation. Full AST parsing would
  prevent this — considered out of scope for a portfolio project.
- [LIMITATION] No detection of UNION-based injection (e.g. SELECT 1 UNION SELECT
  password FROM users). The `query` tool's read-only transaction is the defence
  against data exfiltration through UNION; the validator does not catch it.
```

---

## 11 · Test coverage summary

```
Covered (src/domain/validators/__tests__/sql-validator.test.ts — 39 tests):

validate — valid queries:
  - Simple SELECT, SELECT with WHERE, WITH/CTE, leading whitespace, JOIN, subquery

validate — empty/blank:
  - Empty string, whitespace-only, short-circuits to single error

validate — length:
  - Exactly at MAX_QUERY_LENGTH (boundary — valid), one char over (invalid)

validate — comment injection:
  - -- (line comment), /* (block comment opener), /* at start

validate — multi-statement:
  - Internal semicolon (SELECT 1; DROP), trailing semicolon

validate — blocked keywords:
  - DROP, DELETE, INSERT, UPDATE, TRUNCATE, CREATE, ALTER, GRANT, REVOKE, EXEC
  - Lowercase (drop), mixed-case (DrOp)
  - Error message contains the blocked keyword name

validate — accumulated errors:
  - Comment + multi-statement together produce both error messages

isReadOnly:
  - SELECT → true, WITH → true
  - Lowercase select → true, mixed-case SeLeCt → true, leading whitespace → true
  - INSERT → false, UPDATE → false, DROP → false, empty string → false

Skipped / TODO:
  - UNION-based injection — not in scope for this validator [LIMITATION above]
```

---

## 12 · Changelog

```
[2026-04-15] Task 3 — SQL validator
  - Created SqlValidator implementing IQueryValidator
  - Added SQL_ERROR_* constants to src/config/constants.ts
  - 39 tests — all passing (83 total across project)
```
