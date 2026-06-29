FROM node:22-alpine AS builder

WORKDIR /home/node/build

RUN corepack enable

ARG VITE_API_URL=https://lnkify.io/graphql
ARG VITE_MCP_URL=https://mcp.lnkify.io
ARG VITE_PUBLIC_BASE_URL=https://lnkify.io

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_MCP_URL=${VITE_MCP_URL}
ENV VITE_PUBLIC_BASE_URL=${VITE_PUBLIC_BASE_URL}
RUN pnpm build

# Serve the static build with unprivileged nginx (SPA at root — app.lnkify.io).
# Runs as the non-root `nginx` user (uid 101) and listens on 8080.
FROM nginxinc/nginx-unprivileged:stable-alpine

# curl is needed by the compose healthcheck; install as root, then drop back.
USER root
RUN apk add --no-cache curl

RUN rm -rf /usr/share/nginx/html/*
COPY --from=builder /home/node/build/dist /usr/share/nginx/html
COPY ./nginx.conf /etc/nginx/conf.d/default.conf

USER nginx
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -fsS http://localhost:8080/ || exit 1
CMD ["nginx", "-g", "daemon off;"]
