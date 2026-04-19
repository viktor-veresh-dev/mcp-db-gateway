// src/config/constants.ts

/**
 * Central constants file for mcp-db-gateway.
 * Every magic number or string used across the codebase must live here.
 * No inline literals are permitted in business logic.
 */

/** MCP server identity */
export const SERVER_NAME = "mcp-db-gateway";
export const SERVER_VERSION = "1.0.0";

/** Networking */
export const DEFAULT_PORT = 3100;
export const DEFAULT_DB_PORT = 5432;

/** Query constraints */
export const MAX_QUERY_LENGTH = 5000;
export const MAX_RESULT_ROWS = 500;

/** Rate limiting — sliding window */
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_REQUESTS = 30;

/** Database connection pool */
export const CONNECTION_POOL_MIN = 2;
export const CONNECTION_POOL_MAX = 10;

/** Timeouts */
export const QUERY_TIMEOUT_MS = 15_000;
export const HEALTH_CHECK_INTERVAL_MS = 30_000;

/** SQL allow-list: only these statement types pass through the read-only tool */
export const ALLOWED_QUERY_TYPES = ["SELECT", "WITH"] as const;

/**
 * SQL block-list: any query whose first meaningful token matches one of these
 * keywords is rejected by SqlValidator regardless of letter case.
 */
export const BLOCKED_SQL_KEYWORDS = [
  "DROP",
  "DELETE",
  "TRUNCATE",
  "ALTER",
  "GRANT",
  "REVOKE",
  "CREATE",
  "INSERT",
  "UPDATE",
  "EXEC",
] as const;

/** Log level used when NODE_ENV is not set */
export const DEFAULT_LOG_LEVEL = "info";

/** Header name clients use to pass their API key */
export const API_KEY_HEADER = "x-api-key";

/** Argument names accepted by the MCP execute tool */
export const TOOL_SQL_PARAM = "sql";
export const TOOL_PARAMS_PARAM = "params";
export const TOOL_TABLE_NAME_PARAM = "table_name";

/** Regex that a table name must match to be safe to interpolate */
export const SAFE_TABLE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

/** MCP tool names */
export const TOOL_NAME_LIST_TABLES = "list_tables";
export const TOOL_NAME_DESCRIBE_TABLE = "describe_table";
export const TOOL_NAME_QUERY = "query";
export const TOOL_NAME_EXECUTE_SQL = "execute_sql";

/** Tool-level user-facing error messages */
export const TOOL_ERROR_RATE_LIMIT = "Rate limit exceeded. Please wait before making more requests.";
export const TOOL_ERROR_WRITE_DISABLED = "Write operations are disabled. Set ALLOW_WRITE=true to enable the execute_sql tool.";
export const TOOL_ERROR_READ_ONLY_REQUIRED = "Only SELECT and WITH statements are permitted in the query tool.";

/** Authentication error messages */
export const AUTH_ERROR_MISSING_KEY = "API key is missing";
export const AUTH_ERROR_INVALID_KEY = "Invalid API key";

/** SQL validation error messages — returned inside ValidationResult.errors[] */
export const SQL_ERROR_EMPTY = "SQL query must not be empty";
export const SQL_ERROR_TOO_LONG = `SQL query exceeds the maximum allowed length of ${MAX_QUERY_LENGTH} characters`;
export const SQL_ERROR_COMMENT_INJECTION = "SQL comments are not allowed (-- and /* are blocked)";
export const SQL_ERROR_MULTI_STATEMENT = "Multi-statement queries are not allowed (semicolons are blocked)";
export const SQL_ERROR_BLOCKED_KEYWORD_PREFIX = "SQL keyword is not permitted:";

/** Transport mode CLI flags — read from process.argv in src/index.ts */
export const TRANSPORT_MODE_STDIO = "--stdio";
export const TRANSPORT_MODE_SSE = "--sse";

/** HTTP endpoint paths — SSE transport and health check */
export const HEALTH_ENDPOINT_PATH = "/health";
export const SSE_ENDPOINT_PATH = "/sse";
export const MESSAGES_ENDPOINT_PATH = "/messages";

/** Domain error codes — used by ToolError subclasses */
export const ERROR_CODE_TOOL = "TOOL_ERROR";
export const ERROR_CODE_VALIDATION = "VALIDATION_ERROR";
export const ERROR_CODE_QUERY_TIMEOUT = "QUERY_TIMEOUT";
export const ERROR_CODE_RATE_LIMIT = "RATE_LIMIT_EXCEEDED";
export const ERROR_CODE_AUTHENTICATION = "AUTHENTICATION_ERROR";
export const ERROR_CODE_DATABASE_CONNECTION = "DATABASE_CONNECTION_ERROR";
