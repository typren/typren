import fc from "fast-check";
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import { isForwardedRequest, localAuth as rawLocalAuth } from "./local";

// Outside a Next request the default forwarded-header check fails closed, so
// tests that aren't about it opt out; the forwarding tests use the default.
const localAuth = (opts: Parameters<typeof rawLocalAuth>[0] = {}) =>
  rawLocalAuth({ hasForwardedHeaders: async () => false, ...opts });

// What next's start-server sets after `next dev -H 127.0.0.1`. Every test
// starts loopback-bound; the bind tests override it.
beforeEach(() => vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "http://127.0.0.1:3000"));
afterEach(() => vi.unstubAllEnvs());

describe("localAuth", () => {
  // Regression: a same-host proxy/tunnel rewrites Host to loopback, so the
  // bind and Host checks pass for an internet visitor. Next fills
  // x-forwarded-* itself, so only the values can tell.
  const nextHeaders = async (init: Record<string, string>) => {
    vi.doMock("next/headers", () => ({ headers: async () => new Headers(init) }));
    vi.resetModules();
    return (await import("./local")).localAuth();
  };
  const browser = {
    host: "localhost:3000",
    "x-forwarded-host": "localhost:3000",
    "x-forwarded-for": "127.0.0.1",
    "x-forwarded-proto": "http",
  };

  it("allows a plain browser carrying the x-forwarded-* headers Next itself adds", async () => {
    vi.stubEnv("NODE_ENV", "development");
    for (const xff of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "127.0.0.1, ::1"]) {
      const adapter = await nextHeaders({ ...browser, "x-forwarded-for": xff });
      expect(await adapter.authorize({ action: "saveDraft" }), xff).toBe(true);
    }
    vi.doUnmock("next/headers");
  });

  it("denies headers that show a forwarder", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const cases: Record<string, string>[] = [
      { "x-forwarded-for": "203.0.113.9" },
      { "x-forwarded-for": "127.0.0.1, 203.0.113.9" },
      { "x-forwarded-for": "not an ip" },
      { "x-forwarded-host": "app.example.com" },
      { "x-forwarded-host": "localhost:3000, app.example.com" },
      { forwarded: "for=127.0.0.1" },
      { "x-real-ip": "127.0.0.1" },
    ];
    for (const extra of cases) {
      const adapter = await nextHeaders({ ...browser, ...extra });
      expect(await adapter.authorize({ action: "saveDraft" }), JSON.stringify(extra)).toBe(false);
      expect(await adapter.getUser!({ action: "read" }), JSON.stringify(extra)).toBeNull();
    }
    vi.doUnmock("next/headers");
  });

  it("allows plain loopback with no forwarding headers", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const adapter = await nextHeaders({ host: "localhost:3000" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
    vi.doUnmock("next/headers");
  });

  it("denies when hasForwardedHeaders reports true or throws", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const getHost = async () => "localhost:3000";
    expect(await localAuth({ getHost, hasForwardedHeaders: async () => true }).authorize({ action: "saveDraft" })).toBe(false);
    const throws = async () => { throw new Error("boom"); };
    expect(await localAuth({ getHost, hasForwardedHeaders: throws }).authorize({ action: "saveDraft" })).toBe(false);
  });

  // Regression: the Host header is client-chosen, so a LAN client could reach
  // a dev server bound to all interfaces and send `Host: localhost`. The
  // server's own bind address is the boundary; a spoofed Host must not pass.
  it("denies a loopback Host when the server is not bound to loopback", async () => {
    vi.stubEnv("NODE_ENV", "development");
    // `next dev` with no -H (all interfaces) and `-H localhost` both report
    // "localhost", so it can't prove a loopback bind.
    for (const origin of ["http://localhost:3000", "http://192.168.1.23:3000", "", "not a url"]) {
      vi.stubEnv("__NEXT_PRIVATE_ORIGIN", origin);
      const adapter = localAuth({ getHost: async () => "localhost:3000" });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
      expect(await adapter.getUser!({ action: "read" })).toBeNull();
    }
  });

  it("allows a server bound to 127.0.0.1", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "https://127.0.0.1:3000");
    const adapter = localAuth({ getHost: async () => "localhost:3000" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
  });

  // Next reports an all-interfaces `-H ::` bind as "[::1]", the same origin an
  // explicit `-H ::1` gets, so "[::1]" can't prove a loopback-only listener.
  it("denies a server whose origin is [::1]", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "http://[::1]:3000");
    const adapter = localAuth({ getHost: async () => "localhost:3000" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  // A DNS-rebinding page reaches a loopback-bound server with the attacker's
  // hostname in Host; the Host check still narrows access.
  it("denies a non-loopback Host even when bound to loopback", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const adapter = localAuth({ getHost: async () => "example.com" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    expect(await adapter.getUser!({ action: "read" })).toBeNull();
  });

  it("allows localhost, 127.0.0.1, bracketed [::1], and *.localhost, each with a port", async () => {
    vi.stubEnv("NODE_ENV", "development");
    for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "tenant.localhost:3000"]) {
      const adapter = localAuth({ getHost: async () => host });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
    }
  });

  it("denies when getHost resolves to null (e.g. next/headers unavailable)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const adapter = localAuth({ getHost: async () => null });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("still refuses in production regardless of Host, unless allowInProduction is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const adapter = localAuth({ getHost: async () => "localhost" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);

    // allowInProduction only lifts the NODE_ENV gate; the default predicate
    // still checks NODE_ENV==="development" itself, so a host overriding one
    // overrides the other too. The loopback bind is required regardless.
    const allowed = localAuth({
      getHost: async () => "localhost",
      allowInProduction: true,
      predicate: () => true,
    });
    expect(await allowed.authorize({ action: "saveDraft" })).toBe(true);
    vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "http://localhost:3000");
    expect(await allowed.authorize({ action: "saveDraft" })).toBe(false);
  });

  it("still honors a custom predicate on top of the Host check", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const adapter = localAuth({ predicate: () => false, getHost: async () => "localhost" });
    expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
  });

  // Non-Next hosts (Astro) prove the bind themselves; the Next env var is
  // then irrelevant either way.
  describe("isBoundToLoopback option", () => {
    it("allows when the host reports a loopback bind, even without Next's env var", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "");
      const adapter = localAuth({ isBoundToLoopback: () => true, getHost: async () => "localhost:4321" });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(true);
      expect(await adapter.getUser!({ action: "read" })).toEqual({ id: "local-dev", name: "Local dev" });
    });

    it("denies when the host reports no loopback bind, even if Next's env var says loopback", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const adapter = localAuth({ isBoundToLoopback: () => false, getHost: async () => "localhost:4321" });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    });

    it("denies a truthy non-boolean, so a stray address string can't pass as proof", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const adapter = localAuth({
        isBoundToLoopback: (() => "0.0.0.0") as unknown as () => boolean,
        getHost: async () => "localhost",
      });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    });

    it("denies a non-loopback Host on a loopback bind", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const adapter = localAuth({ isBoundToLoopback: () => true, getHost: async () => "evil.example:4321" });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    });

    it("denies in production", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const adapter = localAuth({ isBoundToLoopback: () => true, getHost: async () => "localhost" });
      expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
    });

    it("denies rather than throws when a check throws", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const boom = () => {
        throw new Error("boom");
      };
      for (const adapter of [
        localAuth({ isBoundToLoopback: boom, getHost: async () => "localhost" }),
        localAuth({ isBoundToLoopback: () => true, getHost: async () => boom() }),
        localAuth({ predicate: boom, isBoundToLoopback: () => true, getHost: async () => "localhost" }),
      ]) {
        expect(await adapter.authorize({ action: "saveDraft" })).toBe(false);
        expect(await adapter.getUser!({ action: "read" })).toBeNull();
      }
    });
  });
});

describe("properties", () => {
  const ACTIONS = ["read", "saveDraft", "discardDraft", "publish", "createPage", "renamePage", "deletePage", "uploadMedia", "deleteMedia", "admin"] as const;
  const thrown = fc.oneof(
    fc.anything(),
    fc.constant(undefined),
    fc.string().map((m) => new Error(m))
  );
  const value = fc.string({ unit: fc.integer({ min: 0x20, max: 0x7e }).map((c) => String.fromCharCode(c)) });
  const casing = (name: string) =>
    fc
      .array(fc.boolean(), { minLength: name.length, maxLength: name.length })
      .map((flags) => [...name].map((c, i) => (flags[i] ? c.toUpperCase() : c)).join(""));
  const publicIp = fc.ipV4().filter((ip) => !ip.startsWith("127."));
  const loopbackIp = fc.constantFrom("127.0.0.1", "127.9.8.7", "::1", "::ffff:127.0.0.1", " ::1 ");

  it("flags any Forwarded or X-Real-IP header, in any header-name case and with any value", () => {
    fc.assert(
      fc.property(fc.constantFrom("forwarded", "x-real-ip").chain(casing), value, (name, v) => {
        expect(isForwardedRequest(new Headers({ [name]: v }))).toBe(true);
      })
    );
  });

  it("flags an X-Forwarded-For list that holds a non-loopback hop anywhere", () => {
    fc.assert(
      fc.property(fc.array(loopbackIp, { maxLength: 3 }), publicIp, fc.array(loopbackIp, { maxLength: 3 }), (before, hop, after) => {
        expect(isForwardedRequest(new Headers({ "X-Forwarded-For": [...before, hop, ...after].join(",") }))).toBe(true);
      })
    );
  });

  it("flags an X-Forwarded-Host list that holds a non-loopback host anywhere", () => {
    const loopbackHost = fc.constantFrom("localhost:3000", "127.0.0.1", "[::1]:3000", "app.LOCALHOST", "LocalHost");
    const publicHost = fc.domain().filter((d) => !d.toLowerCase().endsWith(".localhost"));
    fc.assert(
      fc.property(fc.array(loopbackHost, { maxLength: 3 }), publicHost, fc.array(loopbackHost, { maxLength: 3 }), (before, host, after) => {
        expect(isForwardedRequest(new Headers({ "x-forwarded-host": [...before, host, ...after].join(", ") }))).toBe(true);
      })
    );
  });

  it("does not flag loopback-only X-Forwarded-* headers with any X-Forwarded-Proto value", () => {
    fc.assert(
      fc.property(fc.array(loopbackIp, { minLength: 1, maxLength: 4 }), value, (ips, proto) => {
        const headers = new Headers({ "x-forwarded-for": ips.join(","), "x-forwarded-host": "localhost:3000", "x-forwarded-proto": proto });
        expect(isForwardedRequest(headers)).toBe(false);
      })
    );
  });

  it("localAuth denies every action when any gate hook throws or rejects with any value", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await fc.assert(
      fc.asyncProperty(thrown, fc.constantFrom(...ACTIONS), fc.constantFrom("predicate", "bound", "host", "forwarded"), async (v, action, hook) => {
        const boom = () => {
          throw v;
        };
        const reject = () => Promise.reject(v);
        const adapters = {
          predicate: localAuth({ predicate: boom, isBoundToLoopback: () => true, getHost: async () => "localhost" }),
          bound: localAuth({ isBoundToLoopback: boom, getHost: async () => "localhost" }),
          host: localAuth({ isBoundToLoopback: () => true, getHost: reject }),
          forwarded: localAuth({ isBoundToLoopback: () => true, getHost: async () => "localhost", hasForwardedHeaders: reject }),
        };
        const adapter = adapters[hook];
        expect(await adapter.authorize({ action })).toBe(false);
        expect(await adapter.getUser!({ action })).toBeNull();
      })
    );
  });
});
