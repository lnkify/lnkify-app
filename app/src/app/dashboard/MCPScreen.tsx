import { Copy, Check, Cpu, Sparkles } from "lucide-react";
import { useState } from "react";
import { LockedOverlay, ScreenHeader } from "./shared";
import type { DashboardCtx } from "./types";
import { MCP_URL, PUBLIC_HOST } from "../../lib/config";

// TODO: This tool catalog is hardcoded on the frontend and should eventually be
// fetched from the server (e.g. a `mcpTools` GraphQL query) so the UI
// automatically reflects server-side additions/removals without a deploy.
const MCP_TOOLS = [
  { name: "create_lnkify",   desc: "Create a short link — destination, optional slug, custom domain, tracking." },
  { name: "get_lnkify",      desc: "Get a single link's details by id." },
  { name: "list_lnkifies",   desc: "List all your short links." },
  { name: "update_lnkifies", desc: "Update one or more links: destination, title, routing rules." },
  { name: "delete_lnkifies", desc: "Delete one or more links by id." },
  { name: "get_hit_stats",   desc: "Click analytics for a link: country, device, channel." },
  { name: "get_qr_code",     desc: "Generate a QR code (SVG/PNG/data URI) for a link." },
  { name: "get_usage",       desc: "Current billing-period link usage and quota." },
  { name: "get_subscription",desc: "Your current plan and subscription status." },
  { name: "add_domain",      desc: "Add a custom domain to your account." },
  { name: "list_domains",    desc: "List your custom domains and verification state." },
  { name: "verify_domain",   desc: "Verify a domain's DNS TXT record." },
  { name: "delete_domain",   desc: "Remove a custom domain." },
  { name: "create_bio_page", desc: "Create a link-in-bio page." },
  { name: "add_bio_link",    desc: "Add a link to a bio page." },
  { name: "list_bio_pages",  desc: "List your link-in-bio pages." },
  { name: "create_webhook",  desc: "Register a webhook for link events." },
  { name: "list_webhooks",   desc: "List your webhooks." },
  { name: "delete_webhook",  desc: "Delete a webhook." },
];

// lnkify ships a REMOTE Streamable-HTTP MCP server — connect by URL with a
// Bearer API key. No package to install.
const CONFIG_SNIPPET = `{
  "mcpServers": {
    "lnkify": {
      "url": "${MCP_URL}",
      "headers": {
        "Authorization": "Bearer lf_live_••••••••"
      }
    }
  }
}`;

const USAGE_SNIPPET = `// Ask your AI agent:
"Create a short link for https://docs.example.com on my custom domain"
"What are the top countries for my ${PUBLIC_HOST}/launch24 link this week?"
"List my links and delete the ones created before last month"`;

export function MCPScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const isLocked = plan === "free";
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const serverUrl = MCP_URL;

  return (
    <div className="p-6 relative">
      {isLocked && (
        <div className="absolute inset-4 z-20">
          <LockedOverlay
            requiredPlan="starter"
            reason="The lnkify MCP server lets you manage, create, and analyze links directly from Claude, Cursor, or any MCP-compatible AI agent. Upgrade to enable AI-native link management."
            onUpgrade={() => setScreen("plans")}
          />
        </div>
      )}

      <ScreenHeader
        title="MCP Server"
        desc="Connect your AI agents to lnkify. First-class MCP support — the only link platform with it."
      />

      {/* What is MCP */}
      <div className="mb-5 p-5 rounded-2xl flex gap-4" style={{ background: "linear-gradient(135deg, rgba(99,102,241,0.08), rgba(34,211,238,0.04))", border: "1px solid rgba(99,102,241,0.2)" }}>
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.25)" }}>
          <Sparkles size={18} style={{ color: "#6366f1" }} />
        </div>
        <div>
          <h3 className="mb-1.5" style={{ color: "#e8eaf4", fontWeight: 700, fontSize: "0.95rem" }}>What is MCP?</h3>
          <p className="text-sm leading-relaxed" style={{ color: "#7880a0" }}>
            MCP (Model Context Protocol) is an open standard that lets AI agents like Claude and Cursor call tools in real applications. lnkify's MCP server exposes your link management as a set of tools that any MCP-compatible agent can call — no custom integration needed.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        {/* Server URL */}
        <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          <p className="text-xs mb-3" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Server URL</p>
          <div className="flex items-center gap-2 p-3 rounded-xl mb-3" style={{ background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <code className="flex-1 text-sm text-clip" style={{ color: "#a5b4fc", fontFamily: "JetBrains Mono, monospace", fontSize: "0.78rem" }}>{serverUrl}</code>
            <button onClick={() => copy("url", serverUrl)} style={{ color: copiedKey === "url" ? "#34d399" : "#4a5270", flexShrink: 0 }}>
              {copiedKey === "url" ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          <p className="text-xs" style={{ color: "#4a5270" }}>Streamable HTTP transport. Auth via <code style={{ color: "#7880a0", fontFamily: "JetBrains Mono, monospace" }}>Authorization: Bearer lf_live_&lt;key&gt;</code></p>
        </div>

        {/* Quick setup */}
        <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Claude Desktop config</p>
            <button onClick={() => copy("config", CONFIG_SNIPPET)} style={{ color: copiedKey === "config" ? "#34d399" : "#4a5270" }}>
              {copiedKey === "config" ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          <pre className="p-4 text-xs overflow-auto" style={{ fontFamily: "JetBrains Mono, monospace", color: "#c4c9e2", lineHeight: 1.65, background: "transparent" }}>
            {CONFIG_SNIPPET.split('\n').map((line, i) => {
              // Amber-highlight the secret line; cyan for the structural keys.
              if (line.includes('Authorization')) {
                return <span key={i} style={{ color: "#fbbf24" }}>{line + '\n'}</span>;
              }
              if (/"(mcpServers|lnkify|url|headers)"/.test(line)) {
                return <span key={i}>{line.split(/("(?:mcpServers|lnkify|url|headers)")/).map((p, j) =>
                  /^"(mcpServers|lnkify|url|headers)"$/.test(p) ? <span key={j} style={{ color: "#22d3ee" }}>{p}</span> : p
                )}{'\n'}</span>;
              }
              return <span key={i}>{line + '\n'}</span>;
            })}
          </pre>
        </div>
      </div>

      {/* Usage snippet */}
      <div className="rounded-2xl overflow-hidden mb-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <Cpu size={13} style={{ color: "#6366f1" }} />
          <p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Example agent usage</p>
        </div>
        <pre className="p-4 text-xs" style={{ fontFamily: "JetBrains Mono, monospace", color: "#4a5270", lineHeight: 1.7, background: "transparent" }}>
          {USAGE_SNIPPET.split('\n').map((line, i) =>
            line.startsWith('//') ? <span key={i} style={{ color: "#4a5270" }}>{line + '\n'}</span>
            : <span key={i} style={{ color: "#a5b4fc" }}>{line + '\n'}</span>
          )}
        </pre>
      </div>

      {/* Tool catalog */}
      <div>
        <p className="text-xs mb-3" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Tool catalog ({MCP_TOOLS.length} tools)</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {MCP_TOOLS.map((tool) => (
            <div key={tool.name} className="flex items-start gap-3 p-3.5 rounded-xl" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
              <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.18)" }}>
                <span style={{ color: "#6366f1", fontSize: "0.6rem", fontWeight: 900 }}>fn</span>
              </div>
              <div>
                <p className="text-xs mb-0.5" style={{ color: "#e8eaf4", fontWeight: 700, fontFamily: "JetBrains Mono, monospace" }}>{tool.name}</p>
                <p className="text-xs" style={{ color: "#4a5270" }}>{tool.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
