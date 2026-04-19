// src/application/tools/execute.tool.ts

/**
 * MCP tool handler: execute_sql
 * Executes a write SQL statement. Only available when ALLOW_WRITE=true.
 *
 * Pattern: Command
 */

import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";
import { McpToolResult, ToolContext } from "../../types/mcp.types";
import {
  TOOL_ERROR_RATE_LIMIT,
  TOOL_ERROR_WRITE_DISABLED,
} from "../../config/constants";
import { errorResult, textResult } from "./tool-result";

// ── ExecuteTool ───────────────────────────────────────────────────────────────

/**
 * Handles the `execute_sql` MCP tool call.
 * Gated behind `allowWrite` — if false, the tool immediately rejects all calls.
 * Validates SQL before execution; does NOT enforce read-only (write is the intent).
 *
 * @example
 * ```ts
 * const tool = new ExecuteTool(connector, validator, rateLimiter, logger, true);
 * const result = await tool.handle({ sql: "INSERT INTO t VALUES (1)" }, context);
 * ```
 */
export class ExecuteTool {
  constructor(
    private readonly connector: IDatabaseConnector,
    private readonly validator: IQueryValidator,
    private readonly rateLimiter: IRateLimiter,
    private readonly logger: Logger,
    private readonly allowWrite: boolean
  ) {}

  /**
   * Executes the execute_sql tool.
   * Order of checks: write gate → rate limit → SQL validation → execute.
   *
   * @param args    - `{ sql, params? }` from the MCP tool call.
   * @param context - Request context for rate limiting and log correlation.
   * @returns Execution summary or an error block.
   */
  async handle(
    args: { sql: string; params?: unknown[] },
    context: ToolContext
  ): Promise<McpToolResult> {
    if (!this.allowWrite) {
      return errorResult(TOOL_ERROR_WRITE_DISABLED);
    }

    if (!this.rateLimiter.isAllowed(context.clientId)) {
      this.logger.warn({ clientId: context.clientId, requestId: context.requestId }, "execute_sql rate limit exceeded");
      return errorResult(TOOL_ERROR_RATE_LIMIT);
    }

    const validation = this.validator.validate(args.sql);
    if (!validation.isValid) {
      return errorResult(validation.errors.join("; "));
    }

    try {
      const result = await this.connector.executeWrite(args.sql, args.params);
      this.logger.info(
        { requestId: context.requestId, rowCount: result.rowCount },
        "execute_sql completed"
      );
      return textResult(
        `Executed successfully in ${result.executionTimeMs}ms | ${result.rowCount} row(s) affected`
      );
    } catch (error) {
      this.logger.error({ requestId: context.requestId, err: error }, "execute_sql failed");
      return errorResult((error as Error).message);
    }
  }
}
