// @vitest-environment jsdom
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { createNodePurifier } from "./build/node-purifier";
import { assertNoHtml, isUnsafeHtml } from "./no-html";
import type { Catalog } from "./types";

// Every payload here slipped past (or would slip past) a tag/handler denylist: handler names nobody
// listed, entity- or control-character-spelled schemes, and harmless-looking tags that retarget URLs.
const BYPASSES = [
  "<script>alert(1)</script>",
  '<a onclick="evil()">here</a>',
  '<a href="javascript:evil()">terms</a>',
  "<details open ontoggle=alert(1)>",
  '<div oncontentvisibilityautostatechange="alert(1)" style="content-visibility:auto">x</div>',
  "<p onpointerrawupdate=alert(1)>x</p>",
  "<span onwebkitanimationend=alert(1)>x</span>",
  "<span onwebkitanimationstart=alert(1)>x</span>",
  "<button popovertarget=x>x</button><div popover id=x onbeforetoggle=alert(1)>x</div>",
  "<p onbeforetoggle=alert(1)>x</p>",
  "<div onscrollend=alert(1) style=overflow:auto>x</div>",
  '<a href="javascript&colon;alert(1)">x</a>',
  '<a href="java&Tab;script:alert(1)">x</a>',
  '<a href="java\0script:alert(1)">x</a>',
  '<a href="jav&#x09;ascript:alert(1)">x</a>',
  '<a href="&#106;avascript:alert(1)">x</a>',
  '<a href="&#0000106avascript:alert(1)">x</a>',
  '<base href="https://evil.example/">',
  '<form action="https://evil.example/"><input name=q></form>',
  '<button formaction="javascript:alert(1)">go</button>',
  '<a href="data:text/html,<script>alert(1)</script>">x</a>',
  '<a href="/terms" target="_blank">x</a>',
  '<img src=x onerror="alert(1)">',
  "<svg><animate onbegin=alert(1)></svg>",
  "<body onload=alert(1)>x",
  "<remove>x</remove><remove></remove>",
];

const ALLOWED = [
  "Hi {name}, you have {count} messages",
  '<a href="/terms">terms</a>',
  '<a href="https://x.example/path?q=1#top" title="Terms">x</a>',
  '<a href="mailto:help@example.com">mail us</a>',
  '<a href="/go?convenioId=133">continue</a>',
  '<a href="terms.html">terms</a>',
  "<b>bold</b> and <p><ul><li>a list</li></ul></p>",
  "<strong>x</strong> <em>y</em> <i>z</i> <code>a</code> <span>b</span><br><h3>c</h3><ol><li>d</li></ol>",
  "Tom & Jerry, 1 < 2",
];

describe("assertNoHtml", () => {
  it.each(BYPASSES)("rejects %j", (payload) => {
    expect(() => assertNoHtml({ Copy: { Body: payload } })).toThrow(/Copy\.Body/);
  });

  it.each(ALLOWED)("passes allowed copy %j", (value) => {
    expect(() => assertNoHtml({ Copy: { Body: value } })).not.toThrow();
  });

  it("lists every offending dot-path when there are multiple", () => {
    const catalog: Catalog = {
      A: { Bad: "<script>x</script>" },
      B: { Bad: '<img onerror="x()">' },
      C: { Ok: "fine" },
    };
    expect(() => assertNoHtml(catalog, { label: "app/en" })).toThrow(/in app\/en at: A\.Bad, B\.Bad$/);
  });

  it("fails closed without a DOM instead of passing everything through", async () => {
    vi.resetModules();
    vi.stubGlobal("window", undefined);
    try {
      const fresh = await import("./no-html");
      expect(() => fresh.assertNoHtml({ A: "plain" })).toThrow(/no DOM available/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the jsdom purifier for Node applies the same gate", () => {
    const purifier = createNodePurifier();
    expect(createNodePurifier()).toBe(purifier);
    expect(isUnsafeHtml("<p onscrollend=alert(1)>x</p>", purifier)).toBe(true);
    expect(isUnsafeHtml('<a href="/terms">terms</a>', purifier)).toBe(false);
  });
});

describe("properties", () => {
  // Only the allowlist is promised: anything the sanitizer would remove is flagged, and text with no `<`
  // can have nothing removed. Entities in text (`&lt;script&gt;`) stay text, so they are not flagged.
  const casing = (s: string) =>
    fc
      .array(fc.boolean(), { minLength: s.length, maxLength: s.length })
      .map((flags) => [...s].map((c, i) => (flags[i] ? c.toUpperCase() : c)).join(""));
  const space = fc.constantFrom(" ", "\t", "\n", "\r", "\f");
  const spaces = fc.array(space, { minLength: 1, maxLength: 3 }).map((a) => a.join(""));
  const plain = fc.stringMatching(/^[a-zA-Z0-9 .,{}]{0,12}$/);

  it("never flags text without a `<`, including the empty string", () => {
    const text = fc.string({ unit: "binary" }).map((s) => s.replaceAll("<", ""));
    fc.assert(
      fc.property(text, (s) => {
        expect(isUnsafeHtml(s)).toBe(false);
      })
    );
  });

  it("flags a tag outside the allowlist in any casing, with whitespace and attributes", () => {
    const tag = fc
      .constantFrom("script", "img", "iframe", "svg", "style", "object", "embed", "form", "input", "button", "base", "div", "details", "math")
      .chain(casing);
    fc.assert(
      fc.property(plain, tag, spaces, plain, plain, (before, name, ws, attr, after) => {
        expect(isUnsafeHtml(`${before}<${name}${ws}data-x=${attr.replaceAll(" ", "")}>${after}`)).toBe(true);
        expect(isUnsafeHtml(`${before}<${name}>${after}</${name}>`)).toBe(true);
      })
    );
  });

  it("flags an event-handler attribute on an allowed tag, in any casing", () => {
    const handler = fc.stringMatching(/^[a-z]{1,12}$/).chain((n) => casing(`on${n}`));
    fc.assert(
      fc.property(fc.constantFrom("a", "p", "span", "b", "li"), handler, spaces, spaces, (tag, on, ws1, ws2) => {
        expect(isUnsafeHtml(`<${tag}${ws1}${on}${ws2}=${ws2}alert(1)>x</${tag}>`)).toBe(true);
        expect(isUnsafeHtml(`<${tag}${ws1}${on}="alert(1)">x</${tag}>`)).toBe(true);
      })
    );
  });

  it("flags a javascript: href spelled with random casing, entity-encoded letters and embedded whitespace", () => {
    const letter = (c: string) =>
      fc.oneof(
        casing(c),
        fc.constant(`&#${c.charCodeAt(0)};`),
        fc.constant(`&#x${c.charCodeAt(0).toString(16)};`),
        fc.constant(`&#x${c.charCodeAt(0).toString(16).toUpperCase()}`),
        fc.constant(`&#00${c.charCodeAt(0)};`)
      );
    const gap = fc.constantFrom("", "", "&Tab;", "&NewLine;", "&#9;", "&#x0A;", "\t", "\n", "\r");
    const scheme = fc
      .tuple(...[..."javascript"].map((c) => fc.tuple(letter(c), gap)))
      .map((parts) => parts.map(([l, g]) => l + g).join(""));
    const colon = fc.constantFrom(":", "&colon;", "&#58;", "&#x3a;");
    fc.assert(
      fc.property(scheme, colon, plain, (s, c, payload) => {
        expect(isUnsafeHtml(`<a href="${s}${c}${payload}">x</a>`)).toBe(true);
      })
    );
  });
});
