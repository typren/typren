import { describe, expect, it } from "vitest";
import { SOCIAL_PLATFORMS, clip, imageInfo, readSocialMeta, socialImageIssues, visibleRect } from "./social";

const bytes = (...n: number[]) => Uint8Array.from(n);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const platform = (id: string) => SOCIAL_PLATFORMS.find((p) => p.id === id)!;

describe("platforms", () => {
  it("lists the eight cards with unique ids", () => {
    expect(new Set(SOCIAL_PLATFORMS.map((p) => p.id)).size).toBe(8);
    expect(platform("x").image).toBe("twitter");
    expect(platform("whatsapp-small").crop).toBe("square");
  });

  it("clips with an ellipsis and treats 0 as not shown", () => {
    expect(clip("short", 10)).toBe("short");
    expect(clip("a long title here", 8)).toBe("a long…");
    expect(clip("anything", 0)).toBe("");
  });

  it("finds the visible rect of a covered image", () => {
    expect(visibleRect(2, 1)).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
    expect(visibleRect(1, 2)).toEqual({ x: 0, y: 0.25, w: 1, h: 0.5 });
    expect(visibleRect(1.5, 1.5)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(visibleRect(0, 1)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

describe("readSocialMeta", () => {
  it("reads og, twitter and plain tags in any attribute order and quote style", () => {
    const html = `<html><head><title> Fish &amp; Chips </title>
      <meta property="og:title" content="Og &#39;title&#39;">
      <meta content='Og desc &quot;x&quot;' property='og:description'>
      <meta name=twitter:card content=summary_large_image>
      <meta name="twitter:title" content="T">
      <meta name="twitter:description" content="TD &#x41;">
      <meta property="og:image" content="/og.png">
      <meta name="twitter:image" content="https://cdn.test/t.png">
      <meta property="og:url" content="https://site.test/a">
      <meta property="og:site_name" content="Site">
      <meta name="description" content="Plain">
      <meta property="og:title" content="second ignored">
      <meta name="robots" content="noindex"><meta property="og:bad">
      </head></html>`;
    expect(readSocialMeta(html, "https://site.test/a")).toEqual({
      title: "Fish & Chips",
      ogTitle: "Og 'title'",
      ogDescription: 'Og desc "x"',
      twitterCard: "summary_large_image",
      twitterTitle: "T",
      twitterDescription: "TD A",
      ogImage: "https://site.test/og.png",
      twitterImage: "https://cdn.test/t.png",
      ogUrl: "https://site.test/a",
      ogSiteName: "Site",
      description: "Plain",
    });
  });

  it("leaves unknown entities, bad numbers and bad URLs alone", () => {
    const m = readSocialMeta(`<meta property="og:title" content="a &zzz; &#0; b"><meta property="og:image" content="http://">`, "https://x.test/");
    expect(m.ogTitle).toBe("a &zzz; &#0; b");
    expect(m.ogImage).toBeUndefined();
    expect(readSocialMeta("<p>none</p>", "https://x.test/")).toEqual({});
  });
});

describe("imageInfo", () => {
  it("reads a PNG", () => {
    const png = bytes(0x89, ...ascii("PNG\r\n"), 0x1a, 0x0a, 0, 0, 0, 13, ...ascii("IHDR"), 0, 0, 0x04, 0xb0, 0, 0, 0x02, 0x58);
    expect(imageInfo(png)).toEqual({ type: "png", width: 1200, height: 600 });
  });

  it("reads a GIF", () => {
    expect(imageInfo(bytes(...ascii("GIF89a"), 0x40, 0x01, 0xc8, 0x00, 0, 0))).toEqual({ type: "gif", width: 320, height: 200 });
  });

  it("walks JPEG markers to the frame header", () => {
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xff, 0xff, 0xc0, 0, 11, 8, 0x02, 0x58, 0x04, 0xb0, 3, 0, 0);
    expect(imageInfo(jpeg)).toEqual({ type: "jpeg", width: 1200, height: 600 });
    // Standalone markers and stray bytes are skipped; a file with no frame header is unknown.
    expect(imageInfo(bytes(0xff, 0xd8, 0x00, 0xff, 0x01, 0xff, 0xd0, 0xff, 0xe0, 0, 2, 0, 0, 0))).toBeNull();
  });

  it("reads the three WebP flavours", () => {
    const riff = (chunk: string, body: number[]) => bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii(chunk), 0, 0, 0, 0, ...body);
    // VP8: frame tag, start code, then 14-bit sizes.
    expect(imageInfo(riff("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 0xb0, 0x04, 0x58, 0x02, 0, 0, 0, 0]))).toEqual({ type: "webp", width: 1200, height: 600 });
    // VP8L: signature byte then 14-bit sizes minus one, packed.
    const w = 1199;
    const h = 599;
    expect(imageInfo(riff("VP8L", [0x2f, w & 0xff, ((w >> 8) & 0x3f) | ((h & 3) << 6), (h >> 2) & 0xff, (h >> 10) & 0x0f, 0, 0, 0, 0, 0, 0]))).toEqual({
      type: "webp",
      width: 1200,
      height: 600,
    });
    // VP8X: 24-bit sizes minus one.
    expect(imageInfo(riff("VP8X", [0, 0, 0, 0, 0xaf, 0x04, 0, 0x57, 0x02, 0, 0, 0]))).toEqual({ type: "webp", width: 1200, height: 600 });
    expect(imageInfo(riff("ABCD", new Array(12).fill(0)))).toBeNull();
    expect(imageInfo(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")))).toBeNull();
  });

  it("returns null for anything else", () => {
    expect(imageInfo(bytes())).toBeNull();
    expect(imageInfo(bytes(...ascii("<svg xmlns=\"http://www.w3.org/2000/svg\"/>")))).toBeNull();
    expect(imageInfo(bytes(...ascii("GIF89a"), 0, 0, 0, 0, 0, 0))).toBeNull();
  });
});

describe("socialImageIssues", () => {
  const codes = (info: Parameters<typeof socialImageIssues>[0], id: string) => socialImageIssues(info, platform(id)).map((i) => i.code);

  it("flags a missing image and stops there", () => {
    expect(codes({}, "linkedin")).toEqual(["missing"]);
  });

  it("passes a good 1.91:1 PNG", () => {
    expect(codes({ url: "u", type: "png", bytes: 120_000, width: 1200, height: 630 }, "linkedin")).toEqual([]);
  });

  it("flags WebP where it is handled badly only", () => {
    const img = { url: "u", type: "webp", bytes: 50_000, width: 1200, height: 630 };
    expect(codes(img, "linkedin")).toEqual(["webp"]);
    expect(codes(img, "facebook")).toEqual(["webp"]);
    expect(codes(img, "slack")).toEqual([]);
  });

  it("flags a wrong ratio, including 1.91:1 on X's 2:1, but not a square crop", () => {
    expect(codes({ url: "u", width: 1200, height: 630 }, "x")).toEqual(["ratio"]);
    expect(codes({ url: "u", width: 1200, height: 600 }, "x")).toEqual([]);
    expect(codes({ url: "u", width: 1000, height: 1000 }, "linkedin")).toContain("ratio");
    expect(codes({ url: "u", width: 1200, height: 630 }, "whatsapp-small")).toEqual([]);
  });

  it("flags small and heavy images, with a lower weight limit on WhatsApp", () => {
    expect(codes({ url: "u", width: 400, height: 209 }, "linkedin")).toEqual(["small"]);
    expect(codes({ url: "u", bytes: 400_000, width: 1200, height: 630 }, "whatsapp")).toEqual(["heavy"]);
    expect(codes({ url: "u", bytes: 400_000, width: 1200, height: 630 }, "linkedin")).toEqual([]);
    const general = socialImageIssues({ url: "u", bytes: 2_000_000, width: 1200, height: 630 }, platform("linkedin"));
    expect(general.map((i) => i.code)).toEqual(["heavy"]);
    expect(general[0]!.message).toContain("2000 KB");
    expect(socialImageIssues({ url: "u", bytes: 400_000, width: 1200, height: 630 }, platform("whatsapp"))[0]!.message).toContain("300 KB");
  });

  it("flags an image that could not be probed", () => {
    expect(codes({ url: "u" }, "slack")).toEqual(["unknown-size"]);
    expect(codes({ url: "u", bytes: 1000 }, "slack")).toEqual([]);
  });
});
