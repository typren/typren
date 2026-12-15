import fc from "fast-check";
import { describe, expect, it, vi, beforeEach } from "vitest";

// clerk.ts imports `auth`/`currentUser` directly (they're global request-scoped
// helpers in real Clerk, not injected like next-auth's `auth()`), so the peer
// module itself is mocked rather than an option passed to the adapter.
const state: {
  userId: string | null;
  sessionClaims: { org_id?: string; org_role?: string; o?: { id?: string; rol?: string } } | null;
  user: { id: string; primaryEmailAddress: { emailAddress: string; verification: { status: string | null } | null } | null; fullName: string | null } | null;
  thrown: { value: unknown } | null;
} = { userId: null, sessionClaims: null, user: null, thrown: null };

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => {
    if (state.thrown) throw state.thrown.value;
    return { userId: state.userId, sessionClaims: state.sessionClaims };
  },
  currentUser: async () => {
    if (state.thrown) throw state.thrown.value;
    return state.user;
  },
}));

const { clerkAuthAdapter } = await import("./clerk");

const ACTIONS = ["read", "saveDraft", "discardDraft", "publish", "createPage", "renamePage", "deletePage", "uploadMedia", "deleteMedia", "admin"] as const;

const verifiedEmail = (emailAddress: string) => ({ emailAddress, verification: { status: "verified" } });
const unverifiedEmail = (emailAddress: string) => ({ emailAddress, verification: { status: "unverified" } });

beforeEach(() => {
  state.thrown = null;
  state.userId = "user_1";
  state.sessionClaims = null;
  state.user = { id: "user_1", primaryEmailAddress: verifiedEmail("user@example.com"), fullName: "User" };
});

describe("clerkAuthAdapter", () => {
  // Regression: with no allowlist option at all, construction used to succeed
  // and `authorize()` granted any signed-in Clerk user every content-write action.
  it("throws at construction without an allowlist", () => {
    expect(() => clerkAuthAdapter()).toThrow(/requires an allowlist/);
    expect(() => clerkAuthAdapter({})).toThrow(/requires an allowlist/);
  });

  it("allowedUserIds alone counts as an allowlist", () => {
    expect(() => clerkAuthAdapter({ allowedUserIds: ["user_1"] })).not.toThrow();
  });

  it("allows a signed-in user when allowedUserIds includes their id", async () => {
    const adapter = clerkAuthAdapter({ allowedUserIds: ["user_1"] });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("denies when allowedUserIds doesn't include the signed-in id", async () => {
    const adapter = clerkAuthAdapter({ allowedUserIds: ["someone-else"] });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("allows a verified primary email on the allowlist", async () => {
    const adapter = clerkAuthAdapter({ allowedEmails: ["user@example.com"] });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  it("denies an unverified primary email even if it's on the allowlist", async () => {
    state.user!.primaryEmailAddress = unverifiedEmail("user@example.com");
    const adapter = clerkAuthAdapter({ allowedEmails: ["user@example.com"] });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    expect((await adapter.getUser!({ action: "read" }))?.email).toBeUndefined();
  });

  it("denies when the verified email isn't on the allowlist", async () => {
    const adapter = clerkAuthAdapter({ allowedEmails: ["someone-else@example.com"] });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("gates admin on adminRoles, denying unmapped admin even with matching allowedRoles", async () => {
    state.sessionClaims = { org_id: "org_site", org_role: "org:admin" };
    const adapter = clerkAuthAdapter({ allowedRoles: ["org:admin"], organizationId: "org_site" });
    expect(await adapter.authorize({ action: "admin" })).toBe(false);

    const withAdmin = clerkAuthAdapter({
      allowedRoles: ["org:admin"],
      adminRoles: ["org:admin"],
      organizationId: "org_site",
    });
    expect(await withAdmin.authorize({ action: "admin" })).toBe(true);
  });

  it("throws when roles are configured without organizationId", () => {
    expect(() => clerkAuthAdapter({ allowedRoles: ["org:admin"] })).toThrow(/organizationId/);
    expect(() => clerkAuthAdapter({ allowedUserIds: ["user_1"], adminRoles: ["org:admin"] })).toThrow(
      /organizationId/
    );
  });

  // Regression: org_role was trusted without checking org_id, so anyone able to
  // sign up could create their own org, become its org:admin, and pass both
  // the role allowlist and the admin gate.
  it("denies an org:admin role from a self-created org", async () => {
    state.sessionClaims = { org_id: "org_attacker", org_role: "org:admin" };
    const adapter = clerkAuthAdapter({
      allowedRoles: ["org:admin"],
      adminRoles: ["org:admin"],
      organizationId: "org_site",
    });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    expect(await adapter.authorize({ action: "admin" })).toBe(false);
  });

  // Regression: admin returned on the role alone, before allowedUserIds ran.
  it("denies admin to a role holder outside allowedUserIds", async () => {
    state.userId = "user_stranger";
    state.sessionClaims = { org_id: "org_site", org_role: "org:admin" };
    const adapter = clerkAuthAdapter({
      allowedUserIds: ["user_1"],
      adminRoles: ["org:admin"],
      organizationId: "org_site",
    });
    expect(await adapter.authorize({ action: "admin" })).toBe(false);
    state.userId = "user_1";
    expect(await adapter.authorize({ action: "admin" })).toBe(true);
  });

  it("reads v2 session claims (o.id, unprefixed o.rol)", async () => {
    const adapter = clerkAuthAdapter({
      allowedRoles: ["org:admin"],
      adminRoles: ["org:admin"],
      organizationId: "org_site",
    });
    state.sessionClaims = { o: { id: "org_site", rol: "admin" } };
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
    expect(await adapter.authorize({ action: "admin" })).toBe(true);
    state.sessionClaims = { o: { id: "org_attacker", rol: "admin" } };
    expect(await adapter.authorize({ action: "admin" })).toBe(false);
    state.sessionClaims = null;
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("denies unauthenticated (no userId)", async () => {
    state.userId = null;
    const adapter = clerkAuthAdapter({ allowedEmails: ["user@example.com"] });
    expect(await adapter.authorize({ action: "read" })).toBe(false);
  });
});

describe("properties", () => {
  const thrown = fc.oneof(
    fc.anything(),
    fc.constant(undefined),
    fc.string().map((m) => new Error(m))
  );

  it("clerkAuthAdapter authorize() is false for every action when auth() and currentUser() throw any value", async () => {
    await fc.assert(
      fc.asyncProperty(thrown, fc.constantFrom(...ACTIONS), async (value, action) => {
        state.thrown = { value };
        const adapters = [
          clerkAuthAdapter({ allowedUserIds: ["user_1"], adminRoles: ["org:admin"], organizationId: "org_1" }),
          clerkAuthAdapter({ allowedEmails: ["user@example.com"] }),
        ];
        for (const adapter of adapters) expect(await adapter.authorize({ action })).toBe(false);
      })
    );
  });
});
