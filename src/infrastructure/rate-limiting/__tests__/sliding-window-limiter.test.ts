// src/infrastructure/rate-limiting/__tests__/sliding-window-limiter.test.ts

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { SlidingWindowLimiter } from "../sliding-window-limiter";

// ── Setup ─────────────────────────────────────────────────────────────────────

const WINDOW_MS = 60_000;   // 60 s
const MAX_REQUESTS = 5;

let limiter: SlidingWindowLimiter;

beforeEach(() => {
  vi.useFakeTimers();
  limiter = new SlidingWindowLimiter(WINDOW_MS, MAX_REQUESTS);
});

afterEach(() => {
  vi.useRealTimers();
});

// ── isAllowed — under limit ───────────────────────────────────────────────────

describe("isAllowed — under limit", () => {
  it("isAllowed_firstRequest_returnsTrue", () => {
    // Arrange & Act & Assert
    expect(limiter.isAllowed("client-1")).toBe(true);
  });

  it("isAllowed_requestsUnderLimit_allReturnTrue", () => {
    // Arrange
    const results: boolean[] = [];

    // Act
    for (let i = 0; i < MAX_REQUESTS - 1; i++) {
      results.push(limiter.isAllowed("client-1"));
    }

    // Assert
    expect(results.every(Boolean)).toBe(true);
  });

  it("isAllowed_exactlyAtLimit_lastRequestReturnsFalse", () => {
    // Arrange — fill up the quota
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }

    // Act — one more
    const result = limiter.isAllowed("client-1");

    // Assert
    expect(result).toBe(false);
  });
});

// ── isAllowed — at/over limit ─────────────────────────────────────────────────

describe("isAllowed — at limit", () => {
  it("isAllowed_quotaExhausted_returnsFalse", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }

    // Act & Assert
    expect(limiter.isAllowed("client-1")).toBe(false);
  });

  it("isAllowed_quotaExhausted_multipleCallsAllReturnFalse", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }

    // Act
    const results = [
      limiter.isAllowed("client-1"),
      limiter.isAllowed("client-1"),
      limiter.isAllowed("client-1"),
    ];

    // Assert
    expect(results.every((r) => r === false)).toBe(true);
  });
});

// ── isAllowed — window expiry ─────────────────────────────────────────────────

describe("isAllowed — window expiry", () => {
  it("isAllowed_afterWindowExpiry_quotaResetsAndAllowsRequests", () => {
    // Arrange — exhaust the quota
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }
    expect(limiter.isAllowed("client-1")).toBe(false);

    // Act — advance time past the full window
    vi.advanceTimersByTime(WINDOW_MS + 1);

    // Assert — all old timestamps are expired, quota fully restored
    expect(limiter.isAllowed("client-1")).toBe(true);
  });

  it("isAllowed_partialWindowExpiry_onlyExpiredSlotsReclaimed", () => {
    // Arrange — use 3 slots, wait for them to expire, use 2 more
    for (let i = 0; i < 3; i++) {
      limiter.isAllowed("client-1");
    }

    vi.advanceTimersByTime(WINDOW_MS + 1); // expire the first 3

    for (let i = 0; i < 2; i++) {
      limiter.isAllowed("client-1"); // use 2 fresh slots
    }

    // Act — should still have MAX_REQUESTS - 2 = 3 remaining slots
    const results: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      results.push(limiter.isAllowed("client-1"));
    }

    // Assert
    expect(results.every(Boolean)).toBe(true);
  });
});

// ── isAllowed — client isolation ──────────────────────────────────────────────

describe("isAllowed — client isolation", () => {
  it("isAllowed_differentClientIds_countsAreIndependent", () => {
    // Arrange — exhaust client-A
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-A");
    }

    // Act & Assert — client-B is unaffected
    expect(limiter.isAllowed("client-B")).toBe(true);
  });

  it("isAllowed_clientAExhausted_clientBStillAtFull", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-A");
    }

    // Act
    const clientBResults: boolean[] = [];
    for (let i = 0; i < MAX_REQUESTS; i++) {
      clientBResults.push(limiter.isAllowed("client-B"));
    }

    // Assert — client-B gets its own full quota
    expect(clientBResults.every(Boolean)).toBe(true);
  });
});

// ── getRemainingRequests ──────────────────────────────────────────────────────

describe("getRemainingRequests", () => {
  it("getRemainingRequests_noRequests_returnsMaxRequests", () => {
    // Arrange & Act & Assert
    expect(limiter.getRemainingRequests("client-1")).toBe(MAX_REQUESTS);
  });

  it("getRemainingRequests_afterOneRequest_returnsMaxMinusOne", () => {
    // Arrange
    limiter.isAllowed("client-1");

    // Act & Assert
    expect(limiter.getRemainingRequests("client-1")).toBe(MAX_REQUESTS - 1);
  });

  it("getRemainingRequests_quotaExhausted_returnsZero", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }

    // Act & Assert
    expect(limiter.getRemainingRequests("client-1")).toBe(0);
  });

  it("getRemainingRequests_doesNotConsumeASlot", () => {
    // Arrange — fill to one slot remaining
    for (let i = 0; i < MAX_REQUESTS - 1; i++) {
      limiter.isAllowed("client-1");
    }

    // Act — peek remaining multiple times
    limiter.getRemainingRequests("client-1");
    limiter.getRemainingRequests("client-1");

    // Assert — still 1 slot available, not 0
    expect(limiter.getRemainingRequests("client-1")).toBe(1);
    expect(limiter.isAllowed("client-1")).toBe(true);
  });

  it("getRemainingRequests_afterWindowExpiry_returnsMaxRequests", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }

    // Act
    vi.advanceTimersByTime(WINDOW_MS + 1);

    // Assert
    expect(limiter.getRemainingRequests("client-1")).toBe(MAX_REQUESTS);
  });
});

// ── reset ─────────────────────────────────────────────────────────────────────

describe("reset", () => {
  it("reset_exhaustedClient_restoresFullQuota", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-1");
    }
    expect(limiter.isAllowed("client-1")).toBe(false);

    // Act
    limiter.reset("client-1");

    // Assert
    expect(limiter.isAllowed("client-1")).toBe(true);
    expect(limiter.getRemainingRequests("client-1")).toBe(MAX_REQUESTS - 1);
  });

  it("reset_clientWithNoHistory_doesNotThrow", () => {
    // Arrange & Act & Assert
    expect(() => limiter.reset("unknown-client")).not.toThrow();
  });

  it("reset_onlyResetsTargetClient_otherClientsUnaffected", () => {
    // Arrange
    for (let i = 0; i < MAX_REQUESTS; i++) {
      limiter.isAllowed("client-A");
      limiter.isAllowed("client-B");
    }

    // Act — reset only client-A
    limiter.reset("client-A");

    // Assert — client-A has full quota, client-B is still exhausted
    expect(limiter.isAllowed("client-A")).toBe(true);
    expect(limiter.isAllowed("client-B")).toBe(false);
  });

  it("reset_calledTwice_isIdempotent", () => {
    // Arrange
    limiter.isAllowed("client-1");

    // Act
    limiter.reset("client-1");
    limiter.reset("client-1");

    // Assert
    expect(limiter.getRemainingRequests("client-1")).toBe(MAX_REQUESTS);
  });
});
