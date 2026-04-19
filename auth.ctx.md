# ApiKeyAuth — Context File
**File**: `src/infrastructure/auth/api-key-auth.ts`
**Layer**: Infrastructure
**Pattern(s)**: Strategy (injectable auth guard)
**Last updated**: 2026-04-15
**Updated by session**: Task 5 — Auth and rate limiting

---

## 1 · Purpose

Guards every tool call by comparing the caller-supplied API key against the
configured expected value. Uses `crypto.timingSafeEqual` to prevent timing
oracle attacks. Throws `AuthenticationError` for any mismatch so tool handlers
can handle auth uniformly without inspecting return values.

Does NOT: issue tokens, manage sessions, or log the key value.

---

## 2 · Public interface

```
ApiKeyAuth(validApiKey: string)
void  validate(providedKey: string | undefined)
        — throws AuthenticationError if key is absent, empty, or wrong
        — returns void on success (no truthy/falsy ambiguity)
```

---

## 3 · Constructor / factory dependencies

```
crypto (Node built-in)   — timingSafeEqual for constant-time comparison
```

---

## 4 · Constants used

```
AUTH_ERROR_MISSING_KEY   src/config/constants.ts   — message when key is absent/empty
AUTH_ERROR_INVALID_KEY   src/config/constants.ts   — message when key doesn't match
```

---

## 5 · Data models / DTOs

None. Input is `string | undefined`; output is `void` or `AuthenticationError`.

---

## 6 · Events emitted / consumed

None.

---

## 7 · Connections to other modules

```
Depends on:
  - src/domain/models/tool-error.model.ts   (AuthenticationError)
  - src/config/constants.ts

Depended on by:
  - src/application/tools/*.tool.ts  (Task 6) — calls auth.validate() at start of each handler
  - src/transport/mcp-server.ts      (Task 7) — injected as constructor arg
```

---

## 8 · Error types thrown

```
AuthenticationError  — key absent, empty string, or content/length mismatch
```

---

## 9 · Design decisions & constraints

- **Constant-time comparison**: buffers are padded to equal length before
  `timingSafeEqual` — the function throws on unequal-length inputs. Content
  check runs first (constant-time); length check runs second (O(1) integer
  compare) to prevent short-circuiting on key content.
- **`validate` returns `void`**: avoids the pattern where callers check a
  boolean return value and accidentally invert the check. Throwing is
  unambiguous — if it didn't throw, auth passed.
- **Never log the key**: both the expected key (stored in a Buffer) and the
  provided key are never logged, even at DEBUG level.

---

## 10 · Known limitations / tech debt

None. Simple, single-purpose class.

---

## 11 · Test coverage summary

```
Covered (src/infrastructure/auth/__tests__/api-key-auth.test.ts — 15 tests):
  - Correct key: no throw, returns void
  - Missing (undefined): throws AuthenticationError with missing-key message
  - Empty string: throws AuthenticationError with missing-key message
  - Wrong key: throws AuthenticationError with invalid-key message
  - Key with extra chars (longer): throws
  - Key with missing chars (shorter, tests padding path): throws
  - Key that is a prefix of valid: throws
  - Same length, wrong content: throws
  - Whitespace-only key: throws
  - instanceof and error code verified
```

---

## 12 · Changelog

```
[2026-04-15] Task 5 — Auth and rate limiting
  - Created ApiKeyAuth with timingSafeEqual comparison
  - Added AUTH_ERROR_MISSING_KEY, AUTH_ERROR_INVALID_KEY to constants.ts
  - 15 tests passing
```
