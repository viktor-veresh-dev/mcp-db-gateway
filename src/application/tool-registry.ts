// src/application/tool-registry.ts

/**
 * Registers all MCP tool handlers with a McpServer instance.
 * This module is the bridge between the application layer (tool classes)
 * and the transport layer (McpServer SDK).
 *
 * Pattern: Registry / Mediator
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Logger } from "pino";
import { IDatabaseConnector } from "../domain/interfaces/database-connector.interface";
import { IQueryValidator } from "../domain/interfaces/query-validator.interface";
import { IRateLimiter } from "../domain/interfaces/rate-limiter.interface";
import { ToolContext } from "../types/mcp.types";
import {
  TOOL_NAME_DESCRIBE_TABLE,
  TOOL_NAME_EXECUTE_SQL,
  TOOL_NAME_LIST_TABLES,
  TOOL_NAME_QUERY,
  TOOL_SQL_PARAM,
  TOOL_PARAMS_PARAM,
  TOOL_TABLE_NAME_PARAM,
} from "../config/constants";
import { ListTablesTool } from "./tools/list-tables.tool";
import { DescribeTableTool } from "./tools/describe-table.tool";
import { QueryTool } from "./tools/query.tool";
import { ExecuteTool } from "./tools/execute.tool";

// ── registerTools ─────────────────────────────────────────────────────────────

/**
 * Instantiates every tool handler and registers it with the provided `McpServer`.
 * Called once at server startup, after all dependencies have been constructed.
 *
 * Tool handlers receive a `ToolContext` derived from request metadata.
 * For stdio transport (single client), `clientId` is a fixed string; for SSE
 * transports it should be derived from connection identity (Task 7).
 *
 * @param server      - The McpServer instance to register tools on.
 * @param connector   - Database connector (IDatabaseConnector).
 * @param validator   - SQL validator (IQueryValidator).
 * @param rateLimiter - Rate limiter (IRateLimiter).
 * @param logger      - Pino logger.
 * @param allowWrite  - Whether the execute_sql tool is enabled (`ALLOW_WRITE` env var).
 */
export function registerTools(
  server: McpServer,
  connector: IDatabaseConnector,
  validator: IQueryValidator,
  rateLimiter: IRateLimiter,
  logger: Logger,
  allowWrite: boolean
): void {
  const listTables = new ListTablesTool(connector, rateLimiter, logger);
  const describeTable = new DescribeTableTool(connector, rateLimiter, logger);
  const queryTool = new QueryTool(connector, validator, rateLimiter, logger);
  const executeTool = new ExecuteTool(connector, validator, rateLimiter, logger, allowWrite);

  // ── list_tables ─────────────────────────────────────────────────────────────
  server.tool(
    TOOL_NAME_LIST_TABLES,
    "List all tables in the connected PostgreSQL database with schema, row count, and column count.",
    {},
    async (_args, _extra) => {
      const context = makeContext();
      return listTables.handle(context) as unknown as CallToolResult;
    }
  );

  // ── describe_table ──────────────────────────────────────────────────────────
  server.tool(
    TOOL_NAME_DESCRIBE_TABLE,
    "Show the column definitions, types, and constraints for a specific table.",
    { [TOOL_TABLE_NAME_PARAM]: z.string().describe("The table name to describe") },
    async (args, _extra) => {
      const context = makeContext();
      return describeTable.handle({ table_name: args[TOOL_TABLE_NAME_PARAM] }, context) as unknown as CallToolResult;
    }
  );

  // ── query ───────────────────────────────────────────────────────────────────
  server.tool(
    TOOL_NAME_QUERY,
    "Execute a read-only SQL query against the database. Only SELECT and WITH statements are allowed.",
    {
      [TOOL_SQL_PARAM]: z.string().describe("The SQL query to execute"),
      [TOOL_PARAMS_PARAM]: z
        .array(z.unknown())
        .optional()
        .describe("Optional positional parameters for $1, $2, … placeholders"),
    },
    async (args, _extra) => {
      const context = makeContext();
      return queryTool.handle(
        { sql: args[TOOL_SQL_PARAM], params: args[TOOL_PARAMS_PARAM] as unknown[] | undefined },
        context
      ) as unknown as CallToolResult;
    }
  );

  // ── execute_sql ─────────────────────────────────────────────────────────────
  server.tool(
    TOOL_NAME_EXECUTE_SQL,
    "Execute a write SQL statement (INSERT, UPDATE, DELETE). Only available when ALLOW_WRITE is enabled.",
    {
      [TOOL_SQL_PARAM]: z.string().describe("The write SQL statement to execute"),
      [TOOL_PARAMS_PARAM]: z
        .array(z.unknown())
        .optional()
        .describe("Optional positional parameters for $1, $2, … placeholders"),
    },
    async (args, _extra) => {
      const context = makeContext();
      return executeTool.handle(
        { sql: args[TOOL_SQL_PARAM], params: args[TOOL_PARAMS_PARAM] as unknown[] | undefined },
        context
      ) as unknown as CallToolResult;
    }
  );

  logger.info(
    { tools: [TOOL_NAME_LIST_TABLES, TOOL_NAME_DESCRIBE_TABLE, TOOL_NAME_QUERY, TOOL_NAME_EXECUTE_SQL] },
    "MCP tools registered"
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Creates a ToolContext for an incoming request.
 * clientId is fixed for stdio (single-process, single-client assumption).
 * Task 7 should override this with connection-derived identity for SSE.
 */
function makeContext(): ToolContext {
  return {
    clientId: "mcp-client",
    requestId: randomUUID(),
  };
}
