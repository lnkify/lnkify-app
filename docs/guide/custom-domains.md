# Custom Domains

By default your shortlinks live on the instance's primary domain. Custom domains let you serve links from your own hostname (e.g. `go.yourbrand.com/launch`) for a branded experience. Domains are managed from the **Domains** screen (`/domains`).

## How It Works

1. You add a hostname — lnkify generates a unique verification token.
2. You add a DNS **TXT** record proving you control the hostname, and point the hostname at your lnkify instance.
3. You click **Verify**. lnkify looks up the TXT record; on success the domain is marked verified and TLS is provisioned automatically.
4. You select the domain when creating a link.

## Adding a Domain

1. Open **Domains** from the dashboard sidebar (`/domains`)
2. Click **Add Domain** and enter the hostname (e.g. `go.yourbrand.com`)
3. lnkify shows a verification token of the form `lnkify-verify=xxxxxxxxxxxxxxxxxxxxxxxx`

## Verifying Ownership

Add the following DNS records at your DNS provider:

| Record | Name / Host | Value |
|--------|-------------|-------|
| `TXT` | `_lnkify-verify.go.yourbrand.com` | `lnkify-verify=<your token>` |
| `CNAME` (or `A`) | `go.yourbrand.com` | your lnkify instance host (or its IP) |

Then return to the **Domains** screen and click **Verify**. lnkify resolves the `_lnkify-verify.<hostname>` TXT record and compares it to your token. Once it matches, the domain's status becomes **verified**.

::: tip TLS is automatic
After verification, certificates are issued on demand by Caddy the first time the domain is hit (the domain's `sslStatus` moves to `active`). Self-hosters: this requires Caddy's on-demand TLS — see [Reverse Proxy](/self-hosting/reverse-proxy) and [DNS & TLS](/self-hosting/dns-and-tls).
:::

## Using a Domain for Links

When creating or editing a shortlink, choose your verified domain from the domain selector. The link will resolve at `https://<your-domain>/<slug>`. See [Creating Shortlinks](/guide/creating-shortlinks).

## Plan Limits

The number of custom domains depends on your plan (enforced only when billing is enabled — see [Billing & Usage](/guide/billing-and-usage)):

| Plan | Custom domains |
|------|----------------|
| Free | 0 |
| Starter | 1 |
| Pro | 5 |

A default self-hosted instance (`BILLING_ENFORCE=false`) does not enforce these limits.

## Via API / MCP

Domains can also be managed programmatically: the GraphQL `addDomain`, `verifyDomain`, `deleteDomain` mutations and the `domains` query (see [Mutations](/developer/graphql/mutations)), or the MCP `add_domain`, `verify_domain`, `list_domains`, `delete_domain` tools (see [MCP Tools](/developer/mcp/tools)).

**Next:** [Bio Pages](/guide/bio-pages)
