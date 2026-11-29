import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SocialPreview } from "@typren/core/api/client";
import { SocialPreviewPanel } from "./social-preview";

afterEach(cleanup);

const probe = (over: Record<string, unknown> = {}) => ({
  url: "https://site.test/og.png",
  src: "https://site.test/og.png",
  type: "png",
  bytes: 120_000,
  width: 1200,
  height: 630,
  ...over,
});
const data = (over: Partial<SocialPreview> = {}): SocialPreview => ({
  pageUrl: "https://www.site.test/about",
  meta: { ogTitle: "Fetched title", ogDescription: "Fetched description", ogSiteName: "Site" },
  images: { og: probe(), twitter: probe({ url: "https://site.test/t.png", src: "https://site.test/t.png", height: 600 }) },
  ...over,
});

const mount = (load: (slug: string) => Promise<SocialPreview>, title = "", description = "") =>
  render(<SocialPreviewPanel slug="about" load={load} title={title} description={description} />);

describe("SocialPreviewPanel", () => {
  it("shows a loading state, then one captioned figure per platform", async () => {
    let resolve!: (d: SocialPreview) => void;
    mount(() => new Promise((r) => (resolve = r)));
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    resolve(data());
    const figures = await screen.findAllByRole("figure");
    expect(figures).toHaveLength(8);
    expect(figures.map((f) => f.querySelector("figcaption span")!.textContent)).toEqual([
      "LinkedIn feed",
      "X large card",
      "Facebook",
      "Slack unfurl",
      "Discord embed",
      "iMessage",
      "WhatsApp, large preview",
      "WhatsApp, small thumbnail",
    ]);
    expect(screen.getByText("No problems found with the share images.")).toBeTruthy();
    expect(screen.getAllByText(/1200 by 630, PNG, 120 KB/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("From www.site.test".replace("www.", "")).length).toBe(1);
  });

  it("prefers the form's title and description over the fetched ones, and falls back to them", async () => {
    const load = vi.fn(async () => data());
    mount(load, "Typed title", "Typed description");
    await screen.findAllByRole("figure");
    expect(screen.getAllByText("Typed title").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Typed description").length).toBeGreaterThan(0);
    expect(screen.queryByText("Fetched title")).toBeNull();
    cleanup();
    mount(load);
    await screen.findAllByRole("figure");
    expect(screen.getAllByText("Fetched title").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Fetched description").length).toBeGreaterThan(0);
  });

  it("prints the public host from og:url, not the preview's", async () => {
    mount(async () => data({ pageUrl: "http://127.0.0.1:4401/about", meta: { ogTitle: "T", ogUrl: "https://www.public.test/about" } }));
    await screen.findAllByRole("figure");
    expect(screen.getAllByText("public.test").length).toBeGreaterThan(0);
    expect(screen.queryByText("127.0.0.1")).toBeNull();
  });

  it("falls back to the page title and meta description when there is no Open Graph text", async () => {
    mount(async () => data({ meta: { title: "Doc title", description: "Meta desc" } }));
    await screen.findAllByRole("figure");
    expect(screen.getAllByText("Doc title").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Meta desc").length).toBeGreaterThan(0);
  });

  it("points X at its own image and falls back to the Open Graph one", async () => {
    mount(async () => data({ images: { og: probe() } }));
    const x = (await screen.findAllByRole("figure"))[1]!;
    expect(x.querySelector("img")!.getAttribute("src")).toBe("https://site.test/og.png");
    // 1.91:1 on a 2:1 card.
    expect(within(x).getByText(/shows 2:1/)).toBeTruthy();
  });

  it("states problems as text, per card and in a summary", async () => {
    mount(async () => data({ images: { og: probe({ type: "webp", bytes: 400_000 }) } }));
    await screen.findAllByRole("figure");
    expect(screen.getByText("Things to fix")).toBeTruthy();
    expect(screen.getByText("WebP image").parentElement!.textContent).toContain("LinkedIn feed, Facebook");
    expect(screen.getByText("Image is heavy").parentElement!.textContent).toContain("WhatsApp, large preview, WhatsApp, small thumbnail");
    expect(screen.getAllByText(/handles WebP badly/)).toHaveLength(2);
  });

  it("shows a placeholder and the problem when there is no image or it failed", async () => {
    mount(async () => data({ images: { og: probe({ error: "The image answered 404." }) } }));
    await screen.findAllByRole("figure");
    expect(screen.getAllByText("The image answered 404.").length).toBe(8);
    expect(screen.queryByRole("link", { name: /Open image/ })).toBeNull();
    expect(document.querySelector("img")).toBeNull();
    cleanup();
    mount(async () => data({ images: {} }));
    await screen.findAllByRole("figure");
    expect(screen.getAllByText(/No share image is set/)).toHaveLength(8);
    expect(screen.getByText("No share image")).toBeTruthy();
  });

  it("links each image, opening in a new tab", async () => {
    mount(async () => data());
    await screen.findAllByRole("figure");
    const link = screen.getByRole("link", { name: "Open image for X large card, opens in a new tab" });
    expect(link.getAttribute("href")).toBe("https://site.test/t.png");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("draws the crop and safe zone overlays, hidden from assistive tech, when the switch is on", async () => {
    const user = userEvent.setup();
    mount(async () => data());
    await screen.findAllByRole("figure");
    expect(document.querySelector("[data-overlay]")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Show crops and safe zones" }));
    const crops = document.querySelectorAll("[data-overlay=crop]");
    expect(crops).toHaveLength(8);
    expect(document.querySelectorAll("[data-overlay=safe]")).toHaveLength(8);
    expect([...crops].every((c) => c.getAttribute("aria-hidden") === "true")).toBe(true);
    // The 1.91:1 image in a 1.91:1 frame is shown whole; the square crop keeps its middle.
    const square = crops[7] as HTMLElement;
    expect(square.style.width).toMatch(/^52\.\d+%$/);
    await user.click(screen.getByRole("checkbox", { name: "Show crops and safe zones" }));
    expect(document.querySelector("[data-overlay]")).toBeNull();
  });

  it("says why a load failed in an alert, and Refresh tries again", async () => {
    const user = userEvent.setup();
    const load = vi.fn<(s: string) => Promise<SocialPreview>>().mockRejectedValueOnce(new Error("Couldn't read the page.")).mockResolvedValueOnce(data());
    mount(load);
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't read the page.");
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findAllByRole("figure");
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledWith("about");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("describes a non-Error rejection and ignores a stale response", async () => {
    const user = userEvent.setup();
    let first!: (d: SocialPreview) => void;
    const load = vi
      .fn<(s: string) => Promise<SocialPreview>>()
      .mockImplementationOnce(() => new Promise((r) => (first = r)))
      .mockRejectedValueOnce("nope");
    mount(load);
    // Refresh is disabled while loading, so a second load comes from a remount-free re-run.
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    mount(load);
    expect((await screen.findByRole("alert")).textContent).toBe("nope");
    first(data());
    await waitFor(() => expect(screen.queryAllByRole("figure")).toHaveLength(0));
    expect(user).toBeTruthy();
  });
});
