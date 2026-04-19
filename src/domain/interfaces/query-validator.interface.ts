// src/domain/interfaces/query-validator.interface.ts

/**
 * Contract for SQL validation logic.
 * Implementations inspect a raw SQL string and determine whether it is safe to
 * forward to the database. The interface is deliberately narrow so that validators
 * can be swapped or composed without touching tool handlers.
 *
 * Pattern: Strategy
 */

import { ValidationResult } from "../../types/mcp.types";

/**
 * Validates and classifies SQL strings before they reach the database layer.
 * Implementations must be pure (no I/O, no side-effects) so they are trivially testable.
 *
 * @example
 * ```ts
 * const validator: IQueryValidator = new SqlValidator();
 * const result = validator.validate("SELECT * FROM users");
 * if (!result.isValid) throw new ValidationError(result.errors.join(", "));
 * ```
 */
export interface IQueryValidator {
  /**
   * Inspects `sql` against all validation rules (length, blocked keywords,
   * multi-statement detection, comment injection).
   *
   * @param sql - Raw SQL string submitted by the client.
   * @returns `ValidationResult` with `isValid` flag and a list of human-readable errors.
   *          Errors is empty when `isValid` is `true`.
   */
  validate(sql: string): ValidationResult;

  /**
   * Determines whether `sql` is a read-only statement (`SELECT` or `WITH` CTE).
   * This is a fast syntactic check — it does NOT validate correctness or safety.
   * Call `validate()` first before relying on this result.
   *
   * @param sql - Raw SQL string to classify.
   * @returns `true` if the trimmed, uppercased statement begins with an allowed read-only keyword.
   */
  isReadOnly(sql: string): boolean;
}
