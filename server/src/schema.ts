import path from "path";
import { loadFilesSync } from "@graphql-tools/load-files";
import { mergeTypeDefs, mergeResolvers } from "@graphql-tools/merge";
import { makeExecutableSchema } from "@graphql-tools/schema";

const ext = __filename.endsWith(".ts") ? "ts" : "js";

const typeDefs = loadFilesSync(path.join(__dirname, "api/**/*.graphql"));
const loaded = loadFilesSync(path.join(__dirname, `api/**/*.${ext}`));

// The glob also picks up helper modules colocated with resolvers (e.g.
// bulk/rateLimitGuard.ts, lnkify/ext/rules.ts). Those have no default export,
// so loadFilesSync returns their named exports (functions, schemas, consts),
// which mergeResolvers would treat as bogus resolver types. Resolver modules
// always `export default` a map of TypeName -> field object, so keep only
// modules whose top-level values are all objects.
const isResolverMap = (m: unknown): boolean => {
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const values = Object.values(m as Record<string, unknown>);
  return values.length > 0 && values.every((v) => v !== null && typeof v === "object");
};
const resolvers = loaded.filter(isResolverMap);

const schemaWithResolvers = makeExecutableSchema({
  typeDefs: mergeTypeDefs(typeDefs),
  resolvers: mergeResolvers(resolvers),
});

export default schemaWithResolvers;
