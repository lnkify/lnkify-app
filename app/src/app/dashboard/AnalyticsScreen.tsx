import { useQuery } from "@apollo/client";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import { StatCard } from "./shared";
import { GET_LNKIFY_ANALYTICS } from "../../graphql/operations";
import { PUBLIC_HOST } from "../../lib/config";

interface TopItem {
  id: string;
  lnkify: string;
  hostname: string | null;
  hitCount: number;
}

interface Analytics {
  totalLinks: number;
  trackedLinks: number;
  totalClicks: number;
  topLinks: TopItem[];
}

function compact(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

/* Account-wide analytics. The totals and top links are aggregated server-side
   (lnkifyAnalytics) so the dashboard never pulls the full link list into the
   browser — a Pro account can have thousands of links. */
export function AnalyticsScreen() {
  const { data, loading, error } = useQuery<{ lnkifyAnalytics: Analytics }>(GET_LNKIFY_ANALYTICS);
  const stats = data?.lnkifyAnalytics;

  const totalClicks = stats?.totalClicks ?? 0;
  const totalLinks = stats?.totalLinks ?? 0;
  const tracked = stats?.trackedLinks ?? 0;
  const avg = totalLinks ? Math.round(totalClicks / totalLinks) : 0;

  const top = (stats?.topLinks ?? [])
    .map((l) => ({ short: `${l.hostname ?? PUBLIC_HOST}/${l.lnkify}`, clicks: l.hitCount }));

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <h1 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f0f2f8" }}>Analytics</h1>
      </div>

      {loading && <p className="text-sm" style={{ color: "#7880a0" }}>Loading…</p>}
      {error && <p className="text-sm" style={{ color: "#f87171" }}>{error.message}</p>}

      {!loading && !error && (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard label="Total clicks" value={compact(totalClicks)} />
            <StatCard label="Total links"  value={compact(totalLinks)} />
            <StatCard label="Tracked links" value={compact(tracked)} sub={`${totalLinks - tracked} not tracking`} />
            <StatCard label="Avg clicks / link" value={compact(avg)} />
          </div>

          {/* Top links by clicks (real) */}
          <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
            <p className="text-xs mb-4" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Top links by clicks</p>
            {top.length === 0 ? (
              <p className="text-sm" style={{ color: "#4a5270" }}>No links yet.</p>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={Math.max(120, top.length * 38)}>
                  <BarChart data={top} layout="vertical" margin={{ left: 8, right: 16, top: 0, bottom: 0 }}>
                    <XAxis type="number" tick={{ fill: "#4a5270", fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="short" tick={{ fill: "#7880a0", fontSize: 11 }} axisLine={false} tickLine={false} width={160} />
                    <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} contentStyle={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, fontSize: 12 }} formatter={(v) => [`${v}`, "Clicks"]} />
                    <Bar dataKey="clicks" radius={[0, 4, 4, 0]}>
                      {top.map((_, i) => <Cell key={i} fill={i === 0 ? "#6366f1" : "#4f51c9"} opacity={1 - i * 0.08} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </>
            )}
          </div>

          <p className="text-xs" style={{ color: "#4a5270" }}>
            Per-link breakdowns (geo, device, referrer, time-of-day) are available on each link's detail page.
          </p>
        </>
      )}
    </div>
  );
}
