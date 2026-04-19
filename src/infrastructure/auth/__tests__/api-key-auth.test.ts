// src/infrastructure/auth/__tests__/api-key-auth.test.ts

import { describe, it, expect } from "vitest";
import { ApiKeyAuth } from "../api-key-auth";
import { AuthenticationError } from "../../../domain/models/tool-error.model";
import { AUTH_ERROR_INVALID_KEY, AUTH_ERROR_MISSING_KEY } from "../../../config/constants";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const VALID_KEY = "super-secret-api-key-abc123";

// ── validate — valid key ──────────────────────────────────────────────────────

describe("validate — valid key", () => {
  it("validate_correctKey_doesNotThrow", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(VALID_KEY)).not.toThrow();
  });

  it("validate_correctKey_returnsVoid", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act
    const result = auth.validate(VALID_KEY);

    // Assert
    expect(result).toBeUndefined();
  });
});

// ── validate — missing key ────────────────────────────────────────────────────

describe("validate — missing key", () => {
  it("validate_undefinedKey_throwsAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(undefined)).toThrow(AuthenticationError);
  });

  it("validate_undefinedKey_errorMessageIndicatesMissing", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(undefined)).toThrow(AUTH_ERROR_MISSING_KEY);
  });

  it("validate_emptyString_throwsAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate("")).toThrow(AuthenticationError);
  });

  it("validate_emptyString_errorMessageIndicatesMissing", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate("")).toThrow(AUTH_ERROR_MISSING_KEY);
  });
});

// ── validate — invalid key ────────────────────────────────────────────────────

describe("validate — invalid key", () => {
  it("validate_wrongKey_throwsAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate("wrong-key")).toThrow(AuthenticationError);
  });

  it("validate_wrongKey_errorMessageIndicatesInvalid", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate("wrong-key")).toThrow(AUTH_ERROR_INVALID_KEY);
  });

  it("validate_keyWithExtraCharacters_throwsAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(VALID_KEY + "x")).toThrow(AuthenticationError);
  });

  it("validate_keyWithMissingCharacters_throwsAuthenticationError", () => {
    // Arrange — shorter key; exercises the padding path in timingSafeCompare
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(VALID_KEY.slice(0, -1))).toThrow(AuthenticationError);
  });

  it("validate_keyThatIsPrefixOfValid_throwsAuthenticationError", () => {
    // Arrange — same prefix, different length
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(VALID_KEY.slice(0, 10))).toThrow(AuthenticationError);
  });

  it("validate_correctLengthWrongContent_throwsAuthenticationError", () => {
    // Arrange — same length as valid key but different content
    const sameLength = "x".repeat(VALID_KEY.length);
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate(sameLength)).toThrow(AuthenticationError);
  });

  it("validate_whitespaceKey_throwsAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act & Assert
    expect(() => auth.validate("   ")).toThrow(AuthenticationError);
  });
});

// ── error type check ──────────────────────────────────────────────────────────

describe("validate — error hierarchy", () => {
  it("validate_invalidKey_thrownErrorIsInstanceOfAuthenticationError", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act
    let caughtError: unknown;
    try {
      auth.validate("bad");
    } catch (err) {
      caughtError = err;
    }

    // Assert
    expect(caughtError).toBeInstanceOf(AuthenticationError);
  });

  it("validate_invalidKey_errorCodeIsCorrect", () => {
    // Arrange
    const auth = new ApiKeyAuth(VALID_KEY);

    // Act
    let caughtError: unknown;
    try {
      auth.validate("bad");
    } catch (err) {
      caughtError = err;
    }

    // Assert
    expect((caughtError as AuthenticationError).code).toBe("AUTHENTICATION_ERROR");
  });
});
