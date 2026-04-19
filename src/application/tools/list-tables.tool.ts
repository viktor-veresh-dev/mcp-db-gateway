// src/application/tools/list-tables.tool.ts

/**
 * MCP tool handler: list_tables
 * Returns all tables in the connected PostgreSQL database with metadata.
 *
 * Pattern: Command (encapsulates a single use-case behind a handle() method)
 */

import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";
import { TableSchema } from "../../domain/models/table-schema.model";
import { McpToolResult, ToolContext } from "../../types/mcp.types";
import { TOOL_ERROR_RATE_LIMIT } from "../../config/constants";
import { errorResult, textResult } from "./tool-result";

// ── ListTablesTool ────────────────────────────────────────────────────────────

/**
 * Handles the `list_tables` MCP tool call.
 * Returns a markdown table of all user tables in the `public` schema.
 *
 * @example
 * ```ts
 * const tool = new ListTablesTool(connector, rateLimiter, logger);
 * const result = await tool.handle(context);
 * ```
 */
export class ListTablesTool {
  constructor(
    private readonly connector: IDatabaseConnector,
    private readonly rateLimiter: IRateLimiter,
    private readonly logger: Logger
  ) {}

  /**
   * Executes the list_tables tool.
   * Checks the rate limit before querying. Returns an error result on any failure.
   *
   * @param context - Request context containing clientId for rate limiting.
   * @returns MCP content block with a markdown table of tables, or an error block.
   */
  async handle(context: ToolContext): Promise<McpToolResult> {
    if (!this.rateLimiter.isAllowed(context.clientId)) {
      this.logger.warn({ clientId: context.clientId, requestId: context.requestId }, "list_tables rate limit exceeded");
      return errorResult(TOOL_ERROR_RATE_LIMIT);
    }

    try {
      const tables = await this.connector.listTables();
      this.logger.info(
        { requestId: context.requestId, tableCount: tables.length },
        "list_tables completed"
      );
      return textResult(this.formatTables(tables));
    } catch (error) {
      this.logger.error({ requestId: context.requestId, err: error }, "list_tables failed");
      return errorResult((error as Error).message);
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private formatTables(tables: TableSchema[]): string {
    if (tables.length === 0) {
      return "No tables found in the public schema.";
    }

    const header = "| Table | Schema | Rows | Columns |\n|---|---|---|---|";
    const rows = tables.map(
      (t) => `| ${t.tableName} | ${t.schemaName} | ${t.rowCount ?? "N/A"} | ${t.columnCount} |`
    );
    return [header, ...rows].join("\n");
  }
}
