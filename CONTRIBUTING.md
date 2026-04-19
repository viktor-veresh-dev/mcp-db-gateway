# Contributing to mcp-db-gateway

Thank you for your interest in contributing. This document covers everything you need to get started.

## Prerequisites

- Node.js 22+
- pnpm 9+
- Docker and Docker Compose (for PostgreSQL)

## Local setup

```bash
git clone https://github.com/viktor-veresh-dev/mcp-db-gateway.git
cd mcp-db-gateway
pnpm install
cp .env.example .env
# Set your API_KEY in .env

# Start PostgreSQL
docker compose up -d postgres

# Run in stdio mode
pnpm dev

# Run in SSE mode
pnpm dev:sse
```

## Running tests

```bash
pnpm test
pnpm test:watch
pnpm test:coverage
```

All tests run without a live database — I/O is fully mocked.

## Code style

This project follows strict engineering contracts. Before submitting a PR, verify:

- Every function does one thing and is 20 lines or fewer
- No more than 2 levels of nesting — use early returns
- No magic numbers or strings — all go to `src/config/constants.ts`
- All inputs validated at system boundaries
- Every external I/O wrapped in try/catch with specific error types
- Self-explanatory names, no abbreviations
- Boolean variables use `is*`, `has*`, `can*`, `should*` prefixes

## Architecture

The project uses Clean Architecture with four layers:

- **Domain** — interfaces, models, validators. Zero external dependencies.
- **Application** — tool registration and orchestration. Depends only on Domain.
- **Infrastructure** — PostgreSQL connector, auth, rate limiting, health. Implements Domain interfaces.
- **Transport** — MCP server, SSE adapter. Composition root.

Dependencies flow inward only. No domain logic in infrastructure. No database queries in application services.

## Submitting changes

1. Fork the repository
2. Create a feature branch from `main` (`git checkout -b feature/your-feature`)
3. Write your code with tests
4. Ensure all tests pass (`pnpm test`)
5. Ensure the build succeeds (`pnpm build`)
6. Commit with a clear message describing what changed and why
7. Open a pull request against `main`

## Pull request guidelines

- One concern per PR — don't mix features with refactors
- Every new function must have tests covering happy path, edge cases, and at least one error path
- Update the relevant `.ctx.md` context file if you change a module's interface or behavior
- No existing tests should break
- No existing log messages should be shortened or removed

## Reporting issues

Open an issue with:

- Clear description of the problem or suggestion
- Steps to reproduce (for bugs)
- Expected vs actual behavior
- Environment details (OS, Node version, Docker version)

## License

By contributing, you agree that your contributions will be licensed under the Apache License 2.0.
