import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { supabaseAuthAdapter, type SupabaseUser } from "./supabase";

const ACTIONS = ["read", "saveDraft", "discardDraft", "publish", "createPage", "renamePage", "deletePage", "uploadMedia", "deleteMedia", "admin"] as const;

const client = (user: SupabaseUser | null, error: unknown = null) => ({
  auth: { getUser: async () => ({ data: { user }, error }) },
});

describe("supabaseAuthAdapter", () => {
  it("allows a user with an allowlisted app_metadata role", async () => {
    const adapter = supabaseAuthAdapter({
      client: client({ id: "u1", email: "user@example.com", app_metadata: { roles: ["editor"] } }),
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("denies when the role isn't allowlisted", async () => {
    const adapter = supabaseAuthAdapter({
      client: client({ id: "u1", app_metadata: { roles: ["viewer"] } }),
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("treats a Supabase error as unauthenticated", async () => {
    const adapter = supabaseAuthAdapter({
      client: client(null, new Error("invalid token")),
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
    expect(await adapter.getUser!({ action: "read" })).toBeNull();
  });

  it("denies when there's no user", async () => {
    const adapter = supabaseAuthAdapter({ client: client(null), allowedRoles: ["editor"] });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
  });

  it("throws at construction without an allowlist", () => {
    expect(() => supabaseAuthAdapter({ client: client(null) })).toThrow(/requires an allowlist/);
  });

  it("NEVER reads roles from user_metadata, which the end user can write themselves", async () => {
    const adapter = supabaseAuthAdapter({
      client: client({
        id: "u1",
        email: "user@example.com",
        user_metadata: { roles: ["admin"] },
        app_metadata: {},
      }),
      allowedRoles: ["admin"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("accepts a singular app_metadata.role string", async () => {
    const adapter = supabaseAuthAdapter({
      client: client({ id: "u1", app_metadata: { role: "editor" } }),
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("gates admin on adminRoles, denying unmapped admin even with matching allowedRoles", async () => {
    const user = { id: "u1", app_metadata: { roles: ["admin"] } };
    const noAdminCfg = supabaseAuthAdapter({ client: client(user), allowedRoles: ["admin"] });
    expect(await noAdminCfg.authorize({ action: "admin" })).toBe(false);

    const withAdmin = supabaseAuthAdapter({
      client: client(user),
      allowedRoles: ["admin"],
      adminRoles: ["admin"],
    });
    expect(await withAdmin.authorize({ action: "admin" })).toBe(true);
  });

  it("denies an unconfirmed email against allowedEmails, allows once confirmed, leaves role-based access unaffected", async () => {
    const byEmail = supabaseAuthAdapter({
      client: client({ id: "u1", email: "user@example.com", email_confirmed_at: null }),
      allowedEmails: ["user@example.com"],
    });
    expect(await byEmail.authorize({ action: "saveDraft" })).toBe(false);
    expect((await byEmail.getUser!({ action: "read" }))?.email).toBeUndefined();

    const byEmailConfirmed = supabaseAuthAdapter({
      client: client({ id: "u1", email: "user@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }),
      allowedEmails: ["user@example.com"],
    });
    expect(await byEmailConfirmed.authorize({ action: "saveDraft" })).toBe(true);

    const byRole = supabaseAuthAdapter({
      client: client({
        id: "u1",
        email: "user@example.com",
        email_confirmed_at: null,
        app_metadata: { roles: ["editor"] },
      }),
      allowedRoles: ["editor"],
    });
    expect(await byRole.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("fails closed when getUser throws", async () => {
    const adapter = supabaseAuthAdapter({
      client: {
        auth: {
          getUser: async () => {
            throw new Error("boom");
          },
        },
      },
      allowedRoles: ["editor"],
    });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
    expect(await adapter.getUser!({ action: "read" })).toBeNull();
  });
});

describe("properties", () => {
  const thrown = fc.oneof(
    fc.anything(),
    fc.constant(undefined),
    fc.string().map((m) => new Error(m))
  );
  const actions = fc.constantFrom(...ACTIONS);
  // Both shapes of a failing async lookup: a rejected promise, and an async function that throws.
  const failing = (value: unknown, viaReject: boolean) => (viaReject ? () => Promise.reject(value) : async () => { throw value; });

  it("supabaseAuthAdapter authorize() is false for every action when identity resolution throws any value", async () => {
    await fc.assert(
      fc.asyncProperty(thrown, fc.boolean(), actions, async (value, viaReject, action) => {
        const adapter = supabaseAuthAdapter({
          client: { auth: { getUser: failing(value, viaReject) } },
          allowedRoles: ["editor"],
          adminRoles: ["admin"],
        });
        expect(await adapter.authorize({ action })).toBe(false);
      })
    );
  });
});
