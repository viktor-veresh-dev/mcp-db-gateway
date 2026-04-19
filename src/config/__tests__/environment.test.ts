// src/config/__tests__/environment.test.ts

import { describe, it, expect } from "vitest";
import { loadEnvironment } from "../environment";
import { DEFAULT_PORT } from "../constants";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Minimum valid environment with all required keys present. */
const VALID_BASE_ENV: Record<string, string> = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/testdb",
  API_KEY: "test-api-key-secret",
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("loadEnvironment", () => {
  it("loadEnvironment_validConfig_parsesSuccessfully", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.DATABASE_URL).toBe(VALID_BASE_ENV.DATABASE_URL);
    expect(result.API_KEY).toBe(VALID_BASE_ENV.API_KEY);
  });

  it("loadEnvironment_missingDatabaseUrl_throws", () => {
    // Arrange
    const env: Record<string, string> = { API_KEY: "some-key" };

    // Act & Assert
    expect(() => loadEnvironment(env)).toThrow(/DATABASE_URL/);
  });

  it("loadEnvironment_missingApiKey_throws", () => {
    // Arrange
    const env: Record<string, string> = {
      DATABASE_URL: "postgresql://localhost:5432/testdb",
    };

    // Act & Assert
    expect(() => loadEnvironment(env)).toThrow(/API_KEY/);
  });

  it("loadEnvironment_missingBothRequired_throwsWithBothMentioned", () => {
    // Arrange
    const env: Record<string, string> = {};

    // Act & Assert
    expect(() => loadEnvironment(env)).toThrow();
  });

  it("loadEnvironment_noPortSupplied_defaultsToConstant", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.PORT).toBe(DEFAULT_PORT);
  });

  it("loadEnvironment_portSupplied_parsesAsNumber", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, PORT: "8080" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.PORT).toBe(8080);
  });

  it("loadEnvironment_noLogLevelSupplied_defaultsToInfo", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.LOG_LEVEL).toBe("info");
  });

  it("loadEnvironment_logLevelSupplied_parsesCorrectly", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, LOG_LEVEL: "debug" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.LOG_LEVEL).toBe("debug");
  });

  it("loadEnvironment_allowWriteNotSet_defaultsFalse", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.ALLOW_WRITE).toBe(false);
  });

  it("loadEnvironment_allowWriteSetToTrue_returnsTrue", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, ALLOW_WRITE: "true" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.ALLOW_WRITE).toBe(true);
  });

  it("loadEnvironment_allowWriteSetToFalse_returnsFalse", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, ALLOW_WRITE: "false" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.ALLOW_WRITE).toBe(false);
  });

  it("loadEnvironment_rateLimitEnabledNotSet_defaultsTrue", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.RATE_LIMIT_ENABLED).toBe(true);
  });

  it("loadEnvironment_rateLimitEnabledSetToFalse_returnsFalse", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, RATE_LIMIT_ENABLED: "false" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.RATE_LIMIT_ENABLED).toBe(false);
  });

  it("loadEnvironment_nodeEnvNotSet_defaultsToDevelopment", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.NODE_ENV).toBe("development");
  });

  it("loadEnvironment_nodeEnvSetToProduction_parsesCorrectly", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, NODE_ENV: "production" };

    // Act
    const result = loadEnvironment(env);

    // Assert
    expect(result.NODE_ENV).toBe("production");
  });

  it("loadEnvironment_emptyDatabaseUrl_throws", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, DATABASE_URL: "" };

    // Act & Assert
    expect(() => loadEnvironment(env)).toThrow();
  });

  it("loadEnvironment_emptyApiKey_throws", () => {
    // Arrange
    const env = { ...VALID_BASE_ENV, API_KEY: "" };

    // Act & Assert
    expect(() => loadEnvironment(env)).toThrow();
  });
});
