import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { fireEvent } from "../utils/webhookDelivery";

// Bio pages are served at /bio/:slug rather than lnkify.io/<slug> to avoid
// conflicting with short-link slugs. The plan target lnkify.io/<slug> is
// handled by the main redirect handler (all.ts) which matches Lnkify records;
// asset hosting the bio page at the root path would shadow all short-links
// that happen to share a slug.

// User-controlled values are interpolated into HTML below, so every one must
// be escaped. Without this, a bio title/label/url can inject <script> or a
// javascript: href and run in visitors' browsers (stored XSS).
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Only http/https/mailto are safe in an href. Anything else (javascript:,
// data:, vbscript:, …) is rejected to "#".
function safeHref(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "mailto:") {
      return escapeHtml(rawUrl);
    }
  } catch {
    // not an absolute URL — fall through
  }
  return "#";
}

export async function handleBio(req: Request, res: Response, prisma: PrismaClient): Promise<void> {
  const slug = req.params.slug;
  if (!slug) {
    res.status(404).send("Not found");
    return;
  }

  const bioPage = await prisma.bioPage.findUnique({
    where: { slug },
    include: { links: { orderBy: { order: "asc" } } },
  });

  if (!bioPage) {
    res.status(404).send("Bio page not found");
    return;
  }

  if (bioPage.userId) {
    // Bio page views are tracked ONLY via the bio.viewed webhook, not recorded
    // in the Hits table. This is intentional: Hits.lnkifyId is non-nullable in
    // the Prisma schema and bio pages are not Lnkify/shortlink records.
    // If a future schema migration makes lnkifyId optional (nullable), hit
    // tracking via handleHitInsert({ bioLinkId: bioPage.id }) can be added here.
    fireEvent(prisma, bioPage.userId, "bio.viewed", { id: bioPage.id, slug }).catch(() => {});
  }

  const title = escapeHtml(bioPage.title || slug);

  const linksHtml = bioPage.links.map(link => `
    <a href="${safeHref(link.url)}" class="bio-link" target="_blank" rel="noopener noreferrer">
      ${escapeHtml(link.label || link.url)}
    </a>
  `).join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      display: flex; justify-content: center; align-items: center;
      min-height: 100vh; background: #0f172a; color: #e2e8f0;
    }
    .bio-container { max-width: 480px; width: 100%; padding: 2rem; }
    .bio-container h1 { font-size: 1.5rem; margin-bottom: 2rem; text-align: center; }
    .bio-link {
      display: block; padding: 1rem; margin-bottom: 0.75rem;
      background: #1e293b; border: 1px solid #334155; border-radius: 0.5rem;
      color: #93c5fd; text-decoration: none; text-align: center;
      transition: background 0.2s;
    }
    .bio-link:hover { background: #334155; }
  </style>
</head>
<body>
  <div class="bio-container">
    <h1>${title}</h1>
    ${linksHtml}
  </div>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
}
