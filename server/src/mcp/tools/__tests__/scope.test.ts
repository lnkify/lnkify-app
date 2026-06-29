import { describe, it } from "node:test";
import assert from "node:assert";
import { toolScope, scopeSatisfied } from "../defineTool";

void describe("toolScope", () => {
  void it("maps read tools whose names lack the resource keyword (the bug fixed in review #1)", () => {
    // These were previously derived to "misc:read" by name-string-matching.
    assert.equal(toolScope("get_qr_code"), "links:read");
    assert.equal(toolScope("get_hit_stats"), "links:read");
  });

  void it("maps whoami to account:read so it works under restricted scopes (P1.14)", () => {
    // Previously absent from TOOL_SCOPES, so it required admin "*" and was
    // unavailable in read-only deployments.
    assert.equal(toolScope("whoami"), "account:read");
  });

  void it("maps the obvious cases by resource and action", () => {
    assert.equal(toolScope("list_lnkifies"), "links:read");
    assert.equal(toolScope("create_lnkify"), "links:write");
    assert.equal(toolScope("delete_lnkifies"), "links:write");
    assert.equal(toolScope("list_domains"), "domains:read");
    assert.equal(toolScope("add_domain"), "domains:write");
    assert.equal(toolScope("list_webhooks"), "webhooks:read");
    assert.equal(toolScope("create_bio_page"), "bio:write");
    assert.equal(toolScope("get_subscription"), "account:read");
    assert.equal(toolScope("get_usage"), "account:read");
  });

  void it("fails closed for unknown tools (requires admin '*')", () => {
    assert.equal(toolScope("some_new_tool"), "*");
  });
});

void describe("scopeSatisfied", () => {
  void it("'*' grant allows anything, including admin-only tools", () => {
    assert.equal(scopeSatisfied(["*"], "links:write"), true);
    assert.equal(scopeSatisfied(["*"], "*"), true);
  });

  void it("a read-only deployment allows reads and denies writes", () => {
    const granted = ["links:read", "domains:read", "webhooks:read", "bio:read", "account:read"];
    // The fixed tools are now reachable under links:read.
    assert.equal(scopeSatisfied(granted, "links:read"), true);   // get_qr_code / get_hit_stats
    assert.equal(scopeSatisfied(granted, "links:write"), false); // create/update/delete denied
    assert.equal(scopeSatisfied(granted, "domains:write"), false);
  });

  void it("a resource wildcard grants every action on that resource", () => {
    assert.equal(scopeSatisfied(["links:*"], "links:read"), true);
    assert.equal(scopeSatisfied(["links:*"], "links:write"), true);
    assert.equal(scopeSatisfied(["links:*"], "domains:read"), false);
  });

  void it("an unmapped tool ('*' required) is denied to non-admin scopes", () => {
    assert.equal(scopeSatisfied(["links:read", "links:write"], "*"), false);
  });

  void it("no scopes denies everything", () => {
    assert.equal(scopeSatisfied([], "links:read"), false);
  });
});
