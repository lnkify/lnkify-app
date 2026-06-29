import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  schema: "src/api/**/*.graphql",
  generates: {
    "src/__generated__/resolvers.ts": {
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        contextType: "../context#Context",
        mappers: {
          lnkify: "@prisma/client#Lnkify as PrismaLnkify",
          User: "@prisma/client#User as PrismaUser",
          ApiKey: "@prisma/client#ApiKey as PrismaApiKey",
          Domain: "@prisma/client#Domain as PrismaDomain",
          hit: "@prisma/client#Hits as PrismaHits",
          Subscription: "@prisma/client#Subscription as PrismaSubscription",
          Webhook: "@prisma/client#Webhook as PrismaWebhook",
          WebhookDelivery: "@prisma/client#WebhookDelivery as PrismaWebhookDelivery",
          BioPage: "@prisma/client#BioPage as PrismaBioPage",
          BioLink: "@prisma/client#BioLink as PrismaBioLink",
        },
        namingConvention: "keep",
        useIndexSignature: true,
      },
    },
  },
};

export default config;
