import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { betterAuthAdapter } from "./better-auth";

const ACTIONS = ["read", "saveDraft", "discardDraft", "publish", "createPage", "renamePage", "deletePage", "uploadMedia", "deleteMedia", "admin"] as const;

const session = (overrides: { role?: string | null; emailVerified?: boolean } = {}) => ({
  user: {
    id: "u1",
    email: "user@example.com",
    emailVerified: overrides.emailVerified ?? true,
    name: "User",
    role: overrides.role,
  },
});

describe("betterAuthAdapter", () => {
  it("allows a session whose email is allowlisted", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session(),
      allowedEmails: ["user@example.com"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("denies when the email isn't allowlisted", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session(),
      allowedEmails: ["someone-else@example.com"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("denies an unverified email against allowedEmails, allows once verified, leaves role-based access unaffected", async () => {
    const byEmail = betterAuthAdapter({
      getSession: async () => session({ emailVerified: false }),
      allowedEmails: ["user@example.com"],
    });
    expect(await byEmail.authorize({ action: "saveDraft" })).toBe(false);
    expect((await byEmail.getUser!({ action: "read" }))?.email).toBeUndefined();

    const byEmailVerified = betterAuthAdapter({
      getSession: async () => session({ emailVerified: true }),
      allowedEmails: ["user@example.com"],
    });
    expect(await byEmailVerified.authorize({ action: "saveDraft" })).toBe(true);

    const byRole = betterAuthAdapter({
      getSession: async () => session({ emailVerified: false, role: "editor" }),
      allowedRoles: ["editor"],
    });
    expect(await byRole.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("normalizes a non-array rolesFrom result to no roles instead of throwing", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session(),
      rolesFrom: () => "editor" as unknown as string[],
      allowedRoles: ["editor"],
    });
    const user = await adapter.getUser!({ action: "read" });
    expect(user?.roles).toBeUndefined();
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("fails closed when a host rolesFrom throws", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session(),
      rolesFrom: () => {
        throw new Error("bad claim");
      },
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("denies unauthenticated (no session)", async () => {
    const adapter = betterAuthAdapter({ getSession: async () => null, allowedEmails: ["user@example.com"] });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
    expect(await adapter.getUser!({ action: "read" })).toBeNull();
  });

  it("throws at construction without an allowlist", () => {
    expect(() => betterAuthAdapter({ getSession: async () => null })).toThrow(/requires an allowlist/);
  });

  it("splits a comma-separated role string into roles", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session({ role: "editor, admin" }),
      allowedRoles: ["admin"],
    });
    const user = await adapter.getUser!({ action: "read" });
    expect(user?.roles).toEqual(["editor", "admin"]);
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("gates admin on adminRoles, denying unmapped admin even with matching allowedRoles", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => session({ role: "admin" }),
      allowedRoles: ["admin"],
    });
    expect(await adapter.authorize({ action: "admin" })).toBe(false);

    const withAdmin = betterAuthAdapter({
      getSession: async () => session({ role: "admin" }),
      allowedRoles: ["admin"],
      adminRoles: ["admin"],
    });
    expect(await withAdmin.authorize({ action: "admin" })).toBe(true);
  });

  it("fails closed when getSession throws", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => {
        throw new Error("boom");
      },
      allowedEmails: ["user@example.com"],
    });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
    expect(await adapter.getUser!({ action: "read" })).toBeNull();
  });

  it("supports a custom rolesFrom extractor", async () => {
    const adapter = betterAuthAdapter({
      getSession: async () => ({ user: { id: "u1", email: "user@example.com" } }) as never,
      rolesFrom: () => ["custom-role"],
      allowedRoles: ["custom-role"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });
});

describe("properties", () => {
  const thrown = fc.oneof(
    fc.anything(),
    fc.constant(undefined),
    fc.string().map((m) => new Error(m))
  );
  const actions = fc.constantFrom(...ACTIONS);
  // Every shape of a failing lookup: a rejected promise, an async function
  // that throws, and a plain function that throws before returning a promise.
  const shapes = fc.constantFrom("reject", "async", "sync");
  const failing = (value: unknown, shape: string): (() => Promise<never>) =>
    shape === "reject"
      ? () => Promise.reject(value)
      : shape === "async"
        ? async () => { throw value; }
        : () => { throw value; };

  it("betterAuthAdapter authorize() is false for every action when identity resolution throws any value", async () => {
    await fc.assert(
      fc.asyncProperty(thrown, shapes, actions, async (value, shape, action) => {
        const adapter = betterAuthAdapter({
          getSession: failing(value, shape),
          allowedRoles: ["editor"],
          adminRoles: ["admin"],
        });
        expect(await adapter.authorize({ action })).toBe(false);
      })
    );
  });
});
