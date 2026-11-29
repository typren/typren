// How a page's link preview looks on each social platform, and what trips it up.
// Pure and edge-safe: no node imports, so the studio and the API share it.

/** The share-card rules of one platform. Numbers are what the platform is
 *  known to do at the time of writing; they are guidance, not a contract. */
export interface SocialPlatform {
  id: string;
  label: string;
  /** Which tag set feeds the image: X reads `twitter:image` and falls back to `og:image`. */
  image: "og" | "twitter";
  /** Width over height of the image as shown. */
  aspect: number;
  /** `cover` fills the frame; `square` crops a centre square out of the image first. */
  crop: "cover" | "square";
  /** Fractions of the displayed image, from each edge, where text may be covered or cropped. */
  safe: { top: number; right: number; bottom: number; left: number };
  /** The most characters of the title shown before an ellipsis; 0 when the card shows none. */
  titleMax: number;
  /** The most characters of the description shown; 0 when the card shows none. */
  descMax: number;
  showsDomain: boolean;
  /** The platform fails or degrades on WebP images. */
  rejectsWebp?: boolean;
  /** The image weight past which the preview is often dropped. */
  maxBytes?: number;
  /** Narrowest image the card renders sharply. */
  minWidth: number;
}

export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  {
    id: "linkedin",
    label: "LinkedIn feed",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.04, right: 0.04, bottom: 0.04, left: 0.04 },
    titleMax: 70,
    descMax: 0,
    showsDomain: true,
    rejectsWebp: true,
    minWidth: 1200,
  },
  {
    id: "x",
    label: "X large card",
    image: "twitter",
    aspect: 2,
    crop: "cover",
    safe: { top: 0.05, right: 0.05, bottom: 0.16, left: 0.05 },
    titleMax: 0,
    descMax: 0,
    showsDomain: true,
    minWidth: 1200,
  },
  {
    id: "facebook",
    label: "Facebook",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.04, right: 0.04, bottom: 0.04, left: 0.04 },
    titleMax: 88,
    descMax: 110,
    showsDomain: true,
    rejectsWebp: true,
    minWidth: 1200,
  },
  {
    id: "slack",
    label: "Slack unfurl",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.04, right: 0.04, bottom: 0.04, left: 0.04 },
    titleMax: 70,
    descMax: 200,
    showsDomain: false,
    minWidth: 600,
  },
  {
    id: "discord",
    label: "Discord embed",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.04, right: 0.04, bottom: 0.04, left: 0.04 },
    titleMax: 256,
    descMax: 350,
    showsDomain: false,
    minWidth: 600,
  },
  {
    id: "imessage",
    label: "iMessage",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 },
    titleMax: 60,
    descMax: 0,
    showsDomain: true,
    minWidth: 1200,
  },
  {
    id: "whatsapp",
    label: "WhatsApp, large preview",
    image: "og",
    aspect: 1.91,
    crop: "cover",
    safe: { top: 0.04, right: 0.04, bottom: 0.04, left: 0.04 },
    titleMax: 60,
    descMax: 120,
    showsDomain: true,
    maxBytes: 300_000,
    minWidth: 600,
  },
  {
    id: "whatsapp-small",
    label: "WhatsApp, small thumbnail",
    image: "og",
    aspect: 1,
    crop: "square",
    safe: { top: 0.08, right: 0.08, bottom: 0.08, left: 0.08 },
    titleMax: 40,
    descMax: 80,
    showsDomain: true,
    maxBytes: 300_000,
    minWidth: 300,
  },
];

/** Above this many bytes any card may load slowly or be skipped. */
export const HEAVY_IMAGE_BYTES = 1_000_000;

/** `text` cut to `max` characters with an ellipsis; `max` 0 means not shown, so "". */
export function clip(text: string, max: number): string {
  if (max <= 0) return "";
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** The part of an image (as 0..1 fractions of its width and height) that a
 *  frame of `frameAspect` shows when it covers the image centred. */
export function visibleRect(imageAspect: number, frameAspect: number): { x: number; y: number; w: number; h: number } {
  if (!(imageAspect > 0) || !(frameAspect > 0)) return { x: 0, y: 0, w: 1, h: 1 };
  if (imageAspect > frameAspect) {
    const w = frameAspect / imageAspect;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  const h = imageAspect / frameAspect;
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

// ---- reading a page's tags ---------------------------------------------------

export interface SocialMeta {
  title?: string;
  description?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogUrl?: string;
  ogSiteName?: string;
  twitterCard?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImage?: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : Number.parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

function resolve(value: string | undefined, base: string): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value, base).href;
  } catch {
    return undefined;
  }
}

const KEYS: Record<string, keyof SocialMeta> = {
  "og:title": "ogTitle",
  "og:description": "ogDescription",
  "og:image": "ogImage",
  "og:url": "ogUrl",
  "og:site_name": "ogSiteName",
  "twitter:card": "twitterCard",
  "twitter:title": "twitterTitle",
  "twitter:description": "twitterDescription",
  "twitter:image": "twitterImage",
  description: "description",
};

/** The share-relevant tags of a page's HTML, URLs resolved against `pageUrl`.
 *  The first tag of a name wins. Regex-based on purpose: it only has to read
 *  `<meta>` and `<title>`, and a parser would not be edge-safe. */
export function readSocialMeta(html: string, pageUrl: string): SocialMeta {
  const meta: SocialMeta = {};
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const a of tag[0].matchAll(/([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/g)) {
      attrs[a[1]!.toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    }
    const key = KEYS[(attrs.property ?? attrs.name ?? "").trim().toLowerCase()];
    const content = attrs.content;
    if (key && content !== undefined && meta[key] === undefined) meta[key] = decode(content).trim();
  }
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (title) meta.title = decode(title).trim();
  for (const k of ["ogImage", "twitterImage", "ogUrl"] as const) meta[k] = resolve(meta[k], pageUrl);
  return meta;
}

// ---- sniffing an image -------------------------------------------------------

export interface ImageInfo {
  type: "png" | "jpeg" | "webp" | "gif";
  width: number;
  height: number;
}

const be16 = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const le16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const le24 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const ascii = (b: Uint8Array, i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1]!;
    if (m === 0xff) {
      i++;
      continue;
    }
    // Markers without a length: TEM, RSTn, SOI.
    if (m === 0x01 || m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    // Start-of-frame markers, minus DHT (C4), JPG (C8) and DAC (CC).
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: be16(b, i + 5), width: be16(b, i + 7) };
    i += 2 + be16(b, i + 2);
  }
  return null;
}

function webpSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 30) return null;
  if (ascii(b, 12, "VP8X")) return { width: le24(b, 24) + 1, height: le24(b, 27) + 1 };
  if (ascii(b, 12, "VP8L") && b[20] === 0x2f) {
    return { width: 1 + (b[21]! | ((b[22]! & 0x3f) << 8)), height: 1 + ((b[22]! >> 6) | (b[23]! << 2) | ((b[24]! & 0x0f) << 10)) };
  }
  if (ascii(b, 12, "VP8 ") && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
    return { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff };
  }
  return null;
}

/** Type and pixel size of a PNG, JPEG, WebP or GIF from its first bytes, or
 *  null when it is none of those or the header is cut short. */
export function imageInfo(bytes: Uint8Array): ImageInfo | null {
  const b = bytes;
  let size: { width: number; height: number } | null = null;
  let type: ImageInfo["type"];
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, "PNG")) {
    type = "png";
    size = { width: (be16(b, 16) << 16) | be16(b, 18), height: (be16(b, 20) << 16) | be16(b, 22) };
  } else if (b.length >= 10 && ascii(b, 0, "GIF8")) {
    type = "gif";
    size = { width: le16(b, 6), height: le16(b, 8) };
  } else if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    type = "jpeg";
    size = jpegSize(b);
  } else if (b.length >= 12 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
    type = "webp";
    size = webpSize(b);
  } else return null;
  return size && size.width > 0 && size.height > 0 ? { type, ...size } : null;
}

// ---- what is wrong with an image on a platform -------------------------------

export interface SocialImageIssue {
  code: "missing" | "webp" | "ratio" | "small" | "heavy" | "unknown-size";
  message: string;
}

/** Ratio drift past which a card visibly crops more than intended. */
const RATIO_TOLERANCE = 0.03;

/** Problems an image has on `platform`, in plain language. `info` holds what
 *  is known: a probe may know only some of it. */
export function socialImageIssues(
  info: { url?: string; type?: string; bytes?: number; width?: number; height?: number },
  platform: SocialPlatform
): SocialImageIssue[] {
  if (!info.url) return [{ code: "missing", message: `No share image is set, so ${platform.label} shows a plain link.` }];
  const issues: SocialImageIssue[] = [];
  const { type, bytes, width, height } = info;
  if (platform.rejectsWebp && type === "webp") {
    issues.push({ code: "webp", message: `${platform.label} handles WebP badly. Use a PNG or JPEG for the share image.` });
  }
  if (width && height) {
    const ratio = width / height;
    if (platform.crop === "cover" && Math.abs(ratio / platform.aspect - 1) > RATIO_TOLERANCE) {
      issues.push({
        code: "ratio",
        message: `The image is ${ratio.toFixed(2)}:1 and ${platform.label} shows ${platform.aspect}:1, so its edges are cropped.`,
      });
    }
    if (width < platform.minWidth) {
      issues.push({ code: "small", message: `The image is ${width} pixels wide. ${platform.label} looks sharp from ${platform.minWidth}.` });
    }
  } else if (bytes === undefined) {
    issues.push({ code: "unknown-size", message: "The image could not be checked, so its size and type are unknown." });
  }
  const limit = platform.maxBytes ?? HEAVY_IMAGE_BYTES;
  if (bytes !== undefined && bytes > limit) {
    const kb = Math.round(bytes / 1000);
    issues.push({
      code: "heavy",
      message: platform.maxBytes
        ? `The image is ${kb} KB. ${platform.label} often drops previews over ${Math.round(limit / 1000)} KB.`
        : `The image is ${kb} KB. A lighter file loads faster and is less likely to be skipped.`,
    });
  }
  return issues;
}
