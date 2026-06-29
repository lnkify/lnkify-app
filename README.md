<div id="top"></div>

<!-- PROJECT Intro -->

![lnkify](assets/screenshots/website-home.png)

<div align="center">

  # 🔗 Lnkify

  <a href="https://docs.lnkify.io/guide/getting-started">Quick start</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://lnkify.io/github-demo">Demo</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://docs.lnkify.io">Docs</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://lnkify.io/blog">Blog</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://twitter.com/LnkifyHQ">Twitter</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://discord.gg/cqNbdEmazR">Discord</a>
  <br />

  <hr />
</div>

<hr />

**lnkify is a free-to-use URL shortener** that can be easily self-hosted, with features like:

- 🔗 Shorten URLs with or without an account
- 🖌️ Custom slugs (back-halfs) on every lnkify
- 📊 Dashboard UI — full CRUD management for all your links
- 🚀 GraphQL API with queries and mutations for all operations
- 🤖 MCP server — AI agents can manage your links via natural language
- 🔐 API key authentication for programmatic and server-to-server access
- 📦 Bulk operations — create, update, and delete up to 100 links per call
- 🛡️ Rate limiting with configurable windows per endpoint
- 🕵️‍♂️ IP geolocation tracking on every click:
  - 🌐 IP address (spoof-resistant)
  - 🕸️ ISP name
  - 🗺️ IP location (city, coordinates)
  - 💻 Device details (OS, model)
  - 🪟 Browser name and version
- 🏃‍♂️ Fast redirections (~150ms)
- 🔌 Deploy to custom domain and infrastructure
- 💿 Compatible with PostgreSQL and [many
more](https://www.prisma.io/docs/reference/database-reference/supported-databases)
- ✨ Built on a modern tech stack

This project was created to be the most powerful URL shortener for the public, so no wonder it's so feature-rich

<p align="right">(<a href="#top">back to top</a>)</p>

## 📸 Screenshots

Here is a sneak peek of the application and it's visuals 😍:

<table>
  <tr>
    <td colspan="2">
      <img src="assets/screenshots/dashboard.png" alt="Links dashboard" />
      <br />
      <p align="center">Links dashboard — search, create, and manage every shortlink</p>
    </td>
  </tr>
  <tr>
    <td>
      <img src="assets/screenshots/analytics.png" alt="Analytics" />
      <br />
      <p align="center">Analytics</p>
    </td>
    <td>
      <img src="assets/screenshots/link-in-bio.png" alt="Link-in-bio" />
      <br />
      <p align="center">Link-in-bio pages</p>
    </td>
  </tr>
  <tr>
    <td>
      <img src="assets/screenshots/domains.png" alt="Custom domains" />
      <br />
      <p align="center">Custom domains</p>
    </td>
    <td>
      <img src="assets/screenshots/webhooks.png" alt="Webhooks" />
      <br />
      <p align="center">Webhooks</p>
    </td>
  </tr>
  <tr>
    <td>
      <img src="assets/screenshots/api-keys.png" alt="API keys" />
      <br />
      <p align="center">API keys</p>
    </td>
    <td>
      <img src="assets/screenshots/settings.png" alt="Settings" />
      <br />
      <p align="center">Account settings</p>
    </td>
  </tr>
  <tr>
    <td>
      <img src="assets/screenshots/login.png" alt="Login" />
      <br />
      <p align="center">Login</p>
    </td>
    <td>
      <img src="assets/screenshots/signup.png" alt="Sign up" />
      <br />
      <p align="center">Sign up</p>
    </td>
  </tr>
</table>

<p align="right">(<a href="#top">back to top</a>)</p>

## 🤔 Why does Lnkify exist?

After looking at all the `aka.ms` links out there which flood windows, along with the numerous time saving been prompted
to buy premium plans from `bit.ly` while shortening my URLs, the decision of having a reliable, personal URL shortener
hosted on a custom domain for free caught wind.

<p align="right">(<a href="#top">back to top</a>)</p>

## 🧮 Comparison

How lnkify compares to typical hosted URL shorteners (specifics vary by provider):

| | lnkify | Typical hosted SaaS |
|---|:---:|:---:|
| Open source | ✅ | ❌ |
| Self-host on your own domain & infra | ✅ | ❌ |
| Custom domains | ✅ | 💲 paid tier |
| Click analytics (geo, device, referrer) | ✅ | ✅ |
| Smart routing rules (country / device / time) | ✅ | ⚠️ varies |
| GraphQL API + API keys | ✅ | ⚠️ limited / paid |
| Native MCP server for AI agents | ✅ | ❌ |
| Bulk import / export | ✅ | ⚠️ varies |
| No per-seat pricing | ✅ | ❌ |


<p align="right">(<a href="#top">back to top</a>)</p>

## 😲 Built With (Tech Stack)

The following technologies were involved in the making of this project.

- ⚛️ [React 18](https://react.dev/) + [Vite](https://vite.dev/) — dashboard (`app/`)
- 🔮 [Apollo Client](https://www.apollographql.com/docs/react/) — GraphQL client + cache (dashboard)
- 🚀 [Apollo GraphQL Server v5](https://www.apollographql.com/docs/apollo-server/) - Server API
- 🤖 [MCP (Model Context Protocol)](https://modelcontextprotocol.io) - AI agent integration
- 💿 [Prisma](https://www.prisma.io/) - ORM
- 😨 [PostgreSQL](https://www.postgresql.org/) — primary database
- 🧰 [Redis](https://redis.io/) — optional: cross-replica rate limits, MCP sessions, JWT logout
- 🌐 [IP Registry](https://ipregistry.co/) - Geolocation lookups
- 🧭 [Caddy](https://caddyserver.com/) — reverse proxy + automatic TLS
- 📚 [VitePress](https://vitepress.dev/) — documentation site (`docs/`)

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- GETTING STARTED -->

# 🤯 Quick Start Guide

To get started with having your own instance of Lnkify, follow the steps described in the following section

## 🚦 Get an API Key first

Lnkify uses [IP Registry](https://ipregistry.co/) for Geo-location look-ups to track hits (free for 100,000 lookups)

Obtain an **API key** from the [ipregistry.co](https://ipregistry.co) website

## 💾 Installation

> **Requirements:** Node.js **>= 22** and [pnpm](https://pnpm.io) (`corepack enable` will provision the pinned version).

### Docker Compose (recommended)

```bash
cp .env.example .env          # then set JWT_SECRET (and optionally IPREGISTRY_API_KEY)
docker compose up --build
```

Caddy serves the dashboard and docs (with automatic TLS), and the API runs on
port `4000`.

### From source (local development)

```bash
# Server (GraphQL API)
cd server
cp .env.example .env          # set DATABASE_URL, DIRECT_URL, JWT_SECRET, APIKEY_PEPPER
pnpm install
pnpm run db-init              # apply Prisma migrations to your database
pnpm run dev                  # starts the GraphQL API on :4000

# Dashboard (in a second terminal)
cd app
pnpm install
pnpm run dev                  # starts the Vite dev server
```

To build the dashboard for production: `cd app && pnpm run build`. The docs
(`docs/`) follow the same `pnpm run build` pattern.

> **Tip:** `pnpm run seed:test` (in `server/`) creates a fully-populated test
> account with ~2 weeks of realistic data for local testing.

### Backup & restore (PostgreSQL)

The database is the only stateful service (Docker volume `db-data`). Back it up
with `pg_dump` and restore with `pg_restore`/`psql`.

```bash
# Backup (compose stack)
docker compose exec -T db pg_dump -U postgres -d lnkify -Fc > lnkify-$(date +%F).dump

# Restore into a fresh database
docker compose exec -T db pg_restore -U postgres -d lnkify --clean --if-exists < lnkify-YYYY-MM-DD.dump
```

Run backups on a schedule (cron / a sidecar) and store them off-host. For an
external/managed Postgres, point `pg_dump` / `pg_restore` at that database's
host directly. After restoring, `pnpm run db-init` (or container startup)
reconciles any pending migrations.

<p align="right">(<a href="#top">back to top</a>)</p>

# 🛣 Roadmap

This project is far from perfect, and we'll reach there one day, or at least get close.

- ✅ Link-in-bio (shipped)
- Admin Panel Support
- Multiple Subdomain Support
- Email Notifications for hits (when enabled)
- Custom OG Preview for social sharing
- One-Click Deploys
- Password-protected links

Have a look at the [issues](https://github.com/lnkify/lnkify-app/issues) for the full list of proposed features and
enhancements, and open one to suggest your own.

<p align="right">(<a href="#top">back to top</a>)</p>

# 📐 Architecture

lnkify runs as a small set of containers behind Caddy, which terminates TLS and routes each
hostname to the right service:

```
Browser
  │
  ▼
Caddy (:443, automatic TLS)
  ├── app.lnkify.io   /graphql*        ──►  server  (Express + Apollo :4000)
  ├── app.lnkify.io   /*               ──►  app     (dashboard SPA, nginx)
  ├── lnkify.io       /graphql*, /llms* ─►  server
  ├── lnkify.io       /<slug>          ──►  server  (302 redirect)
  ├── mcp.lnkify.io                    ──►  server  (MCP endpoint /mcp)
  └── docs.lnkify.io                   ──►  docs    (VitePress static site)

server ──► PostgreSQL (state)  +  Redis (optional: rate limits, MCP sessions, idempotency)
```

See the [Architecture guide](https://docs.lnkify.io/self-hosting/) for the full breakdown.

<!-- CONTRIBUTING -->

# 🌈 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any
contributions you make are **greatly appreciated**.

If you have a suggestion that would make this better, please fork the repo and create a pull request. You can also
simply open an issue with the tag "enhancement".
Don't forget to give the project a star! Thanks again!

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Also, refer to [`CONTRIBUTING.md`](CONTRIBUTING.md)

<p align="right">(<a href="#top">back to top</a>)</p>


# Contributors

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/just-moh-it">
        <img src="https://avatars.githubusercontent.com/u/48997634?v=4" width="100;" alt="Just-Moh-it" />
        <br />
        <sub><b>Mohit Yadav</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/itzderock">
        <img src="https://avatars.githubusercontent.com/u/14848722?v=4" width="100;" alt="ItzDerock" />
        <br />
        <sub><b>Derock</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/szilarddoro">
        <img src="https://avatars.githubusercontent.com/u/10910174?s=60&v=4" width="100;" alt="rizwan95" />
        <br />
        <sub><b>Rizwan Ahmed</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/petrleocompel">
        <img src="https://avatars.githubusercontent.com/u/9423543?s=60&v=4" width="100;" alt="petrleocompel" />
        <br />
        <sub><b>Petr Leo Compel</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/Sujith46">
        <img src="https://avatars.githubusercontent.com/u/37608689?v=4" width="100;" alt="Sujith46" />
        <br />
        <sub><b>Sujith</b></sub>
      </a>
    </td>
  </tr>
</table>

# 👋 Authors

Lnkify was originally created by [Mohit Yadav](https://github.com/just-moh-it) and has since evolved into a standalone project maintained by the Lnkify community. See the full list of [contributors](https://github.com/lnkify/lnkify-app/graphs/contributors).

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- LICENSE -->

# 🛡 License

Distributed under the **MIT License**. See [`LICENSE.md`](LICENSE.md) for more information.

<p align="right">(<a href="#top">back to top</a>)</p>

# 🌟 Star this project

If you believe this project has potential, feel free to **star this repo**.

<!-- MARKDOWN LINKS & IMAGES -->

<!-- https://www.markdownguide.org/basic-syntax/#reference-style-links -->

[contributors-shield]: https://img.shields.io/github/contributors/lnkify/lnkify-app.svg?style=flat-square&logo=github
[contributors-url]: https://github.com/lnkify/lnkify-app/graphs/contributors
[last-commit-shield]: https://img.shields.io/github/last-commit/lnkify/lnkify-app?style=flat-square&logo=anchor
[last-commit-url]: https://github.com/lnkify/lnkify-app/commit/main
[forks-shield]: https://img.shields.io/github/forks/lnkify/lnkify-app.svg?style=flat-square&logo=curseforge
[forks-url]: https://github.com/lnkify/lnkify-app/network/members
[stars-shield]: https://img.shields.io/github/stars/lnkify/lnkify-app.svg?style=flat-square&logo=Apache-Spark
[stars-url]: https://github.com/lnkify/lnkify-app/stargazers
[issues-shield]: https://img.shields.io/github/issues/lnkify/lnkify-app.svg?style=flat-square&logo=testing-library
[issues-url]: https://github.com/lnkify/lnkify-app/issues
[license-shield]: https://img.shields.io/github/license/lnkify/lnkify-app.svg?style=flat-square&logo=gmail
[license-url]: https://github.com/lnkify/lnkify-app/blob/main/LICENSE.md

## API Documentation

### Authentication

lnkify supports two authentication methods for the GraphQL API:

1. **JWT Bearer Token** — Used by the dashboard. Obtained via `signup`/`login` mutations.  
   `Authorization: Bearer <jwt>`

2. **API Key** — For programmatic/server-to-server access.  
   `x-api-key: <key>` or `Authorization: Bearer lf_live_<key>`

API keys can be created and managed from the **API Keys** screen in the dashboard. Keys are scoped to the full account of the creating user.

### Rate Limiting

| Endpoint | Default Limit | Window |
|----------|--------------|--------|
| `POST /graphql` | 120 requests | 1 minute |
| Redirect path | 600 requests | 1 minute |
| Bulk operations | 10 calls | 1 minute |

Rate limit headers are returned on every response:
- `RateLimit-Limit`
- `RateLimit-Remaining`  
- `RateLimit-Reset`

Exceeded requests receive HTTP 429 with a `Retry-After` header.

### Bulk Operations

Three mutations accept arrays and return per-item results:

- `createLnkifies(inputs: [CreateLnkifyInput!]!): [BulkLnkifyResult!]!`
- `updateLnkifies(inputs: [UpdateLnkifyInput!]!): [BulkLnkifyResult!]!`
- `deleteLnkifies(ids: [ID!]!): [BulkDeleteResult!]!`

Maximum batch size: 100 items (configurable via `BULK_MAX_ITEMS`). Partial success — one failed item does not abort the rest.
