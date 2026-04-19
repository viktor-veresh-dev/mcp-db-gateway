# ─────────────────────────────────────────────────────────────────────────────
# Stage 1: build
# Compiles TypeScript and produces a /app/dist directory.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Install pnpm globally in the builder stage
RUN npm install -g pnpm@latest

# Copy manifests first to leverage Docker layer cache
COPY package.json pnpm-lock.yaml* ./

# Install all deps (including devDependencies needed for compilation)
RUN pnpm install --frozen-lockfile

# Copy source and build config
COPY tsconfig.json ./
COPY src/ ./src/

# Compile TypeScript
RUN pnpm build

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2: runtime
# Minimal image — no TypeScript compiler, no devDependencies.
# ─────────────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Install pnpm for production dependency install
RUN npm install -g pnpm@latest

# Copy manifests
COPY package.json pnpm-lock.yaml* ./

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy compiled output from builder
COPY --from=builder /app/dist ./dist

# Health-check endpoint port
EXPOSE 3100

# Default: stdio transport (MCP standard for local use)
CMD ["node", "dist/index.js", "--stdio"]
