// src/domain/validators/sql-validator.ts

/**
 * Concrete implementation of IQueryValidator.
 * Performs syntactic safety checks on raw SQL strings before they reach the
 * database. This is NOT a full SQL parser — it is a best-effort guard against
 * obvious misuse. A validating connector is the second line of defence.
 *
 * Pattern: Strategy (implements IQueryValidator)
 */

import { ValidationResult } from "../../types/mcp.types";
import { IQueryValidator } from "../interfaces/query-validator.interface";
import {
  ALLOWED_QUERY_TYPES,
  BLOCKED_SQL_KEYWORDS,
  MAX_QUERY_LENGTH,
  SQL_ERROR_BLOCKED_KEYWORD_PREFIX,
  SQL_ERROR_COMMENT_INJECTION,
  SQL_ERROR_EMPTY,
  SQL_ERROR_MULTI_STATEMENT,
  SQL_ERROR_TOO_LONG,
} from "../../config/constants";

// ── SqlValidator ──────────────────────────────────────────────────────────────

/**
 * Validates SQL strings against a set of security rules.
 * All methods are pure — no I/O, no side-effects, trivially testable.
 *
 * Rules applied by `validate()`:
 *  1. Empty / whitespace-only strings are immediately rejected.
 *  2. Strings longer than `MAX_QUERY_LENGTH` are rejected.
 *  3. Strings containing `--` or `/*` are rejected (comment injection).
 *  4. Strings containing `;` are rejected (multi-statement injection).
 *  5. Strings whose first meaningful token appears in `BLOCKED_SQL_KEYWORDS`
 *     are rejected (case-insensitive, leading whitespace ignored).
 *
 * @example
 * ```ts
 * const validator = new SqlValidator();
 * const { isValid, errors } = validator.validate("SELECT * FROM users");
 * // isValid: true, errors: []
 * ```
 */
export class SqlValidator implements IQueryValidator {
  /**
   * Runs all validation rules against `sql` and returns an aggregated result.
   * All violated rules are reported together — not just the first failure.
   *
   * @param sql - Raw SQL string submitted by the client.
   * @returns `{ isValid: true, errors: [] }` or `{ isValid: false, errors: string[] }`.
   */
  validate(sql: string): ValidationResult {
    if (sql.trim().length === 0) {
      return { isValid: false, errors: [SQL_ERROR_EMPTY] };
    }

    const errors: string[] = [];

    if (sql.length > MAX_QUERY_LENGTH) {
      errors.push(SQL_ERROR_TOO_LONG);
    }
    if (this.hasCommentInjection(sql)) {
      errors.push(SQL_ERROR_COMMENT_INJECTION);
    }
    if (this.hasMultipleStatements(sql)) {
      errors.push(SQL_ERROR_MULTI_STATEMENT);
    }
    const blockedKeyword = this.findBlockedKeyword(sql);
    if (blockedKeyword !== null) {
      errors.push(`${SQL_ERROR_BLOCKED_KEYWORD_PREFIX} ${blockedKeyword}`);
    }

    return { isValid: errors.length === 0, errors };
  }

  /**
   * Returns `true` when the first meaningful token of `sql` is one of the
   * `ALLOWED_QUERY_TYPES` (SELECT, WITH). Case-insensitive. Leading whitespace
   * is ignored.
   *
   * This is a fast classification check — call `validate()` first.
   *
   * @param sql - Raw SQL string to classify.
   */
  isReadOnly(sql: string): boolean {
    const firstToken = this.extractFirstToken(sql);
    return (ALLOWED_QUERY_TYPES as readonly string[]).includes(firstToken);
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Extracts, trims, and upper-cases the first whitespace-delimited token
   * from `sql`. Returns an empty string when `sql` is blank.
   */
  private extractFirstToken(sql: string): string {
    return sql.trim().toUpperCase().split(/\s+/)[0] ?? "";
  }

  /**
   * Returns `true` if `sql` contains a line comment (`--`) or a block comment
   * opener (`/*`). Both forms can be used to inject or conceal SQL clauses.
   */
  private hasCommentInjection(sql: string): boolean {
    return sql.includes("--") || sql.includes("/*");
  }

  /**
   * Returns `true` if `sql` contains a semicolon.
   * Semicolons are the primary multi-statement delimiter in PostgreSQL.
   */
  private hasMultipleStatements(sql: string): boolean {
    return sql.includes(";");
  }

  /**
   * Returns the upper-cased first token if it appears in `BLOCKED_SQL_KEYWORDS`,
   * or `null` if the first token is safe.
   */
  private findBlockedKeyword(sql: string): string | null {
    const firstToken = this.extractFirstToken(sql);
    const isBlocked = (BLOCKED_SQL_KEYWORDS as readonly string[]).includes(firstToken);
    return isBlocked ? firstToken : null;
  }
}
