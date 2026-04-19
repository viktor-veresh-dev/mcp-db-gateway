# SlidingWindowLimiter — Context File
**File**: `src/infrastructure/rate-limiting/sliding-window-limiter.ts`
**Layer**: Infrastructure
**Pattern(s)**: Strategy (implements IRateLimiter)
**Last updated**: 2026-04-15
**Updated by session**: Task 5 — Auth and rate limiting

---

## 1 · Purpose

Enforces per-client request quotas using an in-memory sliding window algorithm.
Stores a `Map<clientId, number[]>` of request timestamps and prunes expired
entries on every access — no background timer needed.

Does NOT persist state, share state across processes, or recover from restarts.
[DEBT-001]: see limitations below.

---

## 2 · Public interface

```
SlidingWindowLimiter(windowMs: number, maxRequests: number)
boolean  isAllowed(clientId: string)             — prune + check + record; false when quota exhausted
number   getRemainingRequests(clientId: string)  — prune + peek; does NOT record a request
void     reset(clientId: string)                 — delete client entry; idempotent
```

---

## 3 · Constructor / factory dependencies

None. Pure in-memory class — no external dependencies.

---

## 4 · Constants used

`windowMs` and `maxRequests` are passed by the caller from:
```
RATE_LIMIT_WINDOW_MS       src/config/constants.ts   — 60_000 ms
RATE_LIMIT_MAX_REQUESTS    src/config/constants.ts   — 30
```

---

## 5 · Data models / DTOs

Internal: `Map<string, number[]>` — clientId → sorted ms-since-epoch timestamps.

---

## 6 · Events emitted / consumed

None.

---

## 7 · Connections to other modules

```
Depends on:
  - src/domain/interfaces/rate-limiter.interface.ts  (implements IRateLimiter)

Depended on by:
  - src/application/tools/*.tool.ts  (Task 6) — isAllowed() checked at start of each handler
  - src/transport/mcp-server.ts      (Task 7) — injected as constructor arg
```

---

## 8 · Error types thrown

None. `SlidingWindowLimiter` does not throw — callers check `isAllowed()` and
throw `RateLimitError` themselves.

---

## 9 · Design decisions & constraints

- **Pruning on access**: expired timestamps are removed on every `isAllowed()`
  and `getRemainingRequests()` call. No background cleanup needed, no memory
  accumulation for inactive clients.
- **`isAllowed` is read-modify-write**: checking and recording happen atomically
  (synchronous, single-threaded Node.js — no race conditions).
- **`getRemainingRequests` is read-only**: it prunes and writes back the pruned
  list (to prevent unbounded growth) but never adds a timestamp.
- **`reset` is idempotent**: `Map.delete` on a missing key is a no-op.

---

## 10 · Known limitations / tech debt

```
[DEBT-001] In-memory only — state resets on process restart. Does not scale
           horizontally across multiple server instances. A Redis-backed
           implementation (e.g. using Redis ZRANGEBYSCORE + ZADD) would be
           the production fix.
```

---

## 11 · Test coverage summary

```
Covered (src/infrastructure/rate-limiting/__tests__/sliding-window-limiter.test.ts — 18 tests):
  isAllowed: first request → true; N-1 requests → all true; N requests → last false;
             quota exhausted → multiple false; after window expiry → true again;
             partial expiry reclaims only expired slots
  client isolation: exhausting A does not affect B; B gets full quota independently
  getRemainingRequests: no history → max; after 1 → max-1; exhausted → 0;
                        does not consume a slot (peek is read-only);
                        after window expiry → max
  reset: exhausted client → full quota restored; unknown client → no throw;
         resets only target (other clients unaffected); twice → idempotent
```

---

## 12 · Changelog

```
[2026-04-15] Task 5 — Auth and rate limiting
  - Created SlidingWindowLimiter implementing IRateLimiter
  - 18 tests using vi.useFakeTimers() for time-dependent scenarios
  - 140 tests total across project (all passing)
```
