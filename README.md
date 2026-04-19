# mcp-db-gateway

**A secure gateway that gives AI assistants controlled access to PostgreSQL — without exposing your database.**

Built for teams connecting tools like Claude, Cursor, or custom AI clients to business data through a validated, authenticated, rate-limited middle layer.

```
AI Client  ──►  mcp-db-gateway  ──►  PostgreSQL
             (validates, guards,
              limits, logs)
```

---

## The Problem

Connecting an LLM directly to a production database is a security risk. But teams need AI assistants that can answer questions from real data — reporting, operations, debugging, prototyping.

**mcp-db-gateway** solves this by sitting between the AI and the database, enforcing read-only access by default, validating every SQL statement, requiring API key authentication, and applying per-client rate limits — all through the [Model Context Protocol](https://modelcontextprotocol.io) standard.

---

## Architecture

```mermaid
graph TD
    subgraph Clients
        A[Claude / Cursor — stdio]
        B[Web client — SSE]
    end
    subgraph Transport
        C[McpDatabaseServer]
        D[StdioServerTransport]
        E[SSEServerTransport + Express]
    end
    subgraph Application
        F[tool-registry]
        G[list_tables]
        H[describe_table]
        I[query]
        J[execute_sql]
    end
    subgraph Domain
        K[SqlValidator]
        L[IDatabaseConnector]
        M[IRateLimiter]
    end
    subgraph Infrastructure
        N[PostgresConnector]
        O[SlidingWindowLimiter]
        P[ApiKeyAuth]
        Q[(PostgreSQL)]
    end
    A --> D --> C
    B --> E --> C
    C --> F
    F --> G & H & I & J
    G & H & I & J --> K & L & M
    L --> N --> Q
    M --> O
    E --> P
```

Clean Architecture layers: **Transport → Application → Domain → Infrastructure**. Each layer depends inward only, making the system testable in isolation and straightforward to extend.

---

## Key Capabilities

**Security-first design** — API key auth with constant-time comparison, SQL validation that blocks DDL/DML writes/comment injection/multi-statement queries, and read-only transaction enforcement at the database level. Write access requires an explicit feature flag.

**Two transport modes** — stdio for local MCP clients (Claude Desktop, Cursor) and SSE over HTTP for remote or web-based integrations.

**Production-oriented infrastructure** — Sliding-window rate limiter (30 req / 60s per client), structured Pino JSON logging, health endpoint reporting DB connectivity and uptime, and a Dockerized local stack with a seeded demo database.

**191 unit tests** — all running without a live database. I/O is fully mocked.

---

## MCP Tools

| Tool | Purpose | Access |
|------|---------|--------|
| `list_tables` | Returns tables with schema, row count, column count | Always available |
| `describe_table` | Column definitions, types, nullability, PK/FK constraints | Always available |
| `query` | Read-only SQL (`SELECT`, `WITH`). Results capped at 500 rows | Always available |
| `execute_sql` | Write operations | Only when `ALLOW_WRITE=true` |

---

## Use Cases

**Internal analytics** — Let an AI assistant answer questions like *"Which customers placed the most orders this month?"* or *"Show me the structure of the orders table"* without granting database credentials.

**Support & operations** — Give support teams AI-powered data lookup through approved queries instead of direct DB access or manual reporting.

**AI product prototyping** — Use the gateway as a controlled backend for early-stage AI products before building advanced access control, auditing, or tenant isolation.

---

## Quick Start

> Requires Docker and Docker Compose.

```bash
git clone https://github.com/vveresh/mcp-db-gateway.git
cd mcp-db-gateway
cp .env.example .env
# Set a strong API_KEY in .env

docker compose up -d
curl http://localhost:3100/health
```

The stack starts the gateway in SSE mode on port 3100 alongside a seeded PostgreSQL database with a demo e-commerce schema (`customers`, `products`, `orders` — 24 sample rows).

---

## Local Development

```bash
pnpm install
docker compose up -d postgres
cp .env.example .env

# stdio mode (standard for local MCP clients)
pnpm dev

# SSE mode (HTTP on port 3100)
pnpm dev:sse
```

### Connecting Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "mcp-db-gateway": {
      "command": "node",
      "args": ["/path/to/mcp-db-gateway/dist/index.js", "--stdio"],
      "env": {
        "DATABASE_URL": "postgresql://mcp_user:mcp_password@localhost:5432/mcp_gateway",
        "API_KEY": "your-api-key"
      }
    }
  }
}
```

---

## Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | yes | — | PostgreSQL connection string |
| `API_KEY` | yes | — | Client authentication key (`x-api-key` header) |
| `PORT` | no | `3100` | HTTP port for SSE and health endpoint |
| `ALLOW_WRITE` | no | `false` | Enables `execute_sql` tool |
| `RATE_LIMIT_ENABLED` | no | `true` | Per-client sliding-window rate limiting |
| `LOG_LEVEL` | no | `info` | Pino level: `fatal` / `error` / `warn` / `info` / `debug` / `trace` |
| `NODE_ENV` | no | `development` | `development` / `production` / `test` |

---

## Security Model

| Layer | What It Does |
|-------|-------------|
| **Authentication** | API key validated via `crypto.timingSafeEqual` — never logged |
| **SQL validation** | Rejects DDL (`CREATE`, `DROP`, `ALTER`, `TRUNCATE`), privilege commands (`GRANT`, `REVOKE`), write DML (`INSERT`, `UPDATE`, `DELETE`), multi-statement queries, and comment injection |
| **Transaction enforcement** | Read queries run inside `SET TRANSACTION READ ONLY` |
| **Write gating** | Disabled by default; requires explicit `ALLOW_WRITE=true` |
| **Rate limiting** | 30 requests / 60s sliding window per client |
| **Query parameters** | All internal SQL uses parameterized queries — no concatenation |

This does not replace enterprise authorization or audit logging, but it provides a practical security baseline that is significantly safer than direct LLM-to-database access.

---

## Tests

```bash
pnpm test            # run all 191 tests
pnpm test:watch      # watch mode
pnpm test:coverage   # coverage report
```

---

## Known Limitations & Roadmap

| Status | Item |
|--------|------|
| Known | Rate limiter is in-memory — state lost on restart, not shared across instances |
| Known | No connection pool health recovery — DB outage requires restart |
| Known | SSE transport has no CORS headers |
| Known | No named parameter or type-coercion support in query params |
| Planned | Redis-backed shared rate limiting |
| Planned | Audit logging for query history |
| Planned | Role-based / policy-based access control |
| Planned | CORS and production HTTP hardening |
| Planned | SSE heartbeat support |
| Planned | Integration tests against live database |

---

## Tech Stack

TypeScript · Node.js · Express · PostgreSQL · MCP SDK · Pino · Docker · Vitest

---

## License

Copyright 2026 Viktor Veresh

This product is part of the AI Ops Platform project.
https://github.com/viktor-veresh-dev

Licensed under the Apache License, Version 2.0.