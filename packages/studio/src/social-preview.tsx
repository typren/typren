"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ExternalLink, ImageOff, RefreshCw, TriangleAlert } from "lucide-react";
import { SOCIAL_PLATFORMS, clip, socialImageIssues, visibleRect, type SocialImageIssue, type SocialPlatform } from "@typren/core/seo";
import type { SocialPreview, SocialProbe } from "@typren/core/api/client";
import { cn } from "./primitives/cn";
import { Button } from "./primitives/button";
import { CheckboxRow } from "./primitives/field";
import { Loading, Skeleton } from "./primitives/skeleton";

type Text = { title: string; description: string; domain: string; site: string; url: string };

/** The probe a platform shows: X reads its own tag and falls back to the Open Graph one. */
const probeFor = (p: SocialPlatform, images: SocialPreview["images"]): SocialProbe | undefined =>
  p.image === "twitter" ? (images.twitter ?? images.og) : images.og;

function issuesOf(p: SocialPlatform, probe?: SocialProbe): SocialImageIssue[] {
  if (probe?.error) return [{ code: "unknown-size", message: probe.error }];
  return socialImageIssues(probe ? { url: probe.url, type: probe.type, bytes: probe.bytes, width: probe.width, height: probe.height } : {}, p);
}

const ISSUE_TITLE: Record<SocialImageIssue["code"], string> = {
  missing: "No share image",
  webp: "WebP image",
  ratio: "Image ratio is off",
  small: "Image is small",
  heavy: "Image is heavy",
  "unknown-size": "Image could not be checked",
};

const facts = (p?: SocialProbe) =>
  p && !p.error
    ? [
        p.width && p.height && `${p.width} by ${p.height}`,
        p.type?.toUpperCase(),
        p.bytes !== undefined && (p.bytes >= 1_000_000 ? `${(p.bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(p.bytes / 1000)} KB`),
      ]
        .filter(Boolean)
        .join(", ")
    : "";

/** The image at the platform's crop. With `crops` on it shows the whole image
 *  instead, dims what the platform cuts off, and outlines where text is safe. */
function Media({ platform, probe, crops, className }: Readonly<{ platform: SocialPlatform; probe?: SocialProbe; crops: boolean; className?: string }>) {
  const ok = probe && !probe.error;
  const imageAspect = ok && probe.width && probe.height ? probe.width / probe.height : platform.aspect;
  const win = visibleRect(imageAspect, platform.aspect);
  const pct = (n: number) => `${n * 100}%`;
  const { safe } = platform;
  return (
    <div
      className={cn("relative w-full overflow-hidden bg-[var(--typren-fill-subtle-hover)]", className)}
      style={{ aspectRatio: crops ? imageAspect : platform.aspect }}
    >
      {ok ? (
        // eslint-disable-next-line @next/next/no-img-element -- an arbitrary external preview, not a static asset
        <img src={probe.src} alt="" className={cn("size-full", crops ? "object-fill" : "object-cover")} />
      ) : (
        <span className="flex size-full items-center justify-center text-[var(--typren-muted-fg)]">
          <ImageOff className="size-5" aria-hidden />
        </span>
      )}
      {crops && (
        <div
          aria-hidden
          data-overlay="crop"
          className="absolute shadow-[0_0_0_999px_color-mix(in_oklab,var(--typren-fg)_60%,transparent)]"
          style={{ left: pct(win.x), top: pct(win.y), width: pct(win.w), height: pct(win.h) }}
        >
          <div
            data-overlay="safe"
            className="absolute border border-dashed border-[var(--typren-primary)]"
            style={{ top: pct(safe.top), right: pct(safe.right), bottom: pct(safe.bottom), left: pct(safe.left) }}
          />
        </div>
      )}
    </div>
  );
}

const clamp: CSSProperties = { overflowWrap: "anywhere" };

function CardBody({ platform, text, probe, crops }: Readonly<{ platform: SocialPlatform; text: Text; probe?: SocialProbe; crops: boolean }>) {
  const title = clip(text.title, platform.titleMax);
  const desc = clip(text.description, platform.descMax);
  const media = <Media platform={platform} probe={probe} crops={crops} />;
  const frame = "overflow-hidden border border-[var(--typren-border)] bg-[var(--typren-card)] text-[var(--typren-fg)]";
  const muted = "text-xs text-[var(--typren-muted-fg)]";
  switch (platform.id) {
    case "x":
      return (
        <div className="space-y-1">
          <div className={cn("relative rounded-2xl", frame)}>
            {media}
            <span className="absolute bottom-2 left-2 rounded bg-[var(--typren-fg)] px-1 text-xs text-[var(--typren-bg)]">{text.domain}</span>
          </div>
          <p className={muted}>From {text.domain}</p>
        </div>
      );
    case "slack":
    case "discord":
      return (
        <div className="flex gap-3 rounded-[var(--typren-radius-control)] border border-[var(--typren-border)] p-3">
          <span aria-hidden className="w-1 shrink-0 rounded-full bg-[var(--typren-border)]" />
          <div className="min-w-0 space-y-1" style={clamp}>
            {text.site && <p className="text-xs font-semibold">{text.site}</p>}
            <p className="text-sm font-semibold text-[var(--typren-primary)]">{title}</p>
            {desc && <p className="text-sm">{desc}</p>}
            <div className={cn("pt-1", platform.id === "slack" && "max-w-[22.5rem]")}>{media}</div>
          </div>
        </div>
      );
    case "whatsapp-small":
      return (
        <div className={cn("rounded-lg p-1", frame)}>
          <div className="flex overflow-hidden rounded-md bg-[var(--typren-fill-subtle-hover)]">
            <div className="w-[5.4rem] shrink-0">{media}</div>
            <div className="min-w-0 space-y-0.5 p-2" style={clamp}>
              <p className="text-[13px] font-semibold">{title}</p>
              {desc && <p className={muted}>{desc}</p>}
              <p className={muted}>{text.domain}</p>
            </div>
          </div>
          <p className="px-1.5 pt-1 text-[13px] text-[var(--typren-primary)]" style={clamp}>{text.url}</p>
        </div>
      );
    case "whatsapp":
      return (
        <div className={cn("rounded-lg p-1", frame)}>
          <div className="overflow-hidden rounded-md bg-[var(--typren-fill-subtle-hover)]">
            {media}
            <div className="space-y-0.5 p-2" style={clamp}>
              <p className="text-[13px] font-semibold">{title}</p>
              {desc && <p className={muted}>{desc}</p>}
              <p className={muted}>{text.domain}</p>
            </div>
          </div>
          <p className="px-1.5 pt-1 text-[13px] text-[var(--typren-primary)]" style={clamp}>{text.url}</p>
        </div>
      );
    case "imessage":
      return (
        <div className={cn("ml-auto w-[17.5rem] max-w-full rounded-[1.125rem]", frame)}>
          {media}
          <div className="px-3 pt-2 pb-2.5" style={clamp}>
            <p className="text-sm font-semibold">{title}</p>
            <p className={muted}>{text.domain}</p>
          </div>
        </div>
      );
    default:
      // LinkedIn and Facebook: image over a text block, Facebook adding the description.
      return (
        <div className={cn("rounded-lg", frame)}>
          {media}
          <div className="space-y-0.5 bg-[var(--typren-fill-subtle-hover)] px-3 py-2" style={clamp}>
            {platform.id === "facebook" && <p className="text-xs uppercase text-[var(--typren-muted-fg)]">{text.domain}</p>}
            <p className="text-sm font-semibold">{title}</p>
            {desc && <p className={muted}>{desc}</p>}
            {platform.id === "linkedin" && <p className={muted}>{text.domain}</p>}
          </div>
        </div>
      );
  }
}

function Card({ platform, text, probe, crops }: Readonly<{ platform: SocialPlatform; text: Text; probe?: SocialProbe; crops: boolean }>) {
  const issues = issuesOf(platform, probe);
  const detail = facts(probe);
  return (
    <figure className="m-0 space-y-1.5">
      <figcaption className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--typren-fg)]">{platform.label}</span>
        <span className="text-[var(--typren-muted-fg)]">
          {platform.image === "twitter" ? "X image" : "Open Graph image"}
          {detail && `, ${detail}`}
        </span>
      </figcaption>
      <CardBody platform={platform} text={text} probe={probe} crops={crops} />
      {issues.length > 0 && (
        <ul className="m-0 list-none space-y-1 p-0">
          {issues.map((i) => (
            <li key={i.code} className="flex items-start gap-1.5 text-xs text-[var(--typren-destructive)]">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
      )}
      {probe && !probe.error && (
        <a
          href={probe.src}
          aria-label={`Open image for ${platform.label}, opens in a new tab`}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-xs text-[var(--typren-muted-fg)] underline underline-offset-2 hover:text-[var(--typren-fg)]"
        >
          Open image
          <ExternalLink className="size-3" aria-hidden />
        </a>
      )}
    </figure>
  );
}

/** Every problem once, with the cards it affects. */
function summarise(data: SocialPreview): { code: SocialImageIssue["code"]; labels: string[] }[] {
  const by = new Map<SocialImageIssue["code"], string[]>();
  for (const p of SOCIAL_PLATFORMS) {
    for (const i of issuesOf(p, probeFor(p, data.images))) by.set(i.code, [...(by.get(i.code) ?? []), p.label]);
  }
  return [...by].map(([code, labels]) => ({ code, labels }));
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/**
 * How a page's link looks when shared, on eight platforms, from the live page's
 * tags and images (fetched by the server through `load`). An unsaved edit to
 * the title or description from the settings form stands in for the page's
 * own share text, so it shows before it is saved; the image shows what the site serves now,
 * so it needs a save and a Refresh. "Show crops and safe zones" lays each
 * platform's crop over the whole image.
 */
export function SocialPreviewPanel({
  slug,
  load,
  title,
  description,
}: Readonly<{
  slug: string;
  load: (slug: string) => Promise<SocialPreview>;
  /** The settings form's title and search description when edited and not
   *  saved yet, else empty so the live page's share text shows. */
  title: string;
  description: string;
}>) {
  const [data, setData] = useState<SocialPreview | null>(null);
  const [error, setError] = useState("");
  const [crops, setCrops] = useState(false);
  const run = useRef(0);

  const refresh = useCallback(() => {
    const mine = ++run.current;
    setError("");
    setData(null);
    load(slug).then(
      (d) => mine === run.current && setData(d),
      (e) => mine === run.current && setError(e instanceof Error ? e.message : String(e))
    );
  }, [load, slug]);
  useEffect(refresh, [refresh]);

  const skeleton = (
    <div className="flex w-full flex-col gap-4">
      {SOCIAL_PLATFORMS.map((p) => (
        <div key={p.id} className="space-y-1.5">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="w-full" style={{ aspectRatio: p.aspect }} />
        </div>
      ))}
    </div>
  );

  let body: ReactNode = null;
  if (error) {
    body = (
      <p role="alert" className="text-xs text-[var(--typren-destructive)]">
        {error}
      </p>
    );
  } else if (data) {
    const text: Text = {
      title: title.trim() || data.meta.ogTitle || data.meta.title || "",
      description: description.trim() || data.meta.ogDescription || data.meta.description || "",
      // The public address (og:url) is what platforms print, not the local preview's.
      domain: (data.meta.ogUrl && host(data.meta.ogUrl)) || host(data.pageUrl),
      site: data.meta.ogSiteName ?? "",
      url: data.pageUrl,
    };
    const problems = summarise(data);
    body = (
      <>
        {problems.length ? (
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--typren-fg)]">Things to fix</p>
            <ul className="m-0 list-none space-y-0.5 p-0">
              {problems.map((p) => (
                <li key={p.code} className="text-xs text-[var(--typren-muted-fg)]">
                  <span className="font-medium text-[var(--typren-destructive)]">{ISSUE_TITLE[p.code]}</span>: {p.labels.join(", ")}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p role="status" className="text-xs text-[var(--typren-muted-fg)]">
            No problems found with the share images.
          </p>
        )}
        <CheckboxRow label="Show crops and safe zones" checked={crops} onChange={setCrops} />
        <div className="flex flex-col gap-4">
          {SOCIAL_PLATFORMS.map((p) => (
            <Card key={p.id} platform={p} text={text} probe={probeFor(p, data.images)} crops={crops} />
          ))}
        </div>
      </>
    );
  }

  return (
    <section aria-label="Link previews" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-xs font-medium text-[var(--typren-muted-fg)]">Link previews</h3>
        <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={!data && !error}>
          <RefreshCw aria-hidden />
          Refresh
        </Button>
      </div>
      <p className="m-0 text-xs text-[var(--typren-muted-fg)]">
        Read from the live page, with your title and description above. Save and refresh to see a new image.
      </p>
      <Loading ready={!!data || !!error} skeleton={skeleton} className="flex-col">
        <div className="flex w-full flex-col gap-3">{body}</div>
      </Loading>
    </section>
  );
}
