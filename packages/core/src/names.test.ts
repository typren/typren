import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nameError, slugError } from "./names";
import { slugify } from "./store";

describe("slugError", () => {
  it("explains each rule a slug segment breaks, else null", () => {
    expect(slugError("", [])).toBe("Enter a slug.");
    expect(slugError("a".repeat(65), [])).toBe("Use 64 characters or fewer.");
    expect(slugError("About", [])).toBe("Use lowercase letters.");
    expect(slugError("-a", [])).toBe("Start with a letter or number.");
    expect(slugError("a_b", [])).toBe("Use letters, numbers and - only.");
    expect(slugError("about", ["about"])).toBe("That slug is already used here.");
    expect(slugError("a".repeat(64), ["about"])).toBeNull();
  });
});

describe("nameError", () => {
  it("explains each rule a media name breaks, keeping the extension out of it", () => {
    expect(nameError(".webp", [], ".webp")).toBe("Enter a name.");
    expect(nameError("a".repeat(65), [])).toBe("Use 64 characters or fewer.");
    expect(nameError("Photo", [])).toBe("Use lowercase letters.");
    expect(nameError("_a", [])).toBe("Start with a letter or number.");
    expect(nameError("a b", [])).toBe("Use letters, numbers, - and _ only.");
    expect(nameError("a", ["a.webp"], ".webp")).toBe("That name is already used here.");
    expect(nameError("a_b.webp", ["a.webp"], ".webp")).toBeNull();
  });
});

describe("slug properties", () => {
  it("slugError rejects path traversal, separators and uppercase", () => {
    const bad = fc.constantFrom("/", "\\", ".", "..", "%2e", "\0", " ", "A", ":");
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9]{0,6}$/), bad, fc.stringMatching(/^[a-z0-9]{0,6}$/), (a, b, c) => {
        expect(slugError(`${a}${b}${c}`, [])).not.toBeNull();
      }),
    );
  });

  it("slugError accepts lowercase alphanumeric-and-dash slugs and rejects taken ones", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,63}$/), (s) => {
        expect(slugError(s, [])).toBeNull();
        expect(slugError(s, [s])).not.toBeNull();
      }),
    );
  });

  // slugify does not cap length, so a long title can still fail slugError's 64-character limit.
  it("slugify output is empty or a slug slugError accepts up to the length cap", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (s) => {
        const slug = slugify(s);
        expect(slug).toMatch(/^([a-z0-9]+(-[a-z0-9]+)*)?$/);
        if (slug && slug.length <= 64) expect(slugError(slug, [])).toBeNull();
      }),
    );
  });

  it("slugify is idempotent", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (s) => {
      expect(slugify(slugify(s))).toBe(slugify(s));
    }));
  });
});
