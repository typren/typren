import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mergeLocalized } from "./localize";
import type { PageContent } from "./types";

describe("properties", () => {
  const meta = fc.dictionary(fc.constantFrom("title", "description", "og", "x", "y"), fc.string({ maxLength: 4 }));
  const slice = fc.record({ slice: fc.constantFrom("hero", "cta"), n: fc.nat(9) });
  const page: fc.Arbitrary<PageContent> = fc.record({ meta, slices: fc.array(slice, { maxLength: 3 }), body: fc.string({ maxLength: 5 }) });

  it("never drops a base meta key, and a localized value wins over the base's", () => {
    fc.assert(
      fc.property(page, page, (base, loc) => {
        const out = mergeLocalized(base, loc);
        for (const k of Object.keys(base.meta)) expect(k in out.meta).toBe(true);
        for (const [k, v] of Object.entries(loc.meta)) expect(out.meta[k]).toBe(v);
        for (const [k, v] of Object.entries(base.meta)) if (!(k in loc.meta)) expect(out.meta[k]).toBe(v);
      }),
    );
  });

  it("takes localized slices and body when present and falls back to the base otherwise", () => {
    fc.assert(
      fc.property(page, page, (base, loc) => {
        const out = mergeLocalized(base, loc);
        expect(out.slices).toEqual(loc.slices.length ? loc.slices : base.slices);
        expect(out.body).toBe(loc.body === "" ? base.body : loc.body);
      }),
    );
  });

  it("serves the base untouched without a localized page", () => {
    fc.assert(
      fc.property(page, (base) => {
        expect(mergeLocalized(base, null)).toBe(base);
      }),
    );
  });
});
