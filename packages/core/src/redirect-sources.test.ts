import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { scanContentStore, loadRedirectMap, mergeRedirectEntries, toRedirectPairs } from "./redirect-sources";
import type { RedirectEntry } from "./redirects";
import fc from "fast-check";

describe("scanContentStore", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("lists slugs and reads frontmatter for markdown files with a slices array", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "typren-content-"));
    writeFileSync(path.join(dir, "about.md"), '---\nslices: []\naliases: ["/old-about"]\n---\nbody');
    writeFileSync(path.join(dir, "not-a-page.md"), "no frontmatter here");

    const store = scanContentStore(dir);
    expect((await store.listPages()).map((p) => p.slug)).toEqual(["about"]);
    expect((await store.getPublished("about")).meta.aliases).toEqual(["/old-about"]);
  });

  it("refuses javascript front-matter instead of eval()ing it", () => {
    dir = mkdtempSync(path.join(tmpdir(), "typren-content-"));
    // gray-matter's default `javascript` engine would eval() this block inside
    // the process scanning the content directory; the scan must throw, not
    // execute.
    writeFileSync(path.join(dir, "evil.md"), "---javascript\n({ slices: [] })\n---\nbody");

    expect(() => scanContentStore(dir as string)).toThrow(/JavaScript front matter is not allowed/);
  });

  it("returns an empty store for a missing content directory", async () => {
    const store = scanContentStore(path.join(tmpdir(), "typren-does-not-exist"));
    expect(await store.listPages()).toEqual([]);
  });

  it("has no draft/current-version concept (always null)", async () => {
    const store = scanContentStore(path.join(tmpdir(), "typren-does-not-exist"));
    expect(await store.getDraft("about")).toBeNull();
    expect(await store.currentVersion("about")).toBeNull();
  });

  it("is read-only: every mutating method refuses", async () => {
    const store = scanContentStore(path.join(tmpdir(), "typren-does-not-exist"));
    const message = /read-only/;
    await expect(store.saveDraft("about", { meta: {}, slices: [], body: "" })).rejects.toThrow(message);
    await expect(store.discardDraft("about")).rejects.toThrow(message);
    await expect(store.publish("about")).rejects.toThrow(message);
    await expect(store.createPage("about", { meta: {}, slices: [], body: "" })).rejects.toThrow(message);
    await expect(store.renamePage("about", "new-about")).rejects.toThrow(message);
    await expect(store.duplicatePage("about")).rejects.toThrow(message);
    await expect(store.createTranslation("about", "en", "es")).rejects.toThrow(message);
    await expect(store.deletePage("about")).rejects.toThrow(message);
    await expect(store.deleteTranslation("about", "en")).rejects.toThrow(message);
  });
});

describe("loadRedirectMap", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "typren-map-"));
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const write = (name: string, contents: string): string => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, contents);
    return file;
  };

  it("loads a JSON map, normalizing trailing slashes on both sides", async () => {
    const file = write(
      "map.json",
      JSON.stringify([
        { from: "/old-page/", to: "/new-page/" },
        { from: "/press", to: "https://example.com/press-release" },
      ])
    );
    expect(await loadRedirectMap(dir, file)).toEqual([
      { from: "/old-page", to: "/new-page", slug: "map:map.json" },
      { from: "/press", to: "https://example.com/press-release", slug: "map:map.json" },
    ]);
  });

  // The .mjs cases import committed fixtures rather than tmpdir-generated
  // files: vitest's runner rewrites dynamic imports and refuses file URLs
  // outside the project root, while in production this runs under plain
  // Node where any absolute path imports fine.
  it("loads an .mjs module via its default export", async () => {
    const file = path.join(import.meta.dirname, "__fixtures__", "map-default.mjs");
    expect(await loadRedirectMap(dir, file)).toEqual([{ from: "/a", to: "/b", slug: "map:map-default.mjs" }]);
  });

  it("falls back to a named REDIRECTS export", async () => {
    const file = path.join(import.meta.dirname, "__fixtures__", "map-named.mjs");
    expect(await loadRedirectMap(dir, file)).toHaveLength(1);
  });

  it("rejects a relative or missing 'from'", async () => {
    const file = write("bad-from.json", JSON.stringify([{ from: "old", to: "/new" }]));
    await expect(loadRedirectMap(dir, file)).rejects.toThrow(/'from' must be an absolute on-site path/);
  });

  it("rejects a 'to' that is neither an absolute path nor an http(s) URL", async () => {
    const file = write("bad-to.json", JSON.stringify([{ from: "/old", to: "ftp://example.com" }]));
    await expect(loadRedirectMap(dir, file)).rejects.toThrow(/'to' must be an absolute path or http\(s\) URL/);
  });

  it("rejects protocol-relative, backslash and control-char targets", async () => {
    for (const to of ["//evil.example", "/x\\evil", "/x\r\ninjected", "https://e.com/a b"]) {
      const file = write("unsafe.json", JSON.stringify([{ from: "/old", to }]));
      await expect(loadRedirectMap(dir, file)).rejects.toThrow(/'to' must|protocol-relative/);
    }
  });

  it("rejects a self-redirect, which would 301-loop at the edge", async () => {
    const file = write("loop.json", JSON.stringify([{ from: "/x", to: "/x/" }]));
    await expect(loadRedirectMap(dir, file)).rejects.toThrow(/redirects to itself/);
  });

  it("rejects a duplicate 'from' after normalization", async () => {
    const file = write(
      "dupe.json",
      JSON.stringify([
        { from: "/x", to: "/a" },
        { from: "/x/", to: "/b" },
      ])
    );
    await expect(loadRedirectMap(dir, file)).rejects.toThrow(/declares \/x twice/);
  });

  it("rejects a missing file and an unsupported extension", async () => {
    await expect(loadRedirectMap(dir, path.join(dir, "nope.json"))).rejects.toThrow(/map file not found/);
    const file = write("map.yaml", "from: /a");
    await expect(loadRedirectMap(dir, file)).rejects.toThrow(/unsupported map format/);
  });
});

describe("mergeRedirectEntries", () => {
  const content: RedirectEntry[] = [{ from: "/old-about", to: "/about", slug: "about" }];

  it("concatenates disjoint sources", () => {
    const map: RedirectEntry[] = [{ from: "/legacy", to: "/about", slug: "map:m.json" }];
    expect(mergeRedirectEntries(content, map)).toHaveLength(2);
  });

  it("refuses a 'from' claimed by both sources, naming them", () => {
    const map: RedirectEntry[] = [{ from: "/old-about", to: "/elsewhere", slug: "map:m.json" }];
    expect(() => mergeRedirectEntries(content, map)).toThrow(/"about" \(frontmatter\) and "map:m\.json"/);
  });

  it("refuses a map entry that shadows a live page's canonical path", () => {
    const map: RedirectEntry[] = [{ from: "/pricing", to: "/plans", slug: "map:m.json" }];
    expect(() => mergeRedirectEntries(content, map, ["/pricing", "/about"])).toThrow(/live page's own path/);
    expect(mergeRedirectEntries(content, map, ["/about"])).toHaveLength(2);
  });
});

describe("toRedirectPairs", () => {
  it("maps from/to into key/value pairs, emitting the canonical trailing-slash target", () => {
    const entries: RedirectEntry[] = [{ from: "/old", to: "/new", slug: "new" }];
    expect(toRedirectPairs(entries)).toEqual([{ key: "/old", value: "/new/" }]);
  });

  it("emits the site root as a bare '/'", () => {
    const entries: RedirectEntry[] = [{ from: "/old-home", to: "/", slug: "home" }];
    expect(toRedirectPairs(entries)).toEqual([{ key: "/old-home", value: "/" }]);
  });

  it("passes external URL targets through verbatim, no slash appended", () => {
    const entries: RedirectEntry[] = [{ from: "/press", to: "https://example.com/story", slug: "map:m.json" }];
    expect(toRedirectPairs(entries)).toEqual([{ key: "/press", value: "https://example.com/story" }]);
  });

  it("carries a query or fragment through the slash canonicalization intact", () => {
    const entries: RedirectEntry[] = [
      { from: "/old", to: "/new?utm=1", slug: "map:m.json" },
      { from: "/old2", to: "/new/?keep=1", slug: "map:m.json" },
      { from: "/old3", to: "/new#section", slug: "map:m.json" },
    ];
    expect(toRedirectPairs(entries).map((e) => e.value)).toEqual(["/new/?utm=1", "/new/?keep=1", "/new/#section"]);
  });

  it("appendSlash: false emits on-site targets verbatim (bare-URL-canonical sites)", () => {
    const entries: RedirectEntry[] = [{ from: "/old", to: "/new", slug: "map:m.json" }];
    expect(toRedirectPairs(entries, { appendSlash: false })).toEqual([{ key: "/old", value: "/new" }]);
  });

  it("stores the key percent-encoded, the form an edge sees a request path in", () => {
    const entries: RedirectEntry[] = [{ from: "/café page", to: "/new", slug: "map:m.json" }];
    expect(toRedirectPairs(entries)[0].key).toBe("/caf%C3%A9%20page");
  });

  it("leaves on-site file targets and already-slashed targets untouched", () => {
    const entries: RedirectEntry[] = [
      { from: "/old-report", to: "/docs/report.pdf", slug: "map:m.json" },
      { from: "/old-hub", to: "/hub/", slug: "map:m.json" },
    ];
    expect(toRedirectPairs(entries)).toEqual([
      { key: "/old-report", value: "/docs/report.pdf" },
      { key: "/old-hub", value: "/hub/" },
    ]);
  });
});

describe("redirect loops", () => {
  it("refuses a loop formed across content and map entries", () => {
    const content: RedirectEntry[] = [{ from: "/a", to: "/b/", slug: "fm" }];
    const map: RedirectEntry[] = [{ from: "/b", to: "/a?ref=x", slug: "map:m.json" }];
    expect(() => mergeRedirectEntries(content, map)).toThrow("typren: redirect loop /a -> /b -> /a");
  });

  it("allows a chain that ends, or leaves the site", () => {
    const entries: RedirectEntry[] = [
      { from: "/a", to: "/b", slug: "fm" },
      { from: "/b", to: "https://example.com/a", slug: "fm" },
    ];
    expect(mergeRedirectEntries(entries, [])).toEqual(entries);
  });
});

describe("properties", () => {
  const seg = fc.constantFrom("a", "b", "c", "docs", "x y", "é", "a.b", "q");
  const path = fc.array(seg, { minLength: 1, maxLength: 3 }).map((p) => `/${p.join("/")}`);
  const status = fc.constantFrom(undefined, 301, 302, 307, 308);
  const target = fc.oneof(path, fc.constantFrom("https://example.com/x", "/docs/report.pdf", "/a?q=1#h", "/"));
  const uniqueEntries = (slug: string) =>
    fc
      .uniqueArray(fc.record({ from: path, to: target, status }), { selector: (e) => e.from, maxLength: 6 })
      .map((es): RedirectEntry[] => es.map((e) => ({ ...e, slug })));

  // Follows each chain for more hops than there are entries: only a loop
  // can still be going after that.
  const loops = (entries: RedirectEntry[]) => {
    const next = new Map(entries.map((e) => [e.from, e.to.split(/[?#]/)[0].replace(/(.)\/$/, "$1")]));
    return entries.some(({ from }) => {
      let at: string | undefined = from;
      for (let hops = 0; at !== undefined; hops++, at = next.get(at)) if (hops > entries.length) return true;
      return false;
    });
  };

  it("merging succeeds exactly when no source is claimed twice, shadows a page, or loops, and then keeps every entry once", () => {
    fc.assert(
      fc.property(uniqueEntries("fm"), uniqueEntries("map:m.json"), fc.array(path, { maxLength: 3 }), (content, map, pages) => {
        const claimed = new Set(content.map((e) => e.from));
        const conflict = map.some((e) => claimed.has(e.from) || pages.includes(e.from));
        if (!conflict && loops([...content, ...map])) {
          expect(() => mergeRedirectEntries(content, map, pages)).toThrow(/redirect loop/);
          return;
        }
        if (conflict) {
          expect(() => mergeRedirectEntries(content, map, pages)).toThrow();
          return;
        }
        const out = mergeRedirectEntries(content, map, pages);
        expect(out).toEqual([...content, ...map]);
        expect(new Set(out.map((e) => e.from)).size).toBe(out.length);
      }),
    );
  });

  it("emits one pair per entry in order, with distinct keys for distinct sources", () => {
    fc.assert(
      fc.property(uniqueEntries("fm"), fc.boolean(), (entries, appendSlash) => {
        const pairs = toRedirectPairs(entries, { appendSlash });
        expect(pairs.map((p) => decodeURI(p.key))).toEqual(entries.map((e) => e.from));
        expect(new Set(pairs.map((p) => p.key)).size).toBe(entries.length);
      }),
    );
  });

  it("carries a non-301 status as a prefix and leaves targets verbatim without appendSlash", () => {
    fc.assert(
      fc.property(uniqueEntries("fm"), (entries) => {
        const pairs = toRedirectPairs(entries, { appendSlash: false });
        entries.forEach((e, i) => {
          const prefixed = e.status !== undefined && e.status !== 301;
          expect(pairs[i]!.value).toBe(prefixed ? `${e.status} ${e.to}` : e.to);
        });
      }),
    );
  });

  it("is deterministic", () => {
    fc.assert(
      fc.property(uniqueEntries("fm"), (entries) => {
        expect(toRedirectPairs(entries)).toEqual(toRedirectPairs(structuredClone(entries)));
      }),
    );
  });
});
