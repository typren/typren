import fc from "fast-check";
import { describe, expect, it } from "vitest";

/**
 * Static-host routing contract (packages/core/src/static-host.ts): the
 * directory-index rewrite + bare->slash canonicalization + redirect-store
 * lookup semantics a static-export site's edge must apply, regardless of
 * which host runs it. `@typren/core`'s `resolveStaticHostRequest` and
 * `@typren/adapter-cloudfront`'s hand-written `redirects.function.js` (it
 * cannot import the core function, cloudfront-js has no bundler) both run
 * this suite so an edit to one semantic can't quietly diverge from the other.
 */
export type StaticHostOutcome = { status: 301 | 302 | 307 | 308; location: string } | { serve: string };

export type StaticHostRunner = (req: {
  path: string;
  query?: string; // raw, no "?"
  redirects?: Record<string, string>; // the redirect store contents (key -> target)
  storeDown?: boolean; // every lookup rejects
}) => Promise<StaticHostOutcome>;

const segment = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,8}$/);
const requestPath = fc
  .tuple(fc.array(segment, { minLength: 1, maxLength: 4 }), fc.boolean())
  .map(([segs, slash]) => `/${segs.join("/")}${slash ? "/" : ""}`);
// Unique "name=value" pairs only: CloudFront's runtime hands the function a
// parsed querystring object, which reorders integer-like names, regroups
// repeated names and cannot represent a bare "name" or "&&" faithfully.
const queryString = fc.option(
  fc
    .uniqueArray(fc.tuple(fc.stringMatching(/^[a-z][a-z0-9]{0,3}$/), fc.stringMatching(/^[a-z0-9]{1,4}$/)), {
      minLength: 1,
      maxLength: 3,
      selector: ([k]) => k,
    })
    .map((pairs) => pairs.map(([k, v]) => `${k}=${v}`).join("&")),
  { nil: undefined }
);

/**
 * Invariants both URL shapes share, checked over generated paths. They hold
 * whichever shape the host serves, so one body runs under both suites.
 */
function defineRoutingProperties(run: StaticHostRunner): void {
  it("property: a redirect store that is down behaves exactly like an empty one", async () => {
    await fc.assert(
      fc.asyncProperty(requestPath, queryString, async (path, query) => {
        expect(await run({ path, query, storeDown: true })).toEqual(await run({ path, query, redirects: {} }));
      }),
      { numRuns: 50 }
    );
  });

  it("property: canonicalization converges in one hop and never leaves the host", async () => {
    await fc.assert(
      fc.asyncProperty(requestPath, queryString, async (path, query) => {
        const out = await run({ path, query });
        if ("serve" in out) return;
        expect(out.status).toBe(301);
        expect(out.location.startsWith("/") && !out.location.startsWith("//")).toBe(true);
        const [target, carried] = out.location.split("?");
        expect(carried).toBe(query);
        expect(await run({ path: target, query })).toEqual({ serve: expect.any(String) });
      }),
      { numRuns: 50 }
    );
  });

  it("property: a store entry wins for the bare and slash forms alike and carries the query", async () => {
    await fc.assert(
      fc.asyncProperty(requestPath, segment, queryString, async (path, to, query) => {
        const key = path.length > 1 ? path.replace(/\/$/, "") : path;
        const out = await run({ path, query, redirects: { [key]: `/${to}` } });
        expect(out).toEqual({ status: 301, location: `/${to}${query ? `?${query}` : ""}` });
      }),
      { numRuns: 50 }
    );
  });
}

export function createStaticHostRoutingContractSuite(name: string, run: StaticHostRunner): void {
  describe(`static-host routing (${name})`, () => {
    defineRoutingProperties(run);

    it("301s a path found in the redirect store", async () => {
      await expect(run({ path: "/old-path", redirects: { "/old-path": "/new-path" } })).resolves.toEqual({
        status: 301,
        location: "/new-path",
      });
    });

    it("normalizes a trailing slash before the store lookup", async () => {
      await expect(run({ path: "/old-path/", redirects: { "/old-path": "/new-path" } })).resolves.toEqual({
        status: 301,
        location: "/new-path",
      });
    });

    it.each([
      ["302 /new-path", 302],
      ["307 /new-path", 307],
      ["308 /new-path", 308],
    ] as const)("honors a %s status prefix on the store value", async (value, status) => {
      await expect(run({ path: "/old-path", redirects: { "/old-path": value } })).resolves.toEqual({
        status,
        location: "/new-path",
      });
    });

    it("treats a recognized-shape but disallowed status prefix as an invalid entry (fails open)", async () => {
      await expect(run({ path: "/old-path", redirects: { "/old-path": "404 /new-path" } })).resolves.toEqual({
        status: 301,
        location: "/old-path/", // fell through to bare-form canonicalization
      });
    });

    it("treats a status prefix with no target as an invalid entry (fails open)", async () => {
      await expect(run({ path: "/a", redirects: { "/a": "302 " } })).resolves.toEqual({ status: 301, location: "/a/" });
    });

    it("applies the unsafe-target check to the target AFTER the status prefix is stripped", async () => {
      await expect(run({ path: "/a", redirects: { "/a": "302 //evil.example/" } })).resolves.toEqual({
        status: 301,
        location: "/a/",
      });
    });

    it.each([
      ["/", "/index.html"],
      ["/about/", "/about/index.html"],
      ["/resources/2025-network-recap/", "/resources/2025-network-recap/index.html"],
    ])("rewrites %s to %s", async (path, serve) => {
      await expect(run({ path })).resolves.toEqual({ serve });
    });

    it.each([
      ["/about", "/about/"],
      ["/network", "/network/"],
    ])("301s the bare form %s to %s", async (path, location) => {
      await expect(run({ path })).resolves.toEqual({ status: 301, location });
    });

    it.each([
      "/opengraph-image",
      "/twitter-image",
      "/icon",
      "/apple-icon",
      "/robots.txt",
      "/sitemap.xml",
      "/_next/static/chunk.js",
      "/blog/opengraph-image",
      "/.well-known/apple-app-site-association",
    ])("leaves %s untouched", async (path) => {
      await expect(run({ path })).resolves.toEqual({ serve: path });
    });

    it("refuses a hostile store target: protocol-relative, backslash, control chars", async () => {
      await expect(run({ path: "/a", redirects: { "/a": "//evil.example/" } })).resolves.toEqual({
        status: 301,
        location: "/a/", // fell through to bare-form canonicalization
      });
      await expect(run({ path: "/b/", redirects: { "/b": "/x\\evil" } })).resolves.toEqual({ serve: "/b/index.html" });
      await expect(run({ path: "/c/", redirects: { "/c": "/x\r\nSet-Cookie: pwned" } })).resolves.toEqual({
        serve: "/c/index.html",
      });
    });

    it("still rewrites and canonicalizes when the store is down", async () => {
      await expect(run({ path: "/about/", storeDown: true })).resolves.toEqual({ serve: "/about/index.html" });
      await expect(run({ path: "/about", storeDown: true })).resolves.toEqual({ status: 301, location: "/about/" });
    });

    // The slash form is rewritten, never redirected, and the rewrite must stay
    // on this host: an implementation that resolves "//evil.example/index.html"
    // against the request URL lands on evil.example instead.
    it("rewrites //evil.example/ as a path on this host", async () => {
      await expect(run({ path: "//evil.example/" })).resolves.toEqual({ serve: "//evil.example/index.html" });
    });

    it.each(["//evil.example", "//evil.example/x", "///evil.example"])(
      "never 301s %s into a protocol-relative location",
      async (path) => {
        await expect(run({ path })).resolves.toEqual({ serve: path });
      }
    );

    it("preserves the query string on the bare-form 301", async () => {
      await expect(run({ path: "/about", query: "utm_source=newsletter&flag&tag=a&tag=b" })).resolves.toEqual({
        status: 301,
        location: "/about/?utm_source=newsletter&flag&tag=a&tag=b",
      });
    });

    it("appends the query string on a store redirect, with '?' or '&' as the target needs", async () => {
      await expect(run({ path: "/old", redirects: { "/old": "/new/" }, query: "a=1" })).resolves.toEqual({
        status: 301,
        location: "/new/?a=1",
      });
      await expect(run({ path: "/old", redirects: { "/old": "/new/?keep=1" }, query: "a=1" })).resolves.toEqual({
        status: 301,
        location: "/new/?keep=1&a=1",
      });
    });

    it("301s to an external https(s) target when the store says so", async () => {
      await expect(run({ path: "/old", redirects: { "/old": "https://example.com/x" } })).resolves.toEqual({
        status: 301,
        location: "https://example.com/x",
      });
    });
  });
}

/**
 * The same contract for an export built with Next's default bare URLs
 * (`trailingSlash: false`: `/about` is `about.html`, only the root is
 * `index.html`). Implementations that support that shape run this suite as
 * well; the CloudFront function implements the trailing-slash shape only.
 */
export function createBareUrlStaticHostRoutingContractSuite(name: string, run: StaticHostRunner): void {
  describe(`static-host routing, bare URLs (${name})`, () => {
    defineRoutingProperties(run);

    it("301s a path found in the redirect store, slash form or not", async () => {
      await expect(run({ path: "/old-path", redirects: { "/old-path": "/new-path" } })).resolves.toEqual({
        status: 301,
        location: "/new-path",
      });
      await expect(run({ path: "/old-path/", redirects: { "/old-path": "/new-path" } })).resolves.toEqual({
        status: 301,
        location: "/new-path",
      });
    });

    it.each([
      ["302 /new-path", 302],
      ["307 /new-path", 307],
      ["308 /new-path", 308],
    ] as const)("honors a %s status prefix on the store value", async (value, status) => {
      await expect(run({ path: "/old-path", redirects: { "/old-path": value } })).resolves.toEqual({
        status,
        location: "/new-path",
      });
    });

    it("treats a recognized-shape but disallowed status prefix as an invalid entry (fails open)", async () => {
      await expect(run({ path: "/pricing", redirects: { "/pricing": "404 /new-path" } })).resolves.toEqual({
        serve: "/pricing.html",
      });
    });

    it("treats a status prefix with no target as an invalid entry (fails open)", async () => {
      await expect(run({ path: "/pricing", redirects: { "/pricing": "302 " } })).resolves.toEqual({ serve: "/pricing.html" });
    });

    it.each([
      ["/", "/index.html"],
      ["/pricing", "/pricing.html"],
      ["/resources/docs/seo", "/resources/docs/seo.html"],
    ])("rewrites %s to %s", async (path, serve) => {
      await expect(run({ path })).resolves.toEqual({ serve });
    });

    it.each([
      ["/pricing/", "/pricing"],
      ["/resources/docs/", "/resources/docs"],
    ])("301s the slash form %s to %s", async (path, location) => {
      await expect(run({ path })).resolves.toEqual({ status: 301, location });
    });

    it("preserves the query string on the slash-form 301", async () => {
      await expect(run({ path: "/pricing/", query: "utm_source=newsletter&flag" })).resolves.toEqual({
        status: 301,
        location: "/pricing?utm_source=newsletter&flag",
      });
    });

    it.each(["/robots.txt", "/r/hero.json", "/_next/static/chunk.js", "/blog/opengraph-image", "/.well-known/security.txt", "/.well-known/x/"])(
      "leaves %s untouched",
      async (path) => {
        await expect(run({ path })).resolves.toEqual({ serve: path });
      }
    );

    it("still rewrites and canonicalizes when the store is down", async () => {
      await expect(run({ path: "/pricing", storeDown: true })).resolves.toEqual({ serve: "/pricing.html" });
      await expect(run({ path: "/pricing/", storeDown: true })).resolves.toEqual({ status: 301, location: "/pricing" });
    });

    it.each(["//evil.example", "//evil.example/", "///evil.example/x/"])(
      "never 301s %s into a protocol-relative location",
      async (path) => {
        await expect(run({ path })).resolves.toEqual({ serve: path });
      }
    );

    it("refuses a hostile store target and falls through to the rewrite", async () => {
      await expect(run({ path: "/a", redirects: { "/a": "//evil.example/" } })).resolves.toEqual({ serve: "/a.html" });
    });
  });
}
