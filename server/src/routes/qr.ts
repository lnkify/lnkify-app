import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { generateQRCode, QR_DEFAULT_SIZE, QR_MAX_SIZE } from "../utils/qrCode";
import { logger } from "../utils/logger";
import { env } from "../utils/env";

export async function handleQR(req: Request, res: Response, prisma: PrismaClient): Promise<void> {
  const slug = req.params.slug;
  if (!slug) {
    res.status(400).send("Missing slug");
    return;
  }

  const lnkify = await prisma.lnkify.findFirst({
    where: { lnkify: slug },
    include: { domain: true },
  });
  if (!lnkify) {
    res.status(404).send("Shortlink not found");
    return;
  }

  const format = req.params.format === "png" ? "png" : "svg";
  const size = Math.min(Math.max(parseInt(req.query.size as string) || QR_DEFAULT_SIZE, 64), QR_MAX_SIZE);
  const ecc = (req.query.ecc as string) || "M";

  const origin = lnkify.domain?.hostname
    ? `https://${lnkify.domain.hostname}`
    : env.PUBLIC_BASE_URL;
  const shortUrl = `${origin}/${slug}?qr=1`;

  try {
    const qr = await generateQRCode(shortUrl, format, size, ecc);

    if (format === "png") {
      const base64Data = qr.replace(/^data:image\/png;base64,/, "");
      const imgBuffer = Buffer.from(base64Data, "base64");
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(imgBuffer);
    } else {
      res.setHeader("Content-Type", "image/svg+xml");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(qr);
    }
  } catch (err) {
    logger.error({ err }, "qr code generation failed");
    res.status(500).send("QR code generation failed");
  }
}
