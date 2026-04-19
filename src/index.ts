// src/index.ts
// STUB: Full entry point is implemented in Task 7.
// This placeholder allows `pnpm dev` and `pnpm build` to run during Tasks 1–6.

import { loadEnvironment } from "./config/environment";
import { createLogger } from "./config/logger";

const config = loadEnvironment();
const logger = createLogger(config.LOG_LEVEL, config.NODE_ENV === "development");

logger.info(
  { port: config.PORT, allowWrite: config.ALLOW_WRITE, nodeEnv: config.NODE_ENV },
  "mcp-db-gateway config loaded — MCP server not yet wired (implement through Task 7)"
);
