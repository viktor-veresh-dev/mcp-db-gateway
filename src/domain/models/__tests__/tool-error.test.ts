// src/domain/models/__tests__/tool-error.test.ts

import { describe, it, expect } from "vitest";
import {
  AuthenticationError,
  DatabaseConnectionError,
  QueryTimeoutError,
  RateLimitError,
  ToolError,
  ValidationError,
} from "../tool-error.model";
import {
  ERROR_CODE_AUTHENTICATION,
  ERROR_CODE_DATABASE_CONNECTION,
  ERROR_CODE_QUERY_TIMEOUT,
  ERROR_CODE_RATE_LIMIT,
  ERROR_CODE_TOOL,
  ERROR_CODE_VALIDATION,
} from "../../../config/constants";

// ── ToolError base class ──────────────────────────────────────────────────────

describe("ToolError", () => {
  it("ToolError_constructed_setsMessageCorrectly", () => {
    // Arrange & Act
    const error = new ToolError("something went wrong", ERROR_CODE_TOOL);

    // Assert
    expect(error.message).toBe("something went wrong");
  });

  it("ToolError_constructed_setsCodeCorrectly", () => {
    // Arrange & Act
    const error = new ToolError("msg", "CUSTOM_CODE");

    // Assert
    expect(error.code).toBe("CUSTOM_CODE");
  });

  it("ToolError_noCodeProvided_usesDefaultToolErrorCode", () => {
    // Arrange & Act
    const error = new ToolError("msg");

    // Assert
    expect(error.code).toBe(ERROR_CODE_TOOL);
  });

  it("ToolError_constructed_isInstanceOfError", () => {
    // Arrange & Act
    const error = new ToolError("msg", ERROR_CODE_TOOL);

    // Assert
    expect(error).toBeInstanceOf(Error);
  });

  it("ToolError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new ToolError("msg", ERROR_CODE_TOOL);

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("ToolError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new ToolError("msg", ERROR_CODE_TOOL);

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).not.toBe("");
  });

  it("ToolError_constructed_stackContainsErrorName", () => {
    // Arrange & Act
    const error = new ToolError("msg", ERROR_CODE_TOOL);

    // Assert
    expect(error.stack).toContain("ToolError");
  });

  it("ToolError_constructed_nameMatchesClassName", () => {
    // Arrange & Act
    const error = new ToolError("msg", ERROR_CODE_TOOL);

    // Assert
    expect(error.name).toBe("ToolError");
  });
});

// ── ValidationError ───────────────────────────────────────────────────────────

describe("ValidationError", () => {
  it("ValidationError_constructed_setsCorrectCode", () => {
    // Arrange & Act
    const error = new ValidationError("sql is too long");

    // Assert
    expect(error.code).toBe(ERROR_CODE_VALIDATION);
  });

  it("ValidationError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new ValidationError("msg");

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("ValidationError_constructed_isInstanceOfError", () => {
    // Arrange & Act
    const error = new ValidationError("msg");

    // Assert
    expect(error).toBeInstanceOf(Error);
  });

  it("ValidationError_constructed_preservesMessage", () => {
    // Arrange & Act
    const error = new ValidationError("DROP TABLE is not allowed");

    // Assert
    expect(error.message).toBe("DROP TABLE is not allowed");
  });

  it("ValidationError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new ValidationError("msg");

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).toContain("ValidationError");
  });
});

// ── QueryTimeoutError ─────────────────────────────────────────────────────────

describe("QueryTimeoutError", () => {
  it("QueryTimeoutError_constructed_setsCorrectCode", () => {
    // Arrange & Act
    const error = new QueryTimeoutError("query exceeded 15s");

    // Assert
    expect(error.code).toBe(ERROR_CODE_QUERY_TIMEOUT);
  });

  it("QueryTimeoutError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new QueryTimeoutError("msg");

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("QueryTimeoutError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new QueryTimeoutError("msg");

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).toContain("QueryTimeoutError");
  });
});

// ── RateLimitError ────────────────────────────────────────────────────────────

describe("RateLimitError", () => {
  it("RateLimitError_constructed_setsCorrectCode", () => {
    // Arrange & Act
    const error = new RateLimitError("30 requests per minute exceeded");

    // Assert
    expect(error.code).toBe(ERROR_CODE_RATE_LIMIT);
  });

  it("RateLimitError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new RateLimitError("msg");

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("RateLimitError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new RateLimitError("msg");

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).toContain("RateLimitError");
  });
});

// ── AuthenticationError ───────────────────────────────────────────────────────

describe("AuthenticationError", () => {
  it("AuthenticationError_constructed_setsCorrectCode", () => {
    // Arrange & Act
    const error = new AuthenticationError("invalid API key");

    // Assert
    expect(error.code).toBe(ERROR_CODE_AUTHENTICATION);
  });

  it("AuthenticationError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new AuthenticationError("msg");

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("AuthenticationError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new AuthenticationError("msg");

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).toContain("AuthenticationError");
  });
});

// ── DatabaseConnectionError ───────────────────────────────────────────────────

describe("DatabaseConnectionError", () => {
  it("DatabaseConnectionError_constructed_setsCorrectCode", () => {
    // Arrange & Act
    const error = new DatabaseConnectionError("pool exhausted");

    // Assert
    expect(error.code).toBe(ERROR_CODE_DATABASE_CONNECTION);
  });

  it("DatabaseConnectionError_constructed_isInstanceOfToolError", () => {
    // Arrange & Act
    const error = new DatabaseConnectionError("msg");

    // Assert
    expect(error).toBeInstanceOf(ToolError);
  });

  it("DatabaseConnectionError_constructed_hasStackTrace", () => {
    // Arrange & Act
    const error = new DatabaseConnectionError("msg");

    // Assert
    expect(error.stack).toBeDefined();
    expect(error.stack).toContain("DatabaseConnectionError");
  });
});

// ── Cross-cutting: instanceof discrimination ──────────────────────────────────

describe("ToolError instanceof discrimination", () => {
  it("allSubclasses_caughtAsToolError_discriminatesViaCode", () => {
    // Arrange
    const errors: ToolError[] = [
      new ValidationError("v"),
      new QueryTimeoutError("q"),
      new RateLimitError("r"),
      new AuthenticationError("a"),
      new DatabaseConnectionError("d"),
    ];

    const expectedCodes = [
      ERROR_CODE_VALIDATION,
      ERROR_CODE_QUERY_TIMEOUT,
      ERROR_CODE_RATE_LIMIT,
      ERROR_CODE_AUTHENTICATION,
      ERROR_CODE_DATABASE_CONNECTION,
    ];

    // Act & Assert
    errors.forEach((error, index) => {
      expect(error).toBeInstanceOf(ToolError);
      expect(error.code).toBe(expectedCodes[index]);
    });
  });

  it("ValidationError_notInstanceOf_QueryTimeoutError", () => {
    // Arrange & Act
    const error = new ValidationError("msg");

    // Assert — subclasses must NOT be cross-assignable
    expect(error).not.toBeInstanceOf(QueryTimeoutError);
  });
});
