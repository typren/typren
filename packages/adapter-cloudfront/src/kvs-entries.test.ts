import { describe, expect, it } from "vitest";
import { toKvsEntries, KVS_MAX_KEY_BYTES, KVS_MAX_VALUE_BYTES } from "./kvs-entries";
import type { RedirectEntry } from "@typren/core";
import fc from "fast-check";

// The pair-building logic itself (trailing-slash canonicalization,
// appendSlash, percent-encoding) is @typren/core's toRedirectPairs and is
// tested there (redirect-sources.test.ts); this covers what's actually
// CloudFront-specific: wrapping it with the KVS byte limits.
describe("toKvsEntries", () => {
  it("maps from/to into key/value pairs, emitting the canonical trailing-slash target", () => {
    const entries: RedirectEntry[] = [{ from: "/old", to: "/new", slug: "new" }];
    expect(toKvsEntries(entries)).toEqual([{ key: "/old", value: "/new/" }]);
  });

  it("throws when a key exceeds the KVS byte limit", () => {
    const from = `/${"a".repeat(KVS_MAX_KEY_BYTES)}`;
    const entries: RedirectEntry[] = [{ from, to: "/new", slug: "new" }];
    expect(() => toKvsEntries(entries)).toThrow(/512-byte key limit/);
  });

  it("throws when a value exceeds the KVS byte limit, counting the appended slash", () => {
    const to = `/${"a".repeat(KVS_MAX_VALUE_BYTES - 1)}`;
    const entries: RedirectEntry[] = [{ from: "/old", to, slug: "new" }];
    expect(() => toKvsEntries(entries)).toThrow(/1024-byte value limit/);
  });
});

describe("properties", () => {
  const seg = fc.constantFrom("a", "bb", "docs", "x y", "é", "日本");
  const path = fc.array(seg, { minLength: 1, maxLength: 4 }).map((p) => `/${p.join("/")}`);
  const entries = fc.uniqueArray(fc.record({ from: path, to: path, slug: fc.constant("s") }), { selector: (e) => e.from, maxLength: 8 });

  it("represents every route in input order and is deterministic", () => {
    fc.assert(
      fc.property(entries, (es: RedirectEntry[]) => {
        const out = toKvsEntries(es);
        expect(out).toEqual(toKvsEntries(structuredClone(es)));
        expect(out.map((p) => decodeURI(p.key))).toEqual(es.map((e) => e.from));
      }),
    );
  });

  it("rejects a key exactly when it passes the KVS key limit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: KVS_MAX_KEY_BYTES + 40 }), (n) => {
        const run = () => toKvsEntries([{ from: `/${"a".repeat(n - 1)}`, to: "/new", slug: "s" }]);
        if (n > KVS_MAX_KEY_BYTES) expect(run).toThrow(/key limit/);
        else expect(Buffer.byteLength(run()[0]!.key)).toBe(n);
      }),
    );
  });

  it("rejects a value exactly when it passes the KVS value limit, slash included", () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: KVS_MAX_VALUE_BYTES + 40 }), (n) => {
        // "/" + (n - 2) chars + the appended "/" is n bytes.
        const run = () => toKvsEntries([{ from: "/old", to: `/${"a".repeat(n - 2)}`, slug: "s" }]);
        if (n > KVS_MAX_VALUE_BYTES) expect(run).toThrow(/value limit/);
        else expect(Buffer.byteLength(run()[0]!.value)).toBe(n);
      }),
    );
  });
});
