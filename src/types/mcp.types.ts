// src/types/mcp.types.ts

/**
 * Shared type definitions for the mcp-db-gateway.
 * These types are used across the transport, application, and domain layers
 * and do not import from any single layer to avoid circular dependencies.
 */

// ── Validation ────────────────────────────────────────────────────────────────

/**
 * Outcome of SQL validation performed by `IQueryValidator.validate()`.
 * `isValid` is `false` whenever `errors` is non-empty.
 */
export interface ValidationResult {
  isValid: boolean;
  /** Human-readable rejection reasons. Empty when `isValid` is `true`. */
  errors: string[];
}

// ── MCP content blocks ────────────────────────────────────────────────────────

/** MCP text content block — the only content type used by this server. */
export interface TextContent {
  type: "text";
  text: string;
}

/**
 * Standard return shape for every MCP tool handler in this server.
 * Maps to the `CallToolResult` envelope expected by the MCP SDK.
 */
export interface McpToolResult {
  content: TextContent[];
  isError?: boolean;
}

// ── Tool execution context ────────────────────────────────────────────────────

/**
 * Contextual metadata threaded through each tool call.
 * Populated by the MCP server middleware before handlers are invoked.
 */
export interface ToolContext {
  /** Stable identifier for the calling client (e.g. derived from API key hash). */
  clientId: string;
  /** Unique identifier for the individual request, used for log correlation. */
  requestId: string;
}
