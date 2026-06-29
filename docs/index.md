---
layout: home

hero:
  name: lnkify
  text: Documentation
  tagline: Open-source URL shortener with GraphQL API and MCP server
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: Self-Host
      link: /self-hosting/quick-start
    - theme: alt
      text: API Reference
      link: /developer/

features:
  - icon: 🚀
    title: User Guide
    details: Everything you can do in the web UI — create shortlinks, view analytics, manage API keys, and more.
    link: /guide/getting-started
  - icon: 🔧
    title: Developer Docs
    details: GraphQL API reference, HTTP routes, and the MCP server for AI agent integration.
    link: /developer/
  - icon: 🖥
    title: Self-Hosting
    details: Deploy lnkify on your own infrastructure with Docker Compose, Caddy, and PostgreSQL.
    link: /self-hosting/
---

## What is lnkify?

lnkify is a free, open-source URL shortener you can self-host. It provides:

- **Shortlink management** — create, edit, and delete shortlinks with custom slugs
- **Click analytics** — track every click with IP geolocation, browser, OS, and device data
- **Bulk operations** — create, update, or delete up to 100 links at once
- **GraphQL API** — a full programmatic surface for automation
- **MCP server** — AI agents can create and manage links through the Model Context Protocol
- **CLI** — manage links, domains, and analytics from the terminal (`npm i -g lnkify`)
- **API keys** — programmatic access with scoped keys

Built with React, Apollo GraphQL, Prisma, and PostgreSQL. Deploy in minutes with Docker Compose.
