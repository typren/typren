import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkAllowlist, toAsciiLower } from "./allowlist";

const user = (overrides: { email?: string; roles?: string[] } = {}) => ({
  id: "u1",
  email: overrides.email ?? "user@example.com",
  roles: overrides.roles,
});

describe("checkAllowlist", () => {
  it("is default-open with no allowlists", () => {
    expect(checkAllowlist(user(), { action: "read" }, {})).toBe(true);
  });

  it("denies an email not on allowedEmails (case-insensitive match otherwise)", () => {
    expect(checkAllowlist(user(), { action: "read" }, { allowedEmails: ["USER@example.com"] })).toBe(true);
    expect(checkAllowlist(user(), { action: "read" }, { allowedEmails: ["nope@example.com"] })).toBe(false);
  });

  it("denies a role not on allowedRoles", () => {
    expect(checkAllowlist(user({ roles: ["editor"] }), { action: "read" }, { allowedRoles: ["editor"] })).toBe(
      true
    );
    expect(checkAllowlist(user({ roles: ["viewer"] }), { action: "read" }, { allowedRoles: ["editor"] })).toBe(
      false
    );
  });

  it("denies an email containing non-ASCII characters instead of locale-lowercasing it", () => {
    // Turkish dotless/dotted i is the classic locale-sensitive lowercasing
    // trap; the allowlist must never depend on the host's locale.
    expect(
      checkAllowlist(user({ email: "USER@EXAMPLE.COM" }), { action: "read" }, { allowedEmails: ["user@example.com"] })
    ).toBe(true);
    expect(
      checkAllowlist(
        user({ email: "üser@example.com" }),
        { action: "read" },
        { allowedEmails: ["üser@example.com"] }
      )
    ).toBe(false);
  });

  it("denies admin unless adminRoles is configured and intersects", () => {
    expect(checkAllowlist(user({ roles: ["admin"] }), { action: "admin" }, {})).toBe(false);
    expect(
      checkAllowlist(user({ roles: ["admin"] }), { action: "admin" }, { adminRoles: ["editor"] })
    ).toBe(false);
    expect(
      checkAllowlist(user({ roles: ["admin"] }), { action: "admin" }, { adminRoles: ["admin"] })
    ).toBe(true);
  });
});

describe("properties", () => {
  const ascii = fc.string({ unit: fc.integer({ min: 0x20, max: 0x7e }).map((c) => String.fromCharCode(c)), minLength: 1 });
  const randomCase = (s: string) =>
    fc
      .array(fc.boolean(), { minLength: s.length, maxLength: s.length })
      .map((flags) => [...s].map((c, i) => (flags[i] ? c.toUpperCase() : c.toLowerCase())).join(""));
  const allow = (email: string, allowedEmails: string[]) =>
    checkAllowlist({ id: "u1", email }, { action: "read" }, { allowedEmails });

  it("toAsciiLower lowercases only A-Z and returns null for any non-ASCII input", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (s) => {
        const hasNonAscii = [...s].some((c) => c.charCodeAt(0) > 0x7f);
        expect(toAsciiLower(s)).toBe(hasNonAscii ? null : s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32)));
      })
    );
  });

  it("matches any ASCII case variant of a listed email", () => {
    fc.assert(
      fc.property(
        ascii.chain((listed) => fc.tuple(fc.constant(listed), randomCase(listed))),
        ([listed, variant]) => {
          expect(allow(variant, [listed])).toBe(true);
        }
      )
    );
  });

  it("never matches an ASCII email that differs from every listed one beyond case", () => {
    fc.assert(
      fc.property(ascii, fc.array(ascii, { maxLength: 4 }), (email, listed) => {
        fc.pre(listed.every((l) => l.toLowerCase() !== email.toLowerCase()));
        expect(allow(email, listed)).toBe(false);
      })
    );
  });

  // Each pair is a non-ASCII spelling that Unicode case-folding or normalization would map to the ASCII on the right.
  const lookalikes: [string, string][] = [
    ["\u0131", "i"],
    ["\u0131", "I"],
    ["\u0130", "i"],
    ["\u212A", "k"],
    ["\u212A", "K"],
    ["\u017F", "s"],
    ["\uFF41", "a"],
    ["\uFF21", "A"],
    ["\u00DF", "ss"],
    ["\u00DF", "SS"],
    ["e\u0301", "e"],
    ["i\u0307", "i"],
  ];

  it("never matches an email with a case-folding lookalike, even when the lookalike itself is listed", () => {
    const part = fc.string({ unit: fc.integer({ min: 0x61, max: 0x7a }).map((c) => String.fromCharCode(c)) });
    fc.assert(
      fc.property(part, part, fc.constantFrom(...lookalikes), (prefix, suffix, [fake, real]) => {
        const email = prefix + fake + suffix;
        expect(allow(email, [prefix + real + suffix, email])).toBe(false);
      })
    );
  });
});
