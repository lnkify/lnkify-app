import { defineConfig } from "vitepress";

export default defineConfig({
  vite: {
    build: {
      target: ["es2022", "edge89", "firefox91", "chrome94", "safari15"],
    },
  },
  title: "lnkify Docs",
  description: "Documentation for lnkify — open-source URL shortener with GraphQL API and MCP server.",
  base: "/",
  cleanUrls: true,
  lastUpdated: true,
  appearance: "force-dark",
  sitemap: { hostname: "https://docs.lnkify.io" },

  // Shiki has no `caddyfile`/`env` grammars; alias to the closest built-ins so
  // those code fences keep highlighting instead of falling back to plain text.
  markdown: {
    languageAlias: {
      caddyfile: "nginx",
      env: "ini",
    },
  },

  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    ["meta", { property: "og:title", content: "lnkify Docs" }],
    ["meta", { property: "og:description", content: "Documentation for lnkify — open-source URL shortener." }],
    ["meta", { name: "theme-color", content: "#5B5BF6" }],
  ],

  themeConfig: {
    logo: "/logo.svg",
    search: { provider: "local" },

    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "Developer", link: "/developer/" },
      { text: "Self-Hosting", link: "/self-hosting/" },
      { text: "GitHub", link: "https://github.com/lnkify/lnkify-app" },
    ],

    sidebar: {
      "/guide/": [
        {
          text: "User Guide",
          items: [
            { text: "Getting Started", link: "/guide/getting-started" },
            { text: "Accounts", link: "/guide/accounts" },
            { text: "Creating Shortlinks", link: "/guide/creating-shortlinks" },
            { text: "Managing Shortlinks", link: "/guide/managing-shortlinks" },
            { text: "Analytics", link: "/guide/analytics" },
            { text: "Custom Domains", link: "/guide/custom-domains" },
            { text: "Bio Pages", link: "/guide/bio-pages" },
            { text: "Webhooks", link: "/guide/webhooks" },
            { text: "API Keys", link: "/guide/api-keys" },
            { text: "Settings", link: "/guide/profile-settings" },
            { text: "Billing & Usage", link: "/guide/billing-and-usage" },
          ],
        },
      ],

      "/developer/": [
        {
          text: "Developer Docs",
          items: [
            { text: "Overview", link: "/developer/" },
            { text: "Authentication", link: "/developer/authentication" },
            { text: "Rate Limits", link: "/developer/rate-limits" },
            { text: "Errors", link: "/developer/errors" },
            { text: "HTTP Routes", link: "/developer/http-routes" },
          ],
        },
        {
          text: "GraphQL API",
          items: [
            { text: "Overview", link: "/developer/graphql/" },
            { text: "Queries", link: "/developer/graphql/queries" },
            { text: "Mutations", link: "/developer/graphql/mutations" },
            { text: "Types", link: "/developer/graphql/types" },
            { text: "Examples", link: "/developer/graphql/examples" },
          ],
        },
        {
          text: "CLI",
          items: [
            { text: "Overview", link: "/developer/cli/" },
            { text: "Installation", link: "/developer/cli/installation" },
            { text: "Authentication", link: "/developer/cli/authentication" },
            { text: "Commands", link: "/developer/cli/commands" },
            { text: "CLI + MCP", link: "/developer/cli/mcp" },
            { text: "Examples", link: "/developer/cli/examples" },
          ],
        },
        {
          text: "MCP Server",
          items: [
            { text: "Overview", link: "/developer/mcp/" },
            { text: "Connecting", link: "/developer/mcp/connecting" },
            { text: "Authentication", link: "/developer/mcp/authentication" },
            { text: "Tools", link: "/developer/mcp/tools" },
            { text: "Resources", link: "/developer/mcp/resources" },
            { text: "Idempotency", link: "/developer/mcp/idempotency" },
            { text: "Discovery", link: "/developer/mcp/discovery" },
          ],
        },
      ],

      "/self-hosting/": [
        {
          text: "Self-Hosting",
          items: [
            { text: "Architecture", link: "/self-hosting/" },
            { text: "Quick Start", link: "/self-hosting/quick-start" },
            { text: "Configuration", link: "/self-hosting/configuration" },
            { text: "DNS & TLS", link: "/self-hosting/dns-and-tls" },
            { text: "Reverse Proxy", link: "/self-hosting/reverse-proxy" },
            { text: "Database", link: "/self-hosting/database" },
            { text: "Scaling", link: "/self-hosting/scaling" },
            { text: "Upgrading", link: "/self-hosting/upgrading" },
            { text: "Troubleshooting", link: "/self-hosting/troubleshooting" },
          ],
        },
      ],
    },

    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © 2026 lnkify",
    },

    editLink: {
      pattern: "https://github.com/lnkify/lnkify-app/edit/main/docs/:path",
    },

    socialLinks: [
      { icon: "github", link: "https://github.com/lnkify/lnkify-app" },
    ],
  },
});
