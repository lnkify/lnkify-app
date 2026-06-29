import type { Context } from "../../../../context";
import type { Resolvers } from "../../../../__generated__/resolvers";
import { generateQRCode } from "../../../../utils/qrCode";
import { env } from "../../../../utils/env";

const resolvers: Resolvers<Context> = {
  lnkify: {
    qrCode: async (lnkify, args, ctx) => {
      const format = (args?.format || "svg") as "svg" | "png" | "data";
      const size = args?.size || 256;
      const ecc = args?.ecc || "M";
      // Build from the link's custom domain if set, else the public apex.
      const domain = lnkify.domainId
        ? await ctx.prisma.domain.findUnique({ where: { id: lnkify.domainId } })
        : null;
      const origin = domain?.hostname ? `https://${domain.hostname}` : env.PUBLIC_BASE_URL;
      const shortUrl = `${origin}/${lnkify.lnkify}?qr=1`;

      if (format === "data") {
        const svg = await generateQRCode(shortUrl, "svg", size, ecc);
        return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
      }

      return generateQRCode(shortUrl, format, size, ecc);
    },
  },
};
export default resolvers;
