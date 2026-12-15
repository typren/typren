import { describe, expect, it } from "vitest";
import { toKvEntries, KV_MAX_KEY_BYTES } from "./kv-entries";
import type { RedirectEntry } from "@typren/core";
import fc from "fast-check";

// The pair-building logic itself (trailing-slash canonicalization,
// appendSlash, percent-encoding) is @typren/core's toRedirectPairs and is
// tested there; this covers what's actually Cloudflare-specific: wrapping it
// with the KV key byte limit.
describe("toKvEntries", () => {
  it("maps from/to into key/value pairs, emitting the canonical trailing-slash target", () => {
    const entries: RedirectEntry[] = [{ from: "/old", to: "/new", slug: "new" }];
    expect(toKvEntries(entries)).toEqual([{ key: "/old", value: "/new/" }]);
  });

  it("emits targets verbatim with appendSlash: false", () => {
    const entries: RedirectEntry[] = [{ from: "/old", to: "/new", slug: "new" }];
    expect(toKvEntries(entries, { appendSlash: false })).toEqual([{ key: "/old", value: "/new" }]);
  });

  it("throws when a key exceeds the KV byte limit", () => {
    const from = `/${"a".repeat(KV_MAX_KEY_BYTES)}`;
    const entries: RedirectEntry[] = [{ from, to: "/new", slug: "new" }];
    expect(() => toKvEntries(entries)).toThrow(/512-byte key limit/);
  });
});

describe("properties", () => {
  const seg = fc.constantFrom("a", "bb", "docs", "x y", "é", "日本");
  const path = fc.array(seg, { minLength: 1, maxLength: 4 }).map((p) => `/${p.join("/")}`);
  const entries = fc.uniqueArray(fc.record({ from: path, to: path, slug: fc.constant("s") }), { selector: (e) => e.from, maxLength: 8 });

  it("represents every route in input order and is deterministic", () => {
    fc.assert(
      fc.property(entries, (es: RedirectEntry[]) => {
        const out = toKvEntries(es);
        expect(out).toEqual(toKvEntries(structuredClone(es)));
        expect(out.map((p) => decodeURI(p.key))).toEqual(es.map((e) => e.from));
      }),
    );
  });

  it("rejects a route exactly when its stored key passes the KV key limit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: KV_MAX_KEY_BYTES + 40 }), (n) => {
        const run = () => toKvEntries([{ from: `/${"a".repeat(n - 1)}`, to: "/new", slug: "s" }]);
        if (n > KV_MAX_KEY_BYTES) expect(run).toThrow(/key limit/);
        else expect(Buffer.byteLength(run()[0]!.key)).toBe(n);
      }),
    );
  });

  it("never returns a key over the limit once percent-encoding is counted", () => {
    fc.assert(
      fc.property(fc.array(seg, { minLength: 1, maxLength: 80 }), (segs) => {
        try {
          const [pair] = toKvEntries([{ from: `/${segs.join("/")}`, to: "/n", slug: "s" }]);
          expect(Buffer.byteLength(pair!.key)).toBeLessThanOrEqual(KV_MAX_KEY_BYTES);
        } catch (e) {
          expect(String(e)).toMatch(/key limit/);
        }
      }),
    );
  });
});
