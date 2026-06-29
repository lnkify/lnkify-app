import { useRef, useState } from "react";
import { useMutation, useLazyQuery } from "@apollo/client";
import { Upload, Download, Check, AlertCircle, FileText } from "lucide-react";
import { LockedOverlay, ScreenHeader } from "./shared";
import { PLAN_LIMITS } from "./types";
import type { DashboardCtx } from "./types";
import { CREATE_LNKIFIES, GET_LNKIFY_CONNECTION } from "../../graphql/operations";
import { PUBLIC_HOST } from "../../lib/config";

interface ParsedRow { url: string; slug?: string; title?: string }
interface RowResult { ok: boolean; error?: string | null }
interface ExportRow { lnkify: string; target: string; hitCount: number; createdAt: string; domain?: { hostname: string } | null }

// Page size for the export pull. Matches the server's MAX_PAGE_TAKE cap so each
// request is bounded — the export pages through the list instead of issuing one
// unbounded query.
const EXPORT_PAGE = 100;

// RFC-4180 CSV split: handles quoted fields containing commas, escaped
// quotes (""), and leading/trailing whitespace outside quotes.
export function splitRow(row: string): string[] {
  const cells: string[] = [];
  let i = 0;
  while (i < row.length) {
    if (i > 0 && row[i] !== ",") { i++; continue; }
    if (i > 0) i++;
    if (i >= row.length) { cells.push(""); break; }
    if (row[i] === ",") {
      cells.push("");
      i++;
    } else if (row[i] === '"') {
      let j = i + 1;
      let val = "";
      while (j < row.length) {
        if (row[j] === '"') {
          if (j + 1 < row.length && row[j + 1] === '"') {
            val += '"';
            j += 2;
          } else {
            j++;
            break;
          }
        } else {
          val += row[j];
          j++;
        }
      }
      cells.push(val);
      i = j;
    } else {
      const end = row.indexOf(",", i);
      cells.push(end === -1 ? row.slice(i) : row.slice(i, end));
      i = end === -1 ? row.length : end;
    }
  }
  return cells;
}

// Merge raw lines so that a quoted field spanning multiple lines (RFC 4180
// §2.6) is treated as a single logical row before splitting.
function mergeLines(raw: string): string[] {
  const lines = raw.split(/\r?\n/);
  const out: string[] = [];
  let buf = "";
  for (const line of lines) {
    if (!buf) { buf = line; }
    else { buf += "\n" + line; }
    let quotes = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] === '"') {
        if (i + 1 < buf.length && buf[i + 1] === '"') { i++; }
        else { quotes++; }
      }
    }
    if (quotes % 2 === 0) { out.push(buf); buf = ""; }
  }
  if (buf) out.push(buf);
  return out;
}

export function parseCsv(text: string): ParsedRow[] {
  const lines = mergeLines(text).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const header = splitRow(lines[0]).map((h) => h.trim().toLowerCase());
  const hasHeader = ["url", "slug", "title", "target"].some((h) => header.includes(h));
  const idx = (name: string, fallback = -1) => (header.indexOf(name) >= 0 ? header.indexOf(name) : fallback);
  const urlIdx = hasHeader ? (header.includes("url") ? idx("url") : idx("target", 0)) : 0;
  const slugIdx = hasHeader ? idx("slug") : -1;
  const titleIdx = hasHeader ? idx("title") : -1;
  const dataLines = hasHeader ? lines.slice(1) : lines;
  return dataLines.map((line) => {
    const cells = splitRow(line).map((c) => c.trim());
    return {
      url: cells[urlIdx] ?? "",
      slug: slugIdx >= 0 ? cells[slugIdx] || undefined : undefined,
      title: titleIdx >= 0 ? cells[titleIdx] || undefined : undefined,
    };
  }).filter((r) => r.url);
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BulkScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const limits = PLAN_LIMITS[plan];
  const isLocked = limits.bulk === null;
  const batchCap = limits.bulk ?? 0;

  const [tab, setTab] = useState<"import" | "export">("import");
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [results, setResults] = useState<RowResult[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [createLnkifies, { loading: importing }] = useMutation(CREATE_LNKIFIES);
  const [fetchPage] = useLazyQuery<{ lnkifyConnection: { totalCount: number; items: ExportRow[] } }>(
    GET_LNKIFY_CONNECTION,
    { fetchPolicy: "network-only" },
  );
  const [exporting, setExporting] = useState(false);

  const validRows = rows.filter((r) => r.url.startsWith("http"));
  const overCap = validRows.length > batchCap;

  const loadFile = async (file: File) => {
    const text = await file.text();
    setFileName(file.name);
    setRows(parseCsv(text));
    setResults(null);
  };

  const reset = () => { setFileName(null); setRows([]); setResults(null); };

  const handleImport = async () => {
    const inputs = validRows.slice(0, batchCap).map((r) => ({ target: r.url, lnkify: r.slug, title: r.title }));
    try {
      const res = await createLnkifies({ variables: { inputs } });
      const out = (res.data?.createLnkifies ?? []) as { index: number; ok: boolean; error?: string | null }[];
      const mapped: RowResult[] = inputs.map((_, i) => {
        const r = out.find((x) => x.index === i);
        return { ok: r?.ok ?? false, error: r?.error };
      });
      setResults(mapped);
      ctx.refetchUsage();
    } catch {
      // leaves the preview in place
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      // Fetch the first page to learn totalCount, then pull the remaining bounded
      // pages in parallel instead of serially — export latency no longer scales
      // with one round-trip per page. Promise.all preserves offset order.
      const first = await fetchPage({ variables: { skip: 0, take: EXPORT_PAGE, search: null } });
      const firstConn = first.data?.lnkifyConnection;
      const all: ExportRow[] = [...(firstConn?.items ?? [])];
      const total = firstConn?.totalCount ?? all.length;

      const offsets: number[] = [];
      for (let skip = EXPORT_PAGE; skip < total; skip += EXPORT_PAGE) offsets.push(skip);
      if (offsets.length > 0) {
        const pages = await Promise.all(
          offsets.map((skip) => fetchPage({ variables: { skip, take: EXPORT_PAGE, search: null } })),
        );
        for (const p of pages) all.push(...(p.data?.lnkifyConnection?.items ?? []));
      }

      const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [
        "short_url,destination,clicks,created",
        ...all.map((l) =>
          [esc(`https://${l.domain?.hostname ?? PUBLIC_HOST}/${l.lnkify}`), esc(l.target), l.hitCount, esc(l.createdAt)].join(","),
        ),
      ].join("\n");
      downloadCsv("lnkify-links.csv", csv);
    } finally {
      setExporting(false);
    }
  };

  const successCount = results?.filter((r) => r.ok).length ?? 0;
  const failCount = results?.filter((r) => !r.ok).length ?? 0;

  return (
    <div className="p-6 relative">
      {isLocked && (
        <div className="absolute inset-4 z-20">
          <LockedOverlay
            requiredPlan="starter"
            reason="Bulk CSV import and export are available on Starter (100 links/batch) and Pro (500 links/batch) plans."
            onUpgrade={() => setScreen("plans")}
          />
        </div>
      )}

      <ScreenHeader
        title="Bulk operations"
        desc={isLocked ? "Import and export links in bulk via CSV." : `Up to ${batchCap.toLocaleString()} links per batch on your ${plan} plan`}
      />

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl mb-6 w-fit" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        {([["import","CSV Import"],["export","CSV Export"]] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="px-5 py-2 rounded-lg text-sm transition-all"
            style={{ background: tab === id ? "rgba(99,102,241,0.15)" : "transparent", color: tab === id ? "#a5b4fc" : "#7880a0", fontWeight: tab === id ? 600 : 500, border: tab === id ? "1px solid rgba(99,102,241,0.25)" : "1px solid transparent" }}
          >
            {label}
          </button>
        ))}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ""; }}
      />

      {tab === "import" && !fileName && (
        <div
          className="rounded-2xl p-12 flex flex-col items-center text-center transition-all"
          style={{ background: dragOver ? "rgba(99,102,241,0.06)" : "rgba(255,255,255,0.02)", border: `2px dashed ${dragOver ? "rgba(99,102,241,0.5)" : "rgba(255,255,255,0.1)"}` }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}
        >
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)" }}>
            <Upload size={20} style={{ color: "#6366f1" }} />
          </div>
          <h3 className="mb-2" style={{ color: "#e8eaf4", fontWeight: 700 }}>Drop your CSV here</h3>
          <p className="text-sm mb-4" style={{ color: "#7880a0" }}>or click to browse. Up to {batchCap.toLocaleString()} rows per import.</p>
          <button
            onClick={() => fileRef.current?.click()}
            className="px-5 py-2.5 rounded-xl text-sm"
            style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)", color: "#a5b4fc", fontWeight: 600 }}
          >
            Browse file
          </button>
          <p className="text-xs mt-4" style={{ color: "#4a5270" }}>Required column: <span style={{ fontFamily: "JetBrains Mono, monospace" }}>url</span>. Optional: <span style={{ fontFamily: "JetBrains Mono, monospace" }}>slug, title</span></p>
        </div>
      )}

      {tab === "import" && fileName && (
        <div className="space-y-5">
          {/* File info */}
          <div className="flex items-center gap-3 p-4 rounded-2xl" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
            <FileText size={18} style={{ color: "#6366f1" }} />
            <div className="flex-1">
              <p className="text-sm" style={{ color: "#e8eaf4", fontWeight: 600 }}>{fileName}</p>
              <p className="text-xs" style={{ color: "#4a5270" }}>{rows.length} row{rows.length === 1 ? "" : "s"} detected · {validRows.length} valid</p>
            </div>
            <button onClick={reset} className="text-xs px-3 py-1.5 rounded-lg" style={{ color: "#7880a0", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}>Change</button>
          </div>

          {overCap && !results && (
            <div className="p-3 rounded-xl flex items-center gap-2" style={{ background: "rgba(251,191,36,0.06)", border: "1px solid rgba(251,191,36,0.15)" }}>
              <AlertCircle size={13} style={{ color: "#fbbf24" }} />
              <p className="text-xs" style={{ color: "#d97706" }}>Your file has {validRows.length} valid links but your plan allows {batchCap.toLocaleString()} per batch — only the first {batchCap.toLocaleString()} will be imported.</p>
            </div>
          )}

          {/* Preview table */}
          <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
            <div className="px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Preview ({rows.length} rows)</p>
            </div>
            {rows.slice(0, 50).map((row, i) => {
              const valid = row.url.startsWith("http");
              const result = results && valid ? results[validRows.indexOf(row)] : undefined;
              return (
                <div key={i} className="grid grid-cols-12 gap-2 items-center px-5 py-3" style={{ borderBottom: i < Math.min(rows.length, 50) - 1 ? "1px solid rgba(255,255,255,0.04)" : undefined }}>
                  <span className="col-span-1 text-xs" style={{ color: "#4a5270" }}>{i + 1}</span>
                  <span className="col-span-6 text-xs truncate" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>{row.url}</span>
                  <span className="col-span-2 text-xs" style={{ color: "#7880a0", fontFamily: "JetBrains Mono, monospace" }}>{row.slug || "—"}</span>
                  <div className="col-span-3 flex justify-end">
                    {!valid ? (
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded" style={{ background: "rgba(239,68,68,0.1)", color: "#f87171", fontWeight: 600 }}><AlertCircle size={10} /> Invalid URL</span>
                    ) : result ? (
                      result.ok
                        ? <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded" style={{ background: "rgba(52,211,153,0.1)", color: "#34d399", fontWeight: 600 }}><Check size={10} /> Created</span>
                        : <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded" style={{ background: "rgba(239,68,68,0.1)", color: "#f87171", fontWeight: 600 }} title={result.error ?? undefined}><AlertCircle size={10} /> Failed</span>
                    ) : (
                      <span className="text-xs" style={{ color: "#4a5270" }}>ready</span>
                    )}
                  </div>
                </div>
              );
            })}
            {rows.length > 50 && <p className="text-xs px-5 py-2" style={{ color: "#4a5270" }}>+{rows.length - 50} more rows</p>}
          </div>

          {results ? (
            <div className="p-4 rounded-2xl" style={{ background: "rgba(52,211,153,0.06)", border: "1px solid rgba(52,211,153,0.15)" }}>
              <div className="flex items-center gap-2">
                <Check size={14} style={{ color: "#34d399" }} />
                <p className="text-sm" style={{ color: "#34d399", fontWeight: 600 }}>Import complete: {successCount} created{failCount > 0 ? `, ${failCount} failed` : ""}</p>
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              <button onClick={reset} className="px-4 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>Cancel</button>
              <button onClick={handleImport} disabled={validRows.length === 0 || importing} className="flex-1 py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: validRows.length === 0 || importing ? 0.5 : 1 }}>
                {importing ? "Importing…" : `Import ${Math.min(validRows.length, batchCap)} valid link${Math.min(validRows.length, batchCap) === 1 ? "" : "s"}`}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "export" && (
        <div className="rounded-2xl p-8 text-center" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)" }}>
            <Download size={20} style={{ color: "#6366f1" }} />
          </div>
          <h3 className="mb-2" style={{ color: "#e8eaf4", fontWeight: 700 }}>Export all links</h3>
          <p className="text-sm mb-6" style={{ color: "#7880a0" }}>Download all of your links as a CSV file — short URL, destination, clicks, and created date.</p>
          <div className="flex gap-3 justify-center">
            <button onClick={handleExport} disabled={exporting} className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm" style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)", color: "#a5b4fc", fontWeight: 600, opacity: exporting ? 0.6 : 1 }}>
              <Download size={14} /> {exporting ? "Exporting…" : "Export CSV"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
