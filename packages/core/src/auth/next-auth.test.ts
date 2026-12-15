import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nextAuthAdapter } from "./next-auth";

const ACTIONS = ["read", "saveDraft", "discardDraft", "publish", "createPage", "renamePage", "deletePage", "uploadMedia", "deleteMedia", "admin"] as const;

const session = (overrides: { email?: string; roles?: string[] } = {}) => ({
  user: { id: "u1", email: overrides.email ?? "user@example.com", name: "User", roles: overrides.roles },
});

describe("nextAuthAdapter", () => {
  // Regression: without this throw, a bare `nextAuthAdapter({ auth })` authorized
  // ANY signed-in user (the old "DEFAULT-OPEN CAVEAT"), which is almost never the
  // intended policy for an editor.
  it("throws at construction without an allowlist", () => {
    expect(() => nextAuthAdapter({ auth: async () => null })).toThrow(/requires an allowlist/);
  });

  const verified = () => true;

  it("does not throw when allowedEmails is set with isEmailVerified", () => {
    expect(() =>
      nextAuthAdapter({ auth: async () => null, allowedEmails: ["user@example.com"], isEmailVerified: verified })
    ).not.toThrow();
  });

  it("throws when allowedEmails is set without isEmailVerified", () => {
    expect(() => nextAuthAdapter({ auth: async () => null, allowedEmails: ["user@example.com"] })).toThrow(
      /isEmailVerified/
    );
  });

  // Regression: the session email was compared as-is, so signing in as an
  // allowlisted address through a provider that doesn't verify email passed.
  it("denies an allowlisted email the host doesn't report as verified", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => session(),
      allowedEmails: ["user@example.com"],
      isEmailVerified: () => false,
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    expect((await adapter.getUser!({ action: "read" }))?.email).toBeUndefined();
  });

  it("fails closed when isEmailVerified throws", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => session(),
      allowedEmails: ["user@example.com"],
      isEmailVerified: () => {
        throw new Error("boom");
      },
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("does not throw when allowedRoles is set", () => {
    expect(() => nextAuthAdapter({ auth: async () => null, allowedRoles: ["editor"] })).not.toThrow();
  });

  it("allows a session whose email is allowlisted", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => session(),
      allowedEmails: ["user@example.com"],
      isEmailVerified: verified,
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("denies when the email isn't allowlisted", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => session(),
      allowedEmails: ["someone-else@example.com"],
      isEmailVerified: verified,
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("gates admin on adminRoles, denying unmapped admin even with matching allowedRoles", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => session({ roles: ["admin"] }),
      allowedRoles: ["admin"],
    });
    expect(await adapter.authorize({ action: "admin" })).toBe(false);

    const withAdmin = nextAuthAdapter({
      auth: async () => session({ roles: ["admin"] }),
      allowedRoles: ["admin"],
      adminRoles: ["admin"],
    });
    expect(await withAdmin.authorize({ action: "admin" })).toBe(true);
  });

  it("fails closed when auth() throws", async () => {
    const adapter = nextAuthAdapter({
      auth: async () => {
        throw new Error("boom");
      },
      allowedEmails: ["user@example.com"],
      isEmailVerified: () => true,
    });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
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

  it("nextAuthAdapter authorize() is false for every action when identity resolution throws any value", async () => {
    await fc.assert(
      fc.asyncProperty(thrown, shapes, actions, async (value, shape, action) => {
        const adapter = nextAuthAdapter({
          auth: failing(value, shape),
          allowedRoles: ["editor"],
          adminRoles: ["admin"],
        });
        expect(await adapter.authorize({ action })).toBe(false);
      })
    );
  });
});
