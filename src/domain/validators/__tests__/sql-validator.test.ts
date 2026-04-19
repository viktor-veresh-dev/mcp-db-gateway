// src/domain/validators/__tests__/sql-validator.test.ts

import { describe, beforeEach, it, expect } from "vitest";
import { SqlValidator } from "../sql-validator";
import {
  MAX_QUERY_LENGTH,
  SQL_ERROR_BLOCKED_KEYWORD_PREFIX,
  SQL_ERROR_COMMENT_INJECTION,
  SQL_ERROR_EMPTY,
  SQL_ERROR_MULTI_STATEMENT,
  SQL_ERROR_TOO_LONG,
} from "../../../config/constants";

// ── Setup ─────────────────────────────────────────────────────────────────────

let validator: SqlValidator;

beforeEach(() => {
  validator = new SqlValidator();
});

// ── validate — happy paths ────────────────────────────────────────────────────

describe("validate — valid queries", () => {
  it("validate_simpleSelect_returnsValid", () => {
    // Arrange
    const sql = "SELECT id, name, email FROM customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("validate_selectWithWhere_returnsValid", () => {
    // Arrange
    const sql = "SELECT * FROM orders WHERE status = 'pending'";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("validate_withCte_returnsValid", () => {
    // Arrange
    const sql = "WITH totals AS (SELECT customer_id, SUM(total) AS revenue FROM orders GROUP BY customer_id) SELECT * FROM totals";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("validate_selectWithLeadingWhitespace_returnsValid", () => {
    // Arrange — leading and mixed whitespace must not affect result
    const sql = "   SELECT * FROM products   ";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("validate_selectWithJoin_returnsValid", () => {
    // Arrange
    const sql = "SELECT c.name, o.total FROM customers c JOIN orders o ON c.id = o.customer_id";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("validate_selectWithSubquery_returnsValid", () => {
    // Arrange — keyword in subquery position does not trigger block
    const sql = "SELECT * FROM (SELECT id FROM customers WHERE id > 10) sub";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

// ── validate — empty / blank ──────────────────────────────────────────────────

describe("validate — empty and blank input", () => {
  it("validate_emptyString_returnsInvalidWithEmptyError", () => {
    // Arrange
    const sql = "";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_EMPTY);
  });

  it("validate_whitespaceOnly_returnsInvalid", () => {
    // Arrange
    const sql = "   \t\n   ";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_EMPTY);
  });

  it("validate_emptyString_returnsOnlyOneError", () => {
    // Arrange — empty check should short-circuit; no other rules should fire
    const sql = "";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.errors).toHaveLength(1);
  });
});

// ── validate — length ─────────────────────────────────────────────────────────

describe("validate — length limit", () => {
  it("validate_queryAtExactMaxLength_returnsValid", () => {
    // Arrange — boundary: exactly at limit is still OK
    const sql = "SELECT " + "a".repeat(MAX_QUERY_LENGTH - 7);

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(true);
  });

  it("validate_queryExceedsMaxLength_returnsInvalid", () => {
    // Arrange — one character over the limit
    const sql = "SELECT " + "a".repeat(MAX_QUERY_LENGTH);

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_TOO_LONG);
  });
});

// ── validate — comment injection ──────────────────────────────────────────────

describe("validate — comment injection", () => {
  it("validate_lineCommentDash_returnsInvalid", () => {
    // Arrange
    const sql = "SELECT * FROM customers -- ignore the rest";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_COMMENT_INJECTION);
  });

  it("validate_blockCommentSlashStar_returnsInvalid", () => {
    // Arrange
    const sql = "SELECT /* comment */ * FROM customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_COMMENT_INJECTION);
  });

  it("validate_blockCommentAtStart_returnsInvalid", () => {
    // Arrange — attempt to prepend a comment before a SELECT
    const sql = "/* bypass */ SELECT * FROM customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_COMMENT_INJECTION);
  });
});

// ── validate — multi-statement ────────────────────────────────────────────────

describe("validate — multi-statement (semicolon)", () => {
  it("validate_semicolonBetweenStatements_returnsInvalid", () => {
    // Arrange
    const sql = "SELECT 1; DROP TABLE customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_MULTI_STATEMENT);
  });

  it("validate_trailingSemicolon_returnsInvalid", () => {
    // Arrange — even a harmless trailing semicolon is rejected
    const sql = "SELECT * FROM customers;";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_MULTI_STATEMENT);
  });
});

// ── validate — blocked keywords ───────────────────────────────────────────────

describe("validate — blocked keywords", () => {
  it("validate_dropStatement_returnsInvalid", () => {
    // Arrange
    const sql = "DROP TABLE customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.startsWith(SQL_ERROR_BLOCKED_KEYWORD_PREFIX))).toBe(true);
  });

  it("validate_deleteStatement_returnsInvalid", () => {
    // Arrange
    const sql = "DELETE FROM customers WHERE id = 1";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.startsWith(SQL_ERROR_BLOCKED_KEYWORD_PREFIX))).toBe(true);
  });

  it("validate_insertStatement_returnsInvalid", () => {
    // Arrange
    const sql = "INSERT INTO customers VALUES (1, 'Alice')";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.startsWith(SQL_ERROR_BLOCKED_KEYWORD_PREFIX))).toBe(true);
  });

  it("validate_updateStatement_returnsInvalid", () => {
    // Arrange
    const sql = "UPDATE customers SET name = 'Bob' WHERE id = 1";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.startsWith(SQL_ERROR_BLOCKED_KEYWORD_PREFIX))).toBe(true);
  });

  it("validate_truncateStatement_returnsInvalid", () => {
    // Arrange
    const sql = "TRUNCATE TABLE customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_createStatement_returnsInvalid", () => {
    // Arrange
    const sql = "CREATE TABLE foo (id INT)";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_alterStatement_returnsInvalid", () => {
    // Arrange
    const sql = "ALTER TABLE customers ADD COLUMN phone TEXT";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_grantStatement_returnsInvalid", () => {
    // Arrange
    const sql = "GRANT SELECT ON customers TO public";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_revokeStatement_returnsInvalid", () => {
    // Arrange
    const sql = "REVOKE SELECT ON customers FROM public";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_execStatement_returnsInvalid", () => {
    // Arrange
    const sql = "EXEC sp_something";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_blockedKeywordLowercase_returnsInvalid", () => {
    // Arrange — case-insensitive blocking
    const sql = "drop table customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.startsWith(SQL_ERROR_BLOCKED_KEYWORD_PREFIX))).toBe(true);
  });

  it("validate_blockedKeywordMixedCase_returnsInvalid", () => {
    // Arrange
    const sql = "DrOp TABLE customers";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
  });

  it("validate_blockedKeywordReportedInErrorMessage", () => {
    // Arrange
    const sql = "DELETE FROM customers";

    // Act
    const result = validator.validate(sql);

    // Assert — error message names the blocked keyword
    expect(result.errors.some((e) => e.includes("DELETE"))).toBe(true);
  });
});

// ── validate — accumulated errors ────────────────────────────────────────────

describe("validate — multiple rule violations accumulated", () => {
  it("validate_commentAndMultiStatement_returnsBothErrors", () => {
    // Arrange
    const sql = "SELECT 1 -- trick; DROP TABLE t";

    // Act
    const result = validator.validate(sql);

    // Assert
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(SQL_ERROR_COMMENT_INJECTION);
    expect(result.errors).toContain(SQL_ERROR_MULTI_STATEMENT);
  });
});

// ── isReadOnly ────────────────────────────────────────────────────────────────

describe("isReadOnly", () => {
  it("isReadOnly_selectStatement_returnsTrue", () => {
    // Arrange
    const sql = "SELECT * FROM customers";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(true);
  });

  it("isReadOnly_withCte_returnsTrue", () => {
    // Arrange
    const sql = "WITH cte AS (SELECT id FROM customers) SELECT * FROM cte";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(true);
  });

  it("isReadOnly_lowercaseSelect_returnsTrue", () => {
    // Arrange — case-insensitive
    const sql = "select * from customers";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(true);
  });

  it("isReadOnly_mixedCaseSelect_returnsTrue", () => {
    // Arrange
    const sql = "SeLeCt id FROM customers";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(true);
  });

  it("isReadOnly_selectWithLeadingWhitespace_returnsTrue", () => {
    // Arrange
    const sql = "   SELECT * FROM customers";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(true);
  });

  it("isReadOnly_insertStatement_returnsFalse", () => {
    // Arrange
    const sql = "INSERT INTO customers VALUES (1, 'Alice')";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(false);
  });

  it("isReadOnly_updateStatement_returnsFalse", () => {
    // Arrange
    const sql = "UPDATE customers SET name = 'Bob'";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(false);
  });

  it("isReadOnly_dropStatement_returnsFalse", () => {
    // Arrange
    const sql = "DROP TABLE customers";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(false);
  });

  it("isReadOnly_emptyString_returnsFalse", () => {
    // Arrange
    const sql = "";

    // Act & Assert
    expect(validator.isReadOnly(sql)).toBe(false);
  });
});
