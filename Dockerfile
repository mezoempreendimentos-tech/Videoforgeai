# ============================================================
# VideoForge AI — Dockerfile
# Multi-stage build: builder → production
# ============================================================

# ─── Stage 1: Builder ────────────────────────────────────────
FROM node:18-alpine AS builder

# Install build dependencies
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    git

WORKDIR /app

# Copy package files first for layer caching
COPY package*.json ./

# Install all dependencies (including devDependencies for build)
RUN npm ci --include=dev

# Copy source code
COPY . .

# Generate Prisma client if using Prisma
# RUN npx prisma generate

# ─── Stage 2: Production ─────────────────────────────────────
FROM node:18-alpine AS production

# Install FFmpeg and other runtime dependencies
RUN apk add --no-cache \
    ffmpeg \
    curl \
    tzdata \
    ca-certificates \
    && rm -rf /var/cache/apk/*

# Create non-root user for security
RUN addgroup -g 1001 -S videoforge && \
    adduser -S -u 1001 -G videoforge videoforge

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --omit=dev && \
    npm cache clean --force

# Copy built application from builder stage
COPY --from=builder /app/src ./src
COPY --from=builder /app/public ./public
COPY --from=builder /app/server.js ./
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/docs ./docs

# Create required directories
RUN mkdir -p \
    uploads/images \
    uploads/audio \
    uploads/video \
    uploads/animations \
    uploads/temp \
    logs \
    data/projects \
    data/logs \
    && chown -R videoforge:videoforge /app

# Switch to non-root user
USER videoforge

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:3000/health || exit 1

# Environment defaults (override via docker-compose or --env-file)
ENV NODE_ENV=production \
    PORT=3000

# Start command
CMD ["node", "server.js"]
