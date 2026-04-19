// src/application/tools/tool-result.ts

/**
 * Helpers for constructing MCP tool result envelopes.
 * Every tool handler returns one of these two shapes.
 *
 * Pattern: Factory function (avoids repetitive object literals across handlers)
 */

import { McpToolResult } from "../../types/mcp.types";

/**
 * Wraps plain text in a successful MCP content block.
 *
 * @param text - Markdown or plain text to return to the LLM client.
 */
export function textResult(text: string): McpToolResult {
  return { content: [{ type: "text", text }] };
}

/**
 * Wraps an error message in an MCP error content block.
 * The `isError: true` flag signals to the MCP client that the tool failed.
 *
 * @param text - Human-readable error description safe to surface to the LLM.
 */
export function errorResult(text: string): McpToolResult {
  return { content: [{ type: "text", text }], isError: true };
}
