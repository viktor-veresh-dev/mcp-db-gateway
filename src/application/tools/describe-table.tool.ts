// src/application/tools/describe-table.tool.ts

/**
 * MCP tool handler: describe_table
 * Returns column-level metadata for a specific table.
 *
 * Pattern: Command
 */

import { Logger } from "pino";
import { IDatabaseConnector } from "../../domain/interfaces/database-connector.interface";
import { IRateLimiter } from "../../domain/interfaces/rate-limiter.interface";
import { ColumnInfo } from "../../domain/models/table-schema.model";
import { McpToolResult, ToolContext } from "../../types/mcp.types";
import { TOOL_ERROR_RATE_LIMIT } from "../../config/constants";
import { errorResult, textResult } from "./tool-result";

// ── DescribeTableTool ─────────────────────────────────────────────────────────

/**
 * Handles the `describe_table` MCP tool call.
 * Returns a markdown table of column definitions, types, and constraints.
 *
 * @example
 * ```ts
 * const tool = new DescribeTableTool(connector, rateLimiter, logger);
 * const result = await tool.handle({ table_name: "customers" }, context);
 * ```
 */
export class DescribeTableTool {
  constructor(
    private readonly connector: IDatabaseConnector,
    private readonly rateLimiter: IRateLimiter,
    private readonly logger: Logger
  ) {}

  /**
   * Executes the describe_table tool.
   *
   * @param args    - Tool arguments. `table_name` must be a safe identifier.
   * @param context - Request context for rate limiting and logging.
   * @returns MCP content block with column metadata, or an error block.
   */
  async handle(args: { table_name: string }, context: ToolContext): Promise<McpToolResult> {
    if (!this.rateLimiter.isAllowed(context.clientId)) {
      this.logger.warn({ clientId: context.clientId, requestId: context.requestId }, "describe_table rate limit exceeded");
      return errorResult(TOOL_ERROR_RATE_LIMIT);
    }

    try {
      const columns = await this.connector.describeTable(args.table_name);
      this.logger.info(
        { requestId: context.requestId, tableName: args.table_name, columnCount: columns.length },
        "describe_table completed"
      );
      return textResult(this.formatColumns(args.table_name, columns));
    } catch (error) {
      this.logger.error(
        { requestId: context.requestId, tableName: args.table_name, err: error },
        "describe_table failed"
      );
      return errorResult((error as Error).message);
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private formatColumns(tableName: string, columns: ColumnInfo[]): string {
    if (columns.length === 0) {
      return `Table '${tableName}' was not found or has no columns.`;
    }

    const header = "| Column | Type | Nullable | Default | PK | FK | References |\n|---|---|---|---|---|---|---|";
    const rows = columns.map((c) => {
      const nullable = c.isNullable ? "Yes" : "No";
      const defaultVal = c.defaultValue ?? "-";
      const pk = c.isPrimaryKey ? "Yes" : "No";
      const fk = c.isForeignKey ? "Yes" : "No";
      const ref = c.foreignKeyReference ?? "-";
      return `| ${c.columnName} | ${c.dataType} | ${nullable} | ${defaultVal} | ${pk} | ${fk} | ${ref} |`;
    });

    return [`Table: **${tableName}**\n`, header, ...rows].join("\n");
  }
}
