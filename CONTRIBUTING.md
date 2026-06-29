# Contributing to Lnkify

Thanks for your interest in improving Lnkify! This guide covers the essentials.

## Development setup

The repo is a multi-package workspace:

- `server/` — Express + Apollo GraphQL API, Prisma, MCP server
- `app/` — dashboard SPA (Vite + React + Apollo Client)
- `docs/` — VitePress documentation

Each package manages its own dependencies with **pnpm**. From a package directory:

```bash
pnpm install
pnpm run dev
```

Bring up the full stack (Postgres, server, app, docs, Caddy) with Docker:

```bash
cp .env.example .env   # then edit secrets — POSTGRES_PASSWORD/JWT_SECRET/APIKEY_PEPPER are required
docker compose up --build
```

## Before you open a PR

Run the same checks CI enforces:

```bash
# server
cd server && pnpm run typecheck && pnpm run lint && pnpm test
pnpm run codegen && git diff --exit-code     # generated resolvers must be committed

# app
cd ../app && pnpm run typecheck && pnpm run build

# docs
cd ../docs && pnpm run generate && git diff --exit-code && pnpm run build
```

A fix without a regression test is not considered complete — add tests alongside
behavior changes (server tests use `node:test` via `pnpm test`).

## Pull request flow

1. Fork the repo and create a feature branch (`feature/your-feature`).
2. Make your change with tests and clear commit messages.
3. Ensure all checks above pass.
4. Open a Pull Request describing the change and linking any related issue.

## Reporting security issues

Please do not open public issues for security vulnerabilities. Email the
maintainers privately so a fix can be coordinated before disclosure.
