import { z } from "zod";
import { targetUrlSchema, customSlugSchema, bioLinkUrlSchema, bioPageSlugSchema } from "../validation";

// Raw shapes (ZodRawShape) are the source of truth for tool inputs. They are
// passed DIRECTLY to `server.tool(name, description, shape, handler)` so the SDK
// validates incoming arguments and passes typed args to the handler — without an
// empty `z.object({})` stripping every key. `z.object(shape)` is derived where a
// standalone schema is needed (e.g. tests, output validation).
//
// `_meta` is intentionally NOT part of any input shape: per the MCP spec it lives
// at the JSON-RPC params level and is surfaced to handlers as `extra._meta`.

export const WhoamiShape = {};
export const WhoamiResult = z.object({
  userId: z.string(),
});

// Shared cursor pagination for list tools. `limit` is bounded so a large account
// can't force an unbounded findMany into memory; `cursor` is the id of the last
// item from the previous page.
export const PaginationShape = {
  limit: z.number().int().min(1).max(200).optional(),
  cursor: z.string().optional(),
};

export const ListLnkifiesShape = { ...PaginationShape };

export const GetLnkifyShape = {
  id: z.string(),
};
export const GetLnkifyInput = z.object(GetLnkifyShape);

export const LinkRuleSchema = z.object({
  type: z.enum(["country", "device", "time"]),
  value: z.string().min(1).max(64),
  target: targetUrlSchema,
});

export const CreateLnkifyShape = {
  target: targetUrlSchema,
  slug: customSlugSchema.optional(),
  domainId: z.string().optional(),
  rules: z.array(LinkRuleSchema).max(20).optional(),
};
export const CreateLnkifyInput = z.object(CreateLnkifyShape);

export const UpdateLnkifyItemShape = {
  id: z.string(),
  target: targetUrlSchema.optional(),
  title: z.string().optional(),
  enableTracking: z.boolean().optional(),
};
export const UpdateLnkifyInput = z.object(UpdateLnkifyItemShape);

export const UpdateLnkifiesShape = {
  inputs: z.array(UpdateLnkifyInput).min(1).max(100),
};
export const UpdateLnkifiesInput = z.object(UpdateLnkifiesShape);

export const DeleteLnkifiesShape = {
  ids: z.array(z.string()).min(1).max(100),
};
export const DeleteLnkifiesInput = z.object(DeleteLnkifiesShape);

export const BulkDeleteResult = z.array(
  z.object({
    index: z.number(),
    id: z.string(),
    ok: z.boolean(),
    error: z.string().optional(),
  }),
);

export const GetHitStatsShape = {
  id: z.string(),
  limit: z.number().int().min(1).max(1000).optional(),
};
export const GetHitStatsInput = z.object(GetHitStatsShape);

export const GetQRCodeShape = {
  slug: z.string(),
  domainId: z.string().optional(),
  format: z.enum(["svg", "png", "data"]).optional(),
  size: z.number().min(64).max(1024).optional(),
  ecc: z.enum(["L", "M", "Q", "H"]).optional(),
};
export const GetQRCodeInput = z.object(GetQRCodeShape);

const hostnameSchema = z.string().min(1).regex(
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/i,
  "Invalid domain hostname",
);

export const AddDomainShape = {
  hostname: hostnameSchema,
};
export const AddDomainInput = z.object(AddDomainShape);

export const VerifyDomainShape = {
  id: z.string(),
};
export const VerifyDomainInput = z.object(VerifyDomainShape);

export const ListDomainsShape = { ...PaginationShape };

export const DeleteDomainShape = {
  id: z.string(),
};
export const DeleteDomainInput = z.object(DeleteDomainShape);

export const CreateWebhookShape = {
  url: z.string().url(),
  events: z.array(z.union([z.literal("link.created"), z.literal("link.clicked"), z.literal("bio.viewed")])).min(1),
};
export const CreateWebhookInput = z.object(CreateWebhookShape);

export const ListWebhooksShape = { ...PaginationShape };

export const DeleteWebhookShape = {
  id: z.string(),
};
export const DeleteWebhookInput = z.object(DeleteWebhookShape);

export const CreateBioPageShape = {
  slug: bioPageSlugSchema,
  theme: z.string().optional(),
  title: z.string().optional(),
};
export const CreateBioPageInput = z.object(CreateBioPageShape);

export const AddBioLinkShape = {
  bioPageId: z.string(),
  label: z.string().optional(),
  url: bioLinkUrlSchema,
  order: z.number().int().optional(),
};
export const AddBioLinkInput = z.object(AddBioLinkShape);

export const ListBioPagesShape = { ...PaginationShape };

export const GetSubscriptionInput = z.object({});
export type GetSubscriptionInput = z.infer<typeof GetSubscriptionInput>;
export const GetUsageInput = z.object({});
export type GetUsageInput = z.infer<typeof GetUsageInput>;
