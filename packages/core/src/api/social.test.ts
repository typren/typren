import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSocialPreview, refusedHost } from "./social";

afterEach(() => vi.unstubAllGlobals());

const refused = (url: string, allow?: string) => refusedHost(new URL(url), allow);

describe("refusedHost", () => {
  it("allows public https hosts and IPs", () => {
    expect(refused("https://example.com/a.png")).toBeNull();
    expect(refused("https://8.8.8.8/a.png")).toBeNull();
    expect(refused("https://[2606:4700::1111]/a.png")).toBeNull();
    expect(refused("https://[::ffff:808:808]/a.png")).toBeNull();
  });

  it("refuses other schemes and plain http outside the allowed origin", () => {
    expect(refused("ftp://example.com/a.png")).toMatch(/http and https/);
    expect(refused("file:///etc/passwd")).toMatch(/http and https/);
    expect(refused("http://example.com/a.png")).toMatch(/https/);
  });

  it("refuses local names and internal hosts", () => {
    for (const u of ["https://localhost/", "https://app.localhost/", "https://intranet/", "https://printer.local/", "https://db.internal/"]) {
      expect(refused(u), u).toMatch(/private/);
    }
  });

  it("refuses private, loopback and link-local IPv4", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1"]) {
      expect(refused(`https://${ip}/`), ip).toMatch(/private/);
    }
    expect(refused("https://172.32.0.1/")).toBeNull();
    // Numeric forms are normalised by the URL parser.
    expect(refused("https://2130706433/")).toMatch(/private/);
  });

  it("refuses loopback, unique-local, link-local and mapped IPv6", () => {
    for (const ip of ["::1", "::", "fd00::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:c0a8:101"]) {
      expect(refused(`https://[${ip}]/`), ip).toMatch(/private/);
    }
  });

  it("lets the allowed origin through, on any protocol and host", () => {
    expect(refused("http://localhost:3000/x", "http://localhost:3000")).toBeNull();
    expect(refused("http://localhost:3001/x", "http://localhost:3000")).toMatch(/https/);
  });
});

const png = (w: number, h: number): Uint8Array<ArrayBuffer> => {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  b.set([w >> 8, w & 255], 18);
  b.set([h >> 8, h & 255], 22);
  return b;
};
const png1200 = png(1200, 630);
const page = (head: string) => new Response(`<html><head>${head}</head></html>`, { headers: { "content-type": "text/html" } });
const image = (bytes: Uint8Array<ArrayBuffer>, type = "image/png") => new Response(bytes, { headers: { "content-type": type } });

function stub(routes: Record<string, () => Response | Promise<Response>>) {
  const seen: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: URL) => {
      seen.push(String(u));
      const r = routes[String(u)];
      if (!r) throw new Error(`unexpected ${u}`);
      return r();
    })
  );
  return seen;
}

describe("fetchSocialPreview", () => {
  it("reads the tags and probes both images", async () => {
    stub({
      "http://localhost:3000/about": () =>
        page(`<title>About</title><meta property="og:image" content="/og.png"><meta name="twitter:image" content="https://cdn.example.com/t.png">`),
      "http://localhost:3000/og.png": () => image(png1200),
      "https://cdn.example.com/t.png": () => image(png(1200, 600)),
    });
    const r = await fetchSocialPreview("http://localhost:3000/about");
    expect(r.pageUrl).toBe("http://localhost:3000/about");
    expect(r.meta.title).toBe("About");
    expect(r.images.og).toEqual({ url: "http://localhost:3000/og.png", src: "http://localhost:3000/og.png", type: "png", bytes: 40, width: 1200, height: 630 });
    expect(r.images.twitter).toMatchObject({ type: "png", width: 1200, height: 600 });
  });

  it("tries the preview origin's own copy of a public-site image first", async () => {
    const seen = stub({
      "http://localhost:3000/": () =>
        page(`<meta property="og:url" content="https://prod.example.com/"><meta property="og:image" content="https://prod.example.com/opengraph-image?abc"><meta name="twitter:image" content="https://other.example.com/twitter-image">`),
      "http://localhost:3000/opengraph-image?abc": () => image(png1200),
      // Missing locally: falls back to the original.
      "http://localhost:3000/twitter-image": () => new Response("no", { status: 404 }),
      "https://other.example.com/twitter-image": () => image(png(1200, 600)),
    });
    const r = await fetchSocialPreview("http://localhost:3000/");
    expect(r.images.og).toMatchObject({ url: "https://prod.example.com/opengraph-image?abc", src: "http://localhost:3000/opengraph-image?abc" });
    expect(r.images.twitter).toMatchObject({ url: "https://other.example.com/twitter-image", src: "https://other.example.com/twitter-image", width: 1200 });
    expect(seen).toContain("https://other.example.com/twitter-image");
  });

  it("reports per-image errors without failing the page", async () => {
    stub({
      "https://site.example/": () =>
        page(
          `<meta property="og:image" content="https://site.example/404.png"><meta name="twitter:image" content="https://site.example/page"><meta name="twitter:card" content="x">`
        ),
      "https://site.example/404.png": () => new Response("", { status: 404 }),
      "https://site.example/page": () => new Response("<p>hi</p>", { headers: { "content-type": "text/html" } }),
    });
    const r = await fetchSocialPreview("https://site.example/");
    expect(r.images.og!.error).toBe("The image answered 404.");
    expect(r.images.twitter!.error).toBe("The address does not serve an image.");
  });

  it("refuses private image hosts and unreadable images, keeping SVG as a type", async () => {
    stub({
      "https://site.example/": () =>
        page(`<meta property="og:image" content="https://127.0.0.1/a.png"><meta name="twitter:image" content="https://site.example/a.svg">`),
      "https://site.example/a.svg": () => image(new TextEncoder().encode("<svg/>"), "image/svg+xml"),
    });
    const r = await fetchSocialPreview("https://site.example/");
    expect(r.images.og!.error).toMatch(/private/);
    expect(r.images.twitter).toMatchObject({ type: "svg", bytes: 6 });
    expect(r.images.twitter!.width).toBeUndefined();
  });

  it("follows at most three redirects and re-checks each hop", async () => {
    const hop = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });
    stub({
      "https://site.example/": () => page(`<meta property="og:image" content="https://site.example/a">`),
      "https://site.example/a": hop("/b"),
      "https://site.example/b": hop("https://site.example/c"),
      "https://site.example/c": () => image(png1200),
    });
    expect((await fetchSocialPreview("https://site.example/")).images.og!.width).toBe(1200);

    stub({
      "https://site.example/": () => page(`<meta property="og:image" content="https://site.example/a"><meta name="twitter:image" content="https://site.example/x">`),
      "https://site.example/a": hop("https://169.254.169.254/latest"),
      "https://site.example/x": hop("/x1"),
      "https://site.example/x1": hop("/x2"),
      "https://site.example/x2": hop("/x3"),
      "https://site.example/x3": hop("/x4"),
    });
    const r = await fetchSocialPreview("https://site.example/");
    expect(r.images.og!.error).toMatch(/private/);
    expect(r.images.twitter!.error).toMatch(/too many/);
  });

  it("reports the true size when the server states it and the image is capped", async () => {
    const big = new Response(new ReadableStream({ start: (c) => (c.enqueue(png1200), c.enqueue(new Uint8Array(5_000_000)), c.close()) }), {
      headers: { "content-type": "image/png", "content-length": "8000000" },
    });
    stub({ "https://site.example/": () => page(`<meta property="og:image" content="https://site.example/big.png">`), "https://site.example/big.png": () => big });
    const r = await fetchSocialPreview("https://site.example/");
    expect(r.images.og).toMatchObject({ bytes: 8_000_000, width: 1200 });
  });

  it("throws a plain error when the page can't be read", async () => {
    stub({ "https://site.example/a": () => new Response("", { status: 500 }) });
    await expect(fetchSocialPreview("https://site.example/a")).rejects.toThrow("Couldn't read https://site.example/a. The page answered 500.");
    stub({});
    await expect(fetchSocialPreview("https://site.example/a")).rejects.toThrow(/Couldn't read/);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject("boom")));
    await expect(fetchSocialPreview("https://site.example/a")).rejects.toThrow("Couldn't read https://site.example/a.");
  });
});
