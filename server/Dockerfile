# syntax=docker/dockerfile:1

# ---- builder: install all deps, generate client, compile TypeScript ----
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec prisma generate
RUN pnpm run build

# ---- proddeps: production-only node_modules with a generated Prisma client ----
# The Prisma CLI is a devDependency, so it is NOT in --prod node_modules. We add
# it globally (pinned to the @prisma/client version, 5.22.0) only to run
# `prisma generate`, which writes the client + query engine into the prod
# node_modules. The global CLI from this stage is not carried forward.
FROM node:22-alpine AS proddeps
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY prisma ./prisma
RUN npm install -g prisma@5.22.0 && prisma generate

# ---- runtime: slim image with only prod deps, dist, prisma, and the CLI ----
FROM node:22-alpine
# curl: compose healthcheck. prisma CLI (pinned to match @prisma/client) runs
# `migrate deploy` at startup. No pnpm/dev toolchain in the final image.
RUN apk add --no-cache curl su-exec openssl \
  && npm install -g prisma@5.22.0 \
  && npm cache clean --force
WORKDIR /home/node/app

COPY --chown=node:node ./docker-start.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

COPY --from=proddeps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder  --chown=node:node /app/dist ./dist
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node package.json ./

USER root
ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD curl -f http://localhost:4000/healthz || exit 1

ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
