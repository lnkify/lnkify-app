import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/config", () => ({
  PUBLIC_HOST: "lnkify.io",
}));

import { splitRow, parseCsv } from "../app/dashboard/BulkScreen";

/* ─── splitRow ──────────────────────────────────────────────────────── */

describe("splitRow", () => {
  it("splits simple comma-separated values", () => {
    expect(splitRow("a,b,c")).toEqual(["a", "b", "c"]);
  });

  it("handles quoted fields containing commas", () => {
    expect(splitRow('"hello, world",bar')).toEqual(["hello, world", "bar"]);
  });

  it("handles escaped quotes inside quoted fields", () => {
    expect(splitRow('"He said ""hello"" to me",url')).toEqual([
      'He said "hello" to me',
      "url",
    ]);
  });

  it("handles mixed quoted and unquoted fields", () => {
    expect(splitRow('unquoted,"quoted value",42')).toEqual([
      "unquoted",
      "quoted value",
      "42",
    ]);
  });

  it("handles empty quoted field", () => {
    expect(splitRow('"",a')).toEqual(["", "a"]);
  });

  it("handles single field without commas", () => {
    expect(splitRow("just-one")).toEqual(["just-one"]);
  });

  it("handles trailing empty field", () => {
    expect(splitRow("a,")).toEqual(["a", ""]);
  });
});

/* ─── parseCsv ──────────────────────────────────────────────────────── */

describe("parseCsv", () => {
  it("parses a CSV with url, slug, title headers", () => {
    const csv = [
      "url,slug,title",
      "https://example.com,my-link,Example Site",
      "https://test.com,best,Test Site",
    ].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      url: "https://example.com",
      slug: "my-link",
      title: "Example Site",
    });
    expect(result[1]).toEqual({
      url: "https://test.com",
      slug: "best",
      title: "Test Site",
    });
  });

  it("treats bare URLs as data rows without a header", () => {
    const csv = [
      "https://example.com",
      "https://test.com/some/path",
    ].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      url: "https://example.com",
      slug: undefined,
      title: undefined,
    });
    expect(result[1]).toEqual({
      url: "https://test.com/some/path",
      slug: undefined,
      title: undefined,
    });
  });

  it("filters out rows with empty url", () => {
    const csv = [
      "url,slug,title",
      "https://valid.com,x,Title",
      ",bogus,NoUrl",
    ].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(1);
    expect(result[0].url).toBe("https://valid.com");
  });

  it("handles CSV with optional slug and title columns only", () => {
    const csv = ["url", "https://a.com", "https://b.com"].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(2);
    expect(result[0].slug).toBeUndefined();
    expect(result[0].title).toBeUndefined();
  });

  it("returns empty array for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });

  it("returns empty array for whitespace-only input", () => {
    expect(parseCsv("   \n  \n ")).toEqual([]);
  });

  it("handles CSV with quoted field containing escaped quotes", () => {
    const csv = [
      "url,slug,title",
      '"https://example.com",slug,"He said ""hi"""',
    ].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      url: "https://example.com",
      slug: "slug",
      title: 'He said "hi"',
    });
  });

  it("handles multiline quoted fields (RFC 4180 §2.6)", () => {
    const csv = [
      "url,title",
      '"https://example.com","Line 1',
      "Line 2\"",
    ].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      url: "https://example.com",
      title: "Line 1\nLine 2",
      slug: undefined,
    });
  });

  it("recognizes 'target' as a header alias for url", () => {
    const csv = ["target,slug", "https://x.com,my-slug"].join("\n");

    const result = parseCsv(csv);
    expect(result).toHaveLength(1);
    expect(result[0].url).toBe("https://x.com");
    expect(result[0].slug).toBe("my-slug");
  });
});
