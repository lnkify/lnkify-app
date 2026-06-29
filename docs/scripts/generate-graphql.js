import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parse, visit } from "graphql";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, "../../server/src/api");
const outputDir = path.resolve(__dirname, "../.vitepress/data");

function readAllGraphqlFiles(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...readAllGraphqlFiles(fullPath));
    } else if (entry.name.endsWith(".graphql")) {
      results.push(fs.readFileSync(fullPath, "utf-8"));
    }
  }
  return results;
}

const sources = readAllGraphqlFiles(apiDir);

const typeDescriptions = {
  lnkify: "A shortened URL (shortlink).",
  hit: "A single click/redirect event recorded for a shortlink.",
  User: "A registered user account.",
  ApiKey: "An API key used for programmatic access.",
  AuthPayload: "Authentication response containing a JWT and the user.",
  CreatedApiKey: "A newly created API key, including the secret (only shown once).",
  BulkLnkifyResult: "Result for one item in a bulk create/update operation.",
  BulkDeleteResult: "Result for one item in a bulk delete operation.",
  byCountryGraphItem: "Hit count aggregated by country for a shortlink.",
  timezone: "Timezone information from IP geolocation.",
  location: "Location information from IP geolocation.",
  country: "Country information from IP geolocation.",
  continent: "Continent information from IP geolocation.",
  browser: "Browser information extracted from the user agent.",
  os: "Operating system information extracted from the user agent.",
};

const fieldDescriptions = {
  lnkify: {
    id: "Unique identifier for the shortlink.",
    user: "The user who owns this shortlink.",
    target: "The destination URL that this shortlink redirects to.",
    lnkify: "The short slug (the part after the / in the URL).",
    hits: "List of click/redirect events for this shortlink.",
    hitCount: "Total number of clicks/redirects.",
    title: "Optional display title for the shortlink.",
    enableTracking: "Whether click tracking is enabled for this shortlink.",
    byCountryGraph: "Hit counts broken down by country.",
    createdAt: "ISO 8601 timestamp of when the shortlink was created.",
    updatedAt: "ISO 8601 timestamp of when the shortlink was last updated.",
  },
  hit: {
    id: "Unique identifier for the hit event.",
    lnkify: "The shortlink that was clicked.",
    ip: "IP address of the visitor (anonymized).",
    type: "Connection type (e.g. residential, business).",
    isp: "Internet Service Provider name.",
    timezone: "Timezone information of the visitor.",
    location: "Geographic location of the visitor.",
    browser: "Browser name and version.",
    os: "Operating system name and version.",
    createdAt: "ISO 8601 timestamp of the hit event.",
    updatedAt: "ISO 8601 timestamp of the last update.",
  },
  User: {
    id: "Unique identifier for the user.",
    lnkifies: "List of shortlinks owned by this user.",
    name: "Display name of the user.",
    email: "Email address of the user.",
    createdAt: "ISO 8601 timestamp of account creation.",
    updatedAt: "ISO 8601 timestamp of last profile update.",
  },
  ApiKey: {
    id: "Unique identifier for the API key.",
    label: "Human-readable label for the key (e.g. 'CI/CD pipeline').",
    prefix: "First 8 characters of the key for identification.",
    last4: "Last 4 characters of the key for verification.",
    lastUsedAt: "ISO 8601 timestamp of when the key was last used.",
    expiresAt: "ISO 8601 timestamp of when the key expires (null = never).",
    createdAt: "ISO 8601 timestamp of key creation.",
  },
  AuthPayload: {
    token: "JWT access token.",
    user: "The authenticated user.",
  },
  CreatedApiKey: {
    apiKey: "The API key metadata object.",
    secret: "The full API key secret (only shown once at creation).",
  },
  BulkLnkifyResult: {
    index: "Zero-based index of this item in the input array.",
    ok: "Whether this item succeeded.",
    lnkify: "The created/updated shortlink (on success).",
    error: "Error message (on failure).",
  },
  BulkDeleteResult: {
    index: "Zero-based index of this item in the input array.",
    id: "The ID of the shortlink that was deleted.",
    ok: "Whether this item succeeded.",
    error: "Error message (on failure).",
  },
  byCountryGraphItem: {
    country: "Country information.",
    count: "Number of hits from this country.",
  },
  timezone: {
    name: "Timezone name (e.g. America/New_York).",
    offset: "UTC offset in seconds.",
    id: "Timezone identifier.",
    abbreviation: "Timezone abbreviation (e.g. EST).",
  },
  location: {
    name: "Location name.",
    city: "City name.",
    postal: "Postal/ZIP code.",
    country: "Country information.",
    continent: "Continent information.",
  },
  country: {
    name: "Country name (e.g. United States).",
    code: "ISO 3166-1 alpha-2 country code (e.g. US).",
  },
  continent: {
    name: "Continent name (e.g. North America).",
    code: "Continent code (e.g. NA).",
  },
  browser: {
    name: "Browser name (e.g. Chrome).",
    version: "Browser version string.",
  },
  os: {
    name: "Operating system name (e.g. macOS).",
    version: "OS version string.",
  },
  Subscription: {
    plan: "Current plan tier (FREE, STARTER, PRO).",
    status: "Subscription status (active, past_due, canceled, etc.).",
    currentPeriodEnd: "ISO 8601 timestamp when the current billing period ends.",
    cancelAtPeriodEnd: "Whether the subscription will cancel at period end.",
  },
  UsageMeter: {
    linksCreated: "Number of links created in the current billing period.",
    allowance: "Maximum links allowed in the current billing period (null = unlimited).",
    refillLinks: "Number of additional links purchased via auto-refill this period.",
    periodStart: "ISO 8601 timestamp when the current usage period started.",
    periodEnd: "ISO 8601 timestamp when the current usage period ends.",
  },
  AutoRefillSetting: {
    enabled: "Whether auto-refill is turned on for this subscription.",
    thresholdPercent: "Usage percentage (0-100) that triggers an auto-refill purchase.",
    refillPackLinks: "Number of links to purchase per auto-refill pack.",
    maxMonthlySpend: "Maximum monthly spend cap in USD cents for auto-refill.",
  },
  BillingPlan: {
    plan: "Plan identifier (FREE, STARTER, PRO).",
    interval: "Billing interval (MONTHLY or ANNUAL).",
    priceId: "Stripe price ID for the plan and interval combination.",
    displayPrice: "Formatted price string (e.g. '$19').",
    displayPerMonth: "Formatted price per month string (e.g. '$19/mo').",
    yearlyTotal: "Formatted yearly total for annual plans (e.g. '$228/year').",
    links: "Number of links included per billing period.",
    description: "Plan description text.",
    features: "Array of feature strings included in the plan.",
  },
  Domain: {
    id: "Unique identifier for the domain.",
    hostname: "The custom domain hostname (e.g. 'links.example.com').",
    verified: "Whether DNS ownership has been verified.",
    verificationToken: "TXT record value used for DNS verification.",
    createdAt: "ISO 8601 timestamp of domain registration.",
  },
  Webhook: {
    id: "Unique identifier for the webhook.",
    url: "Destination URL that receives POST events.",
    events: "Array of event types this webhook subscribes to.",
    createdAt: "ISO 8601 timestamp of webhook creation.",
  },
  WebhookDelivery: {
    id: "Unique identifier for the delivery attempt.",
    event: "Event type that triggered the delivery.",
    status: "HTTP status code returned by the endpoint.",
    sentAt: "ISO 8601 timestamp of the delivery attempt.",
  },
  BioPage: {
    id: "Unique identifier for the bio page.",
    slug: "URL slug for the bio page.",
    title: "Display title for the bio page.",
    theme: "Visual theme applied to the page.",
    links: "List of bio links on this page.",
    createdAt: "ISO 8601 timestamp of page creation.",
  },
  BioLink: {
    id: "Unique identifier for the bio link.",
    label: "Display label for the link.",
    url: "Destination URL.",
    order: "Sort order position on the bio page.",
    createdAt: "ISO 8601 timestamp of link creation.",
  },
};

const inputDescriptions = {
  CreateLnkifyInput: "Input fields for creating a single shortlink in a bulk operation.",
  UpdateLnkifyInput: "Input fields for updating a single shortlink in a bulk operation.",
};

const inputFieldDescriptions = {
  CreateLnkifyInput: {
    target: "Destination URL (required).",
    lnkify: "Custom slug (optional, auto-generated if omitted).",
    title: "Display title for the shortlink.",
    enableTracking: "Whether to enable click tracking.",
  },
  UpdateLnkifyInput: {
    id: "ID of the shortlink to update (required).",
    target: "New destination URL.",
    title: "New display title.",
    enableTracking: "Whether to enable click tracking.",
  },
};

const queryDescriptions = {
  getLnkifyInfo: "Get a single shortlink by its ID.",
  getUserInfo: "Get the authenticated user's profile.",
  getApiKeys: "List all API keys for the authenticated user.",
  hit: "Get a single hit/click event by its ID.",
  ping: "Health check endpoint. Returns 'pong'.",
  meSub: "Get the authenticated user's current subscription details.",
  meUsage: "Get the authenticated user's current billing period usage.",
  meAutoRefill: "Get the authenticated user's auto-refill settings.",
  plans: "List all available billing plans.",
  getTargetByLnkify: "Resolve a shortlink slug to its target URL.",
  targetUrl: "Resolve a slug to its destination URL. Pass `hostname` to resolve a link on a verified custom domain; omit it for the default apex.",
  lnkifyConnection: "Paginated list of shortlinks owned by the authenticated user, with optional search and total count.",
  lnkifyAnalytics: "Aggregate analytics across all links owned by the authenticated user (totals and top links).",
};

const mutationDescriptions = {
  createLnkify: "Create a single shortlink. Returns the generated slug.",
  createLnkifies: "Bulk-create multiple shortlinks. Returns a result for each input.",
  updateLnkifies: "Bulk-update multiple shortlinks. Returns a result for each input.",
  deleteLnkifies: "Bulk-delete multiple shortlinks by ID. Returns a result for each ID.",
  createApiKey: "Create a new API key. The secret is only returned once.",
  revokeApiKey: "Revoke an API key by its ID. Returns true on success.",
  login: "Authenticate with email and password. Returns a JWT and user.",
  signup: "Register a new user account. Returns a JWT and user.",
  resetPassword: "Change the authenticated user's password.",
  createCheckoutSession: "Create a Stripe checkout session for plan upgrade/subscription.",
  createPortalSession: "Create a Stripe customer portal session for managing billing.",
  updateAutoRefill: "Update the auto-refill settings for the authenticated user's subscription.",
};

const argDescriptions = {
  createLnkify: {
    lnkify: "Custom slug (optional, auto-generated if omitted).",
    title: "Display title for the shortlink.",
    target: "Destination URL (required).",
    enableTracking: "Whether to enable click tracking.",
  },
  createLnkifies: {
    inputs: "Array of CreateLnkifyInput objects.",
  },
  updateLnkifies: {
    inputs: "Array of UpdateLnkifyInput objects.",
  },
  deleteLnkifies: {
    ids: "Array of shortlink IDs to delete.",
  },
  createApiKey: {
    label: "Human-readable label for the key (required).",
    expiresAt: "ISO 8601 timestamp when the key should expire (optional).",
  },
  revokeApiKey: {
    id: "ID of the API key to revoke.",
  },
  login: {
    email: "User's email address.",
    password: "User's password.",
  },
  signup: {
    name: "Display name for the new account.",
    email: "Email address for the new account.",
    password: "Password for the new account.",
  },
  resetPassword: {
    oldPassword: "Current password.",
    newPassword: "New password to set.",
  },
  getTargetByLnkify: {
    lnkify: "The shortlink slug to resolve.",
  },
  getLnkifyInfo: {
    id: "ID of the shortlink to fetch.",
  },
  hit: {
    id: "ID of the hit event to fetch.",
  },
  targetUrl: {
    lnkify: "The shortlink slug to resolve.",
    hostname: "Optional custom domain hostname.",
  },
  lnkifyConnection: {
    skip: "Number of items to skip (for pagination).",
    take: "Number of items to return (max 100).",
    search: "Free-text search across slug, target URL, and title.",
  },
  lnkifyAnalytics: {},
};

/**
 * Converts a graphql-js AST type node to a string representation.
 */
function printTypeNode(typeNode) {
  if (!typeNode) return "Unknown";
  switch (typeNode.kind) {
    case "NonNullType":
      return printTypeNode(typeNode.type) + "!";
    case "ListType":
      return "[" + printTypeNode(typeNode.type) + "]";
    case "NamedType":
      return typeNode.name.value;
    default:
      return "Unknown";
  }
}

/**
 * Extracts description string from an AST node, or empty string.
 */
function getDescription(node) {
  if (node.description && node.description.value) {
    return node.description.value;
  }
  return "";
}

// Parse each .graphql file individually to handle the pattern where multiple
// files each define `type Query { ... }` or `type Mutation { ... }` blocks.
// graphql-js rejects duplicate type definitions in a single SDL string.
function makeFieldMeta(field) {
  return {
    name: field.name.value,
    returnType: printTypeNode(field.type),
    description: getDescription(field),
    args: (field.arguments || []).map((arg) => ({
      name: arg.name.value,
      type: printTypeNode(arg.type),
    })),
  };
}

function parseGraphQLFiles(fileContents) {
  const astTypeDefs = new Map();
  const astInputDefs = new Map();
  const astEnumDefs = new Map();
  const astTypeDesc = new Map();
  const astInputDesc = new Map();
  const astEnumDesc = new Map();
  const queryFieldMap = new Map();
  const mutationFieldMap = new Map();

  for (const source of fileContents) {
    let ast;
    try {
      ast = parse(source);
    } catch (err) {
      console.error("Failed to parse GraphQL SDL:", err.message);
      continue;
    }

    visit(ast, {
      ObjectTypeDefinition(node) {
        const name = node.name.value;
        if (!astTypeDesc.has(name)) {
          astTypeDesc.set(name, getDescription(node));
        }
        if (name === "Query") {
          for (const field of (node.fields || [])) {
            if (!queryFieldMap.has(field.name.value)) {
              queryFieldMap.set(field.name.value, makeFieldMeta(field));
            }
          }
        } else if (name === "Mutation") {
          for (const field of (node.fields || [])) {
            if (!mutationFieldMap.has(field.name.value)) {
              mutationFieldMap.set(field.name.value, makeFieldMeta(field));
            }
          }
        } else {
          const defFields = (node.fields || []).map((f) => ({
            name: f.name.value,
            type: printTypeNode(f.type),
            description: getDescription(f),
          }));
          const existing = astTypeDefs.get(name) || [];
          const defNames = new Set(defFields.map((f) => f.name));
          astTypeDefs.set(name, [...defFields, ...existing.filter((f) => !defNames.has(f.name))]);
        }
      },
      ObjectTypeExtension(node) {
        const name = node.name.value;
        if (name === "Query") {
          for (const field of (node.fields || [])) {
            if (!queryFieldMap.has(field.name.value)) {
              queryFieldMap.set(field.name.value, makeFieldMeta(field));
            }
          }
        } else if (name === "Mutation") {
          for (const field of (node.fields || [])) {
            if (!mutationFieldMap.has(field.name.value)) {
              mutationFieldMap.set(field.name.value, makeFieldMeta(field));
            }
          }
        } else {
          const existing = astTypeDefs.get(name) || [];
          for (const field of (node.fields || [])) {
            if (!existing.find((f) => f.name === field.name.value)) {
              existing.push({
                name: field.name.value,
                type: printTypeNode(field.type),
                description: getDescription(field),
              });
            }
          }
          astTypeDefs.set(name, existing);
        }
      },
      InputObjectTypeDefinition(node) {
        if (!astInputDesc.has(node.name.value)) {
          astInputDesc.set(node.name.value, getDescription(node));
        }
        const defFields = (node.fields || []).map((f) => ({
          name: f.name.value,
          type: printTypeNode(f.type),
          description: getDescription(f),
        }));
        const existing = astInputDefs.get(node.name.value) || [];
        const defNames = new Set(defFields.map((f) => f.name));
        astInputDefs.set(node.name.value, [...defFields, ...existing.filter((f) => !defNames.has(f.name))]);
      },
      InputObjectTypeExtension(node) {
        const existing = astInputDefs.get(node.name.value) || [];
        for (const field of (node.fields || [])) {
          if (!existing.find((f) => f.name === field.name.value)) {
            existing.push({
              name: field.name.value,
              type: printTypeNode(field.type),
              description: getDescription(field),
            });
          }
        }
        astInputDefs.set(node.name.value, existing);
      },
      EnumTypeDefinition(node) {
        if (!astEnumDesc.has(node.name.value)) {
          astEnumDesc.set(node.name.value, getDescription(node));
        }
        if (!astEnumDefs.has(node.name.value)) {
          astEnumDefs.set(node.name.value, (node.values || []).map((v) => ({
            name: v.name.value,
            description: getDescription(v),
          })));
        }
      },
    });
  }

  return {
    astTypeDefs,
    astInputDefs,
    astEnumDefs,
    astTypeDesc,
    astInputDesc,
    astEnumDesc,
    queryFields: Array.from(queryFieldMap.values()),
    mutationFields: Array.from(mutationFieldMap.values()),
  };
}

const { astTypeDefs, astInputDefs, astEnumDefs, astTypeDesc, astInputDesc, astEnumDesc, queryFields, mutationFields } = parseGraphQLFiles(sources);

const typeNames = Array.from(astTypeDefs.keys());
const inputNames = Array.from(astInputDefs.keys());

// Build types output — use AST when available, fall back to regex for robustness
const types = [];
for (const name of typeNames) {
  let fields;
  if (astTypeDefs.has(name)) {
    fields = astTypeDefs.get(name).map((f) => ({
      name: f.name,
      type: f.type,
      description: (fieldDescriptions[name] && fieldDescriptions[name][f.name]) || f.description || "",
    }));
  } else {
    fields = [];
  }
  types.push({ name, description: typeDescriptions[name] || astTypeDesc.get(name) || "", fields });
}

const inputs = [];
for (const name of inputNames) {
  let fields;
  if (astInputDefs.has(name)) {
    fields = astInputDefs.get(name).map((f) => ({
      name: f.name,
      type: f.type,
      description: (inputFieldDescriptions[name] && inputFieldDescriptions[name][f.name]) || f.description || "",
    }));
  } else {
    fields = [];
  }
  inputs.push({ name, description: inputDescriptions[name] || astInputDesc.get(name) || "", fields });
}

const enums = [];
for (const [name, values] of astEnumDefs) {
  enums.push({ name, description: typeDescriptions[name] || astEnumDesc.get(name) || "", values });
}

const queries = queryFields.map((q) => ({
  name: q.name,
  description: queryDescriptions[q.name] || q.description || "",
  returnType: q.returnType,
  args: q.args.map((a) => ({
    name: a.name,
    type: a.type,
    description: (argDescriptions[q.name] && argDescriptions[q.name][a.name]) || "",
  })),
}));

const mutations = mutationFields.map((m) => ({
  name: m.name,
  description: mutationDescriptions[m.name] || m.description || "",
  returnType: m.returnType,
  args: m.args.map((a) => ({
    name: a.name,
    type: a.type,
    description: (argDescriptions[m.name] && argDescriptions[m.name][a.name]) || "",
  })),
}));

const output = { types, inputs, enums, queries, mutations };

fs.mkdirSync(outputDir, { recursive: true });
const outputPath = path.resolve(outputDir, "graphql.json");
fs.writeFileSync(outputPath, JSON.stringify(output, null, 2) + "\n");

console.log(`Generated graphql.json with ${types.length} types, ${enums.length} enums, ${inputs.length} inputs, ${queries.length} queries, ${mutations.length} mutations.`);
