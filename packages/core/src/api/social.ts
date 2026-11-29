import { imageInfo, readSocialMeta, type SocialMeta } from "../seo/social";

/** What the studio learns about one share image. `url` is the tag's value,
 *  `src` the address actually fetched (the preview origin's own copy when the
 *  tag points at the public site). */
export interface SocialProbe {
  url: string;
  src: string;
  type?: string;
  bytes?: number;
  width?: number;
  height?: number;
  error?: string;
}

export interface SocialPreview {
  pageUrl: string;
  meta: SocialMeta;
  images: { og?: SocialProbe; twitter?: SocialProbe };
}

const TIMEOUT_MS = 5000;
const PAGE_CAP = 2_000_000;
const IMAGE_CAP = 5_000_000;
const MAX_HOPS = 3;

function privateV4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Why a server should not fetch `url`, or null when it may. Only http(s);
 *  external hosts must be https; local names and loopback, private and
 *  link-local addresses (v4 and v6) are refused, except `allowOrigin` itself.
 *  ponytail: names are not resolved, so a public name that points at a private
 *  address gets through; resolve and re-check once the API runs somewhere
 *  that can reach internal hosts. */
export function refusedHost(url: URL, allowOrigin?: string): string | null {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Only http and https addresses can be checked.";
  if (url.origin === allowOrigin) return null;
  if (url.protocol !== "https:") return "Only https addresses outside this site can be checked.";
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const refused = "That address is private, so it can't be checked from here.";
  if (host.includes(":")) {
    if (host === "::" || host === "::1" || /^f[cd]/.test(host) || /^fe[89ab]/.test(host)) return refused;
    // IPv4-mapped, in the hex form the URL parser normalises to.
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
    if (mapped && privateV4(Number.parseInt(mapped[1]!, 16) >> 8, Number.parseInt(mapped[1]!, 16) & 255)) return refused;
    return null;
  }
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (v4) return privateV4(Number(v4[1]), Number(v4[2])) ? refused : null;
  // A name with no dot is an intranet host; .localhost, .local and .internal are not public.
  if (!host.includes(".") || /\.(localhost|local|internal)$/.test(host)) return refused;
  return null;
}

/** `fetch` that re-checks every redirect hop against `refusedHost`, up to three. */
async function guardedFetch(url: URL, allowOrigin: string, signal: AbortSignal): Promise<Response> {
  let target = url;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const refused = refusedHost(target, allowOrigin);
    if (refused) throw new Error(refused);
    const res = await fetch(target, { redirect: "manual", signal, headers: { "user-agent": "TyprenStudio/1 (link preview check)" } });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    await res.body?.cancel();
    target = new URL(next, target);
  }
  throw new Error("The address redirects too many times.");
}

/** The body up to `cap` bytes; `total` is the true length when the server states it. */
async function readCapped(res: Response, cap: number): Promise<{ data: Uint8Array; total: number }> {
  const stated = Number(res.headers.get("content-length"));
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader && size < cap) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader?.cancel();
  const data = new Uint8Array(Math.min(size, cap));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, data.length - at);
    data.set(part, at);
    at += part.length;
  }
  return { data, total: stated > size ? stated : size };
}

async function probe(url: string, src: string, allowOrigin: string): Promise<SocialProbe> {
  const out: SocialProbe = { url, src };
  try {
    const res = await guardedFetch(new URL(src), allowOrigin, AbortSignal.timeout(TIMEOUT_MS));
    if (!res.ok) return { ...out, error: `The image answered ${res.status}.` };
    const { data, total } = await readCapped(res, IMAGE_CAP);
    const info = imageInfo(data);
    const mime = /^image\/([a-z0-9.+-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1]?.toLowerCase();
    if (!info && !mime) return { ...out, error: "The address does not serve an image." };
    return { ...out, type: info?.type ?? mime?.replace(/\+xml$/, ""), bytes: total, width: info?.width, height: info?.height };
  } catch (e) {
    return { ...out, error: e instanceof Error ? e.message : "The image could not be fetched." };
  }
}

/** Generated share-image routes (Next's file convention) that a local run serves itself. */
const GENERATED = /\/(opengraph|twitter)-image(\.[a-z]+)?$/;

/** Probes a tag's image. On a local run the tag usually points at the public
 *  site while the preview origin serves the same route with unpublished
 *  changes, so that copy is tried first. */
async function probeTagImage(url: string, previewOrigin: string, publicOrigin: string | undefined): Promise<SocialProbe> {
  const u = new URL(url);
  if (u.origin !== previewOrigin && (u.origin === publicOrigin || GENERATED.test(u.pathname))) {
    const local = await probe(url, previewOrigin + u.pathname + u.search, previewOrigin);
    if (!local.error) return local;
  }
  return probe(url, url, previewOrigin);
}

/** Fetches a page and reads its share tags and images, for the studio's link
 *  previews. Throws an `Error` written for the person when the page itself
 *  can't be read. */
export async function fetchSocialPreview(pageUrl: string): Promise<SocialPreview> {
  const previewOrigin = new URL(pageUrl).origin;
  let html: string;
  try {
    const res = await guardedFetch(new URL(pageUrl), previewOrigin, AbortSignal.timeout(TIMEOUT_MS));
    if (!res.ok) throw new Error(`The page answered ${res.status}.`);
    html = new TextDecoder().decode((await readCapped(res, PAGE_CAP)).data);
  } catch (e) {
    throw new Error(`Couldn't read ${pageUrl}. ${e instanceof Error ? e.message : ""}`.trim());
  }
  const meta = readSocialMeta(html, pageUrl);
  const publicOrigin = meta.ogUrl ? new URL(meta.ogUrl).origin : undefined;
  const images: SocialPreview["images"] = {};
  const [og, twitter] = await Promise.all(
    [meta.ogImage, meta.twitterImage].map((u) => (u ? probeTagImage(u, previewOrigin, publicOrigin) : undefined))
  );
  if (og) images.og = og;
  if (twitter) images.twitter = twitter;
  return { pageUrl, meta, images };
}
