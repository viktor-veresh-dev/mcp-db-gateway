// src/application/tools/query.tool.ts

/**
 * MCP tool handler: query
 * Executes a read-only SQL query and returns formatted results.
 *
 * Pattern: Command
 */

import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";
import { QueryResult } from "../../domain/models/query-result.model";
import { ValidationError } from "../../domain/models/tool-error.model";
import { McpToolResult, ToolContext } from "../../types/mcp.types";
import {
  TOOL_ERROR_RATE_LIMIT,
  TOOL_ERROR_READ_ONLY_REQUIRED,
} from "../../config/constants";
import { errorResult, textResult } from "./tool-result";

// ── QueryTool ─────────────────────────────────────────────────────────────────

/**
 * Handles the `query` MCP tool call.
 * Only SELECT and WITH (CTE) statements are permitted — enforced by SqlValidator.
 * Results are automatically truncated at MAX_RESULT_ROWS and formatted as markdown.
 *
 * @example
 * ```ts
 * const tool = new QueryTool(connector, validator, rateLimiter, logger);
 * const result = await tool.handle({ sql: "SELECT * FROM customers" }, context);
 * ```
 */
export class QueryTool {
  constructor(
    private readonly connector: IDatabaseConnector,
    private readonly validator: IQueryValidator,
    private readonly rateLimiter: IRateLimiter,
    private readonly logger: Logger
  ) {}

  /**
   * Executes the query tool.
   * Order of checks: rate limit → SQL validation → read-only enforcement → execute.
   *
   * @param args    - `{ sql, params? }` from the MCP tool call.
   * @param context - Request context for rate limiting and log correlation.
   * @returns Formatted query result or an error block.
   */
  async handle(
    args: { sql: string; params?: unknown[] },
    context: ToolContext
  ): Promise<McpToolResult> {
    if (!this.rateLimiter.isAllowed(context.clientId)) {
      this.logger.warn({ clientId: context.clientId, requestId: context.requestId }, "query rate limit exceeded");
      return errorResult(TOOL_ERROR_RATE_LIMIT);
    }

    const validation = this.validator.validate(args.sql);
    if (!validation.isValid) {
      return errorResult(validation.errors.join("; "));
    }

    if (!this.validator.isReadOnly(args.sql)) {
      return errorResult(TOOL_ERROR_READ_ONLY_REQUIRED);
    }

    try {
      const result = await this.connector.executeQuery(args.sql, args.params);
      this.logger.info(
        { requestId: context.requestId, rowCount: result.rowCount, truncated: result.truncated },
        "query completed"
      );
      return textResult(this.formatResult(result));
    } catch (error) {
      if (error instanceof ValidationError) {
        return errorResult(error.message);
      }
      this.logger.error({ requestId: context.requestId, err: error }, "query failed");
      return errorResult((error as Error).message);
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private formatResult(result: QueryResult): string {
    const lines: string[] = [];

    const truncationNote = result.truncated
      ? ` (truncated — ${result.rowCount} of more rows shown)`
      : "";
    lines.push(`Rows: ${result.rowCount} | Time: ${result.executionTimeMs}ms${truncationNote}`);

    if (result.rowCount === 0) {
      lines.push("\nNo rows returned.");
      return lines.join("");
    }

    const header = `| ${result.columns.join(" | ")} |`;
    const separator = `| ${result.columns.map(() => "---").join(" | ")} |`;
    lines.push("", header, separator);

    for (const row of result.rows) {
      const cells = result.columns.map((col) => String(row[col] ?? "NULL"));
      lines.push(`| ${cells.join(" | ")} |`);
    }

    return lines.join("\n");
  }
}
