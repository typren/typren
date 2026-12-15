# @typren/core

## 0.10.0

### Minor Changes

- f8b9cd8: Content adapters now refuse more unsafe input, and redirect loops are caught at build time.
  
  - The markdown, GitHub and Notion adapters reject any slug longer than 200 characters.
  - The Notion adapter applies the markdown slug rule (letters, digits, `-`, `/`-separated segments) to `slugProperty` values. A row whose slug breaks the rule is left out of `listSlugs`.
  - `mergeRedirectEntries` throws on a redirect chain that leads back to itself, including one formed across frontmatter and a redirect map.
  
  **Migration:** rename any Notion row whose slug has spaces or characters other than ASCII letters, digits, `-` and `/`, and any page slug over 200 characters. Break any redirect loop the build now reports.

### Patch Changes

- 87fb763: `nextAuthAdapter` and `betterAuthAdapter` now return `false` from `authorize()` when the host's session lookup throws synchronously, or when a host `rolesFrom` throws, instead of rejecting.
- b96361e: Bump runtime dependencies: js-yaml 5.6, jsdom 31.2, @noble/post-quantum 0.8 and fflate 0.8.4.
- 7318eb1: Raise dependency floors: dompurify 3.5.1, jose 6.3.0, next 16.5.0, vue 3.5.47, lucide-react 1.88.0.
- 0adb6be: Saving a markdown page whose body opens with `---` (a thematic break) no longer loses the body or injects stray front-matter keys.

## 0.9.0

### Minor Changes

- f70d428: Root metadata now emits `<meta name="generator" content="Typren">` so tools such as WhatCMS, Wappalyzer and BuiltWith can detect Typren sites. The tag carries no version. Set `generator` on `SeoConfig` to change the content, or to `false` to omit the tag.

### Patch Changes

- a2e818c: Bump runtime dependencies to their latest releases: sharp 0.35.6 (core), lucide-react 1.86.0 and tailwind-merge 3.7.3 (studio).

## 0.8.0

### Minor Changes

- 5945da4: Take sharp, jsdom, dompurify and `node:child_process` out of the `@typren/core` root entry, so a Cloudflare Workers site that imports `@typren/core` and `@typren/core/seo` bundles none of them. The Node-only exports moved to subpaths: `@typren/core/media` (`processUpload`, `handleMediaUpload`, `MAX_UPLOAD_BYTES`, `createFsMediaAdapter`), `@typren/core/git` (`createGitRepo`, `explainGitError`) and `@typren/core/local` (`createLocalSiteConfig`, `rewriteSiteFiles`, `studioSiteConfig`, `loadStudio`, `loadStudioProps`, `previewBase`, `sectionRouteUrl`, `siteTrailingSlash`). `CmsConfig` gains an optional `processUpload`, which `uploadMedia` now requires instead of importing it lazily; `handleMediaUpload` and `createLocalSiteConfig` supply it. `GitError`, `GIT_NO_BRANCH` and `commitOrRestore` stay on the root.

## 0.7.2

### Patch Changes

- 704cbc1: Bump runtime dependencies to their latest releases: dompurify 3.5.0 (core, locale), lucide-react 1.80.0 and tailwind-merge 3.7.1 (studio).

## 0.7.1

### Patch Changes

- 7676d5d: Refresh dependencies within their ranges: `dompurify` 3.4.18 at runtime, and `jsdom` moves to 31 (same Node engines). The workspace now builds and tests against `next` 16.4.6, which fixes GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8 (`use cache` leaks across root params). Sites on `next` 16.2.0 through 16.4.4 should upgrade to 16.4.5 or later.
- a9b8ade: Packages are built with tsdown (Rolldown and Oxc) instead of tsc. The dist layout and exports maps are unchanged and relative specifiers still carry `.js` extensions, so nothing changes for consumers.

## 0.7.0

### Minor Changes

- 3467588: `createTyprenApi` takes `allowOrigin: { origin, token }`: one foreign origin may call the API from a browser, reads included, when it sends `Authorization: Bearer <token>`. It answers that origin's CORS and Private Network Access preflights with its exact origin, never `*`, and refuses the origin outright without the token. A new `studio` option serves `GET /studio`, the studio's initial props, behind the read gate. Both exist for the connected studio (`typren studio`, the default from 0.7).
  
  The studio's initial data and site facts moved into core as `loadStudioProps(config, manifest, slug)` (with `loadStudio`, `studioSiteConfig`, `previewBase`, `sectionRouteUrl`, `siteTrailingSlash` and the `StudioManifest`, `StudioProps` and `StudioSiteProps` types), so the local studio app and the CLI's API server open the studio from one code path.
  
  `FieldFormMedia` gains an optional `upload(file, folder?)`: a host whose API needs credentials uploads through its own client instead of a plain POST to `uploadPath`.
- 68f90fb: Every control (inputs, buttons, selects, accent buttons) draws one even hairline instead of WinUI's darker bottom or top edge. Hover changes the fill and focus adds the ring. `--typren-stroke-control-edge` is removed; override `--typren-elevation*` to restore the old look.
- 7f4aa4b: `typren init` scaffolds `app/sitemap.ts`, `app/robots.ts`, `app/llms.txt/route.ts` and `app/llms-full.txt/route.ts`, wired to the scaffolded `seo.ts`, and sets `homeSlug: "home"` there. A new site serves its crawler surfaces from the first build instead of after hand-wiring. Existing files are never overwritten.
- a4b2d25: `DEFAULT_AI_CRAWLERS` now names the current answer-engine and user-fetch agents: OAI-SearchBot, Claude-SearchBot, Claude-User, Perplexity-User, Applebot-Extended, Meta-ExternalAgent and Amazonbot join the list, and the retired Claude-Web and anthropic-ai user agents leave it. Sites that pass their own `aiCrawlers` are unaffected.
- d3d68f0: `SeoConfig.homeSlug` names the page served at the site root. `buildMetadata` now gives it the canonical `/` instead of `/home`, and `buildSitemap` uses it when its own `homeSlug` option is omitted, so the canonical and the sitemap URL agree.
- 8a400b5: `generateLlmsTxt(store, config)` writes the llms.txt index from the store: the site name, `entityDescription` as the summary, one link per indexable page with its description, and a link to llms-full.txt. Sites no longer have to hand-write and hand-maintain the index.
- 2a00718: New `@typren/core/tags`: consent-gated third-party tags for every Typren site. One tag engine (`createTagEngine`) reads the visitor's consent and decides which tags run, with adapters for Google Tag Manager, GA4, the Meta Pixel and any one-URL vendor script (HubSpot, LinkedIn Insight, …). Google Consent Mode v2 is built in: `consentMode: "regional"` (the default) keeps EU/EEA/UK visitors on strict opt-in and loads Consent Mode tags cookieless elsewhere; `"strict"` waits for opt-in everywhere. `productionHost` and `disabled` keep staging and previews out of production properties. `@typren/core/ui/typren-tags` mounts the tags and exports `useConsent`; `@typren/core/ui/consent-banner` is a default banner themed from the site's `--typren-*` tokens.
- 5d69ee8: `@typren/core/tags` adds `createHubSpotAdapter` (portal tracking script, EU data-centre host, custom behavioral events) and `createLinkedInInsightAdapter` (Insight tag, with site events mapped to LinkedIn conversion IDs).

### Patch Changes

- fc02f87: `generateLlmsFullTxt` leaves out `noindex` pages and the markdown mirror route 404s them, so a page kept out of search no longer reaches AI crawlers through the AIO surfaces. Mirror responses carry `X-Robots-Tag: noindex` so the `.md` copy never competes with the HTML page in search.

## 0.6.0

### Minor Changes

- c1dbf54: Core now carries every flow the v3 studio, its local host and the CLI share, so each front end stays a thin call into `makeActions` and the HTTP API.
  
  Breaking: the admin route is named after the studio. `adminRoute` defaults to `"studio"` (was `"editor"`), the proxy helpers rewrite a renamed route to `/studio/**`, and `typrenBlocksDirectEditorAccess` is now `typrenBlocksDirectStudioAccess`. `currentAdminRoute`, `typrenProxyRewrite` and `previewPathFor` keep their names, and a stored `adminRoute` still wins.
  
  Breaking: `typren init` scaffolds the site side only, because the studio runs beside the site in `typren studio`. The init templates no longer write `next.config.ts` (the admin-route rewrite), `cms-actions.ts` or `app/media/upload/route.ts`, and `typren.config.json` no longer carries `adminRoute`. They add the dev-only studio preview hooks (`getPage()` and `studioPreview` in `cms.config.ts`), the section canvas page, `seo.ts` and `site-style.tsx` instead. `TYPREN_REWRITE_MARKER` is gone.
  
  Breaking: the settings `"admin"` authorization check now carries the `locale` being written, so a per-locale `AuthAdapter` policy holds for settings draft saves and publishes as it already did for content writes. No adapter change is needed, but a policy that keyed off a missing locale will now see one.
  
  Run `typren migrate` and see `docs/migrations/core-0.6.0.md` for the upgrade steps.
  
  What's new:
  
  - **Pages in makeActions.** Reads (`listPages`, `getPage`, `listPageFolders`) and flows (`createPageFrom`, `insertSection`, `updatePageMeta`, `commitPage`, `publishAll`, `push`, `uploadMedia`) behind the usual guards, served over HTTP. A refused flow throws `ActionRefusedError` and answers 422 with a plain-language reason. Pages can nest (`event/1`), start as drafts, and live in kept page folders. `renamePage` keeps folder segments, refuses the home page (`CmsConfig.homeSlug`) and pages with children; `deletePage` refuses the home page and unknown slugs. `duplicatePage` and `createTranslation` require read access to the source.
  - **Git-backed content.** `createGitRepo` and `CmsConfig.git` commit, list outgoing commits and push; `pending()`, `pushPaths()` and `discardPaths()` give per-file review limited to the content roots, a selective push sends one commit per page, and `GitRepo.history`, `pageHistory` and `GET /git/history` read a page's version history. `commitOrRestore` and `CmsConfig.withCommit` commit a write as one change and put the checkout back when the commit fails; a detached HEAD is refused before anything is written, and git failures are explained in plain words (`GitError`, `explainGitError`).
  - **Settings through Review.** `SettingsStore` gains `open`, `discardDraft`, `history` and a validated `writeBootstrap`; `POST /git/push { settings: true }` publishes the settings draft as its own commit. Settings reads return only the editable bootstrap keys. Saved Site Settings feed the SEO layer (`withSiteSettings`, `resolveSeoConfig`).
  - **Site style.** A `--typren-*` style token model (`STYLE_TOKENS`, `styleCss`, `sanitizeStyle`, `STYLE_MAP_DEFAULT`) maps saved tokens onto the site's own custom properties; `@typren/core/ui/typren-style` renders them on the live site. Values that could fetch outside URLs or break the stylesheet are refused.
  - **Navigation.** The site doc's header menu has a contract (`SITE_SLUG`, `NavItem`, `navHrefError`, `assertSafeNav`, `readMenu`, `linksTo`, `unlink`), refuses unsafe links and nesting past eight levels, and stays in step when a page is renamed or deleted.
  - **Library.** `createSliceLibrary` keeps saved sections and page templates, in folders, with conflict-checked updates and renames, committed in a git checkout.
  - **Media.** Optional folder support on `MediaAdapter` (implemented by the fs adapter), moves and renames that rewrite references (`CmsConfig.onMediaMove`), `mediaUsage()`, and `deleteMedia` refusing an asset content still uses unless forced. The fs adapter refuses paths through symlinks, and an unauthorized upload answers 403.
  - **Local sites.** `createLocalSiteConfig` builds the `CmsConfig` for a site on disk, with every commit hook the studio needs.
  - **Section canvas and preview bridge.** `@typren/core/ui/section-canvas` renders one slice, many slices, or a whole page in a persistent page mode (`createCanvas`, `createReactRenderer`), also on static exports, with every posted prop treated as untrusted (`parseSectionQuery`, `parseSectionDocument`). The preview bridge signs messages with the studio's session nonce, draws section outlines inside the page, reports navigation and the site's computed style, applies style live, and stays inert on an unsafe origin.
  - **Theme.** `theme.css` is restructured after WinUI 3's Fluent tokens (text, fills, strokes, layers, a coral accent), with concentric squircle corners, hover and selected surfaces, reveal and grain tokens; the shadcn-named tokens alias onto them, so overrides keep working.
  - **Names.** `slugError` and `nameError` word the slug and media-name rules the same way in every front end.

### Patch Changes

- ac50d55: The published `dist` now imports `./preview-bridge.vanilla.js` with its extension. The build skipped any specifier whose name contained a dot, so the canvas, studio bridge and multi-section canvas modules failed to resolve under strict ESM resolvers.

## 0.5.4

### Patch Changes

- 6da1d23: Raise the runtime dependency floors to js-yaml ^5.5.0 and jose ^6.2.13.
- ddc554b: Declare a Node.js `engines` floor of `^22.23.4 || ^24.22.1 || >=26.12.1`, the releases that fix the 2026-10-21 Node.js security advisory (Brotli decoder out-of-bounds write, TLS hostname check bypasses). Installing on an older Node now prints an engine warning; nothing fails unless the consumer enables `engine-strict`.

## 0.5.3

### Patch Changes

- a30827e: The SVG upload sanitizer now drops any attribute with a `url(` that is not a same-document fragment reference, including an unterminated one that CSS would still resolve externally. Markdown/llms rendering now skips malformed repeating-item props (`columns`, `cards`, `items`, `quotes`, `stats`) instead of throwing, so one bad page no longer breaks `llms-full.txt` or its `.md` route.
- 5dc7a16: `ContentAdapter` gains an optional `draftsWriteThrough` flag, set by the Notion adapter. When it is set, `makeActions` authorizes draft writes (`saveDraft`, `createTranslation`) as `"publish"`, because a draft save on that adapter makes the content live. A role granted only `"saveDraft"` can no longer publish Notion-backed content.
- 121d0c1: `localAuth()` now refuses requests that look forwarded by a proxy or tunnel: a non-loopback `X-Forwarded-For` hop or `X-Forwarded-Host`, or any `Forwarded` or `X-Real-IP` header. It takes a `hasForwardedHeaders` option for non-Next hosts, and `isForwardedRequest(headers)` is exported to implement it. A same-host proxy that rewrites `Host` to loopback used to pass every check and expose the dev editor's writes to the internet. This is a best-effort tripwire; the docs now say `localAuth()` must never sit behind a forwarder.
- 5ea6713: Notion code blocks normalise CR / CRLF line endings, so a bare CR inside a list-nested code block can no longer break out of its list item and fence.
- The markdown adapter refuses to read or write a page or draft file that is a symlink, or whose real directory is outside the content root (or the custom `draftDir`). A symlink added to `content/` through a merged PR could otherwise let any editor read files such as `.env`, or overwrite files the server can write. A locale or drafts directory that is a symlink, even one pointing inside `content/`, is now refused too.
- 5c11512: Write actions now pass the target `slug`, `locale` and `collectionId` to `authorize()`, as reads already did. Collection writes carry their section's `collectionId`, translation actions carry the locale they create or delete, and `createPage`, `renamePage` and `duplicatePage` authorize the destination slug, so a per-collection, per-locale or reserved-slug policy can no longer be bypassed through a write route.

## 0.5.2

### Patch Changes

- 20e0cf5: `typren migrate` resolved the installed `@typren/core`'s `package.json` with `require.resolve(..., { paths: [cwd] })`, which throws `ERR_PACKAGE_PATH_NOT_EXPORTED` because core's `exports` map never listed `./package.json` — crashing `migrate` on every project. It now locates the file by walking `node_modules` directly. `@typren/core`'s `exports` map also now lists `./package.json`, for any other caller relying on Node's own resolution.
- 2272c4b: Fixes for low-severity findings from the security review: `buildRedirects` now refuses a frontmatter alias that would claim "/", a `/.well-known/*` path, a path with a file extension, or a host-declared `reservedPrefixes` entry (another locale or collection), warning and skipping it instead of letting it become a permanent edge redirect; slice-name lookups in the scaffolded `SliceZone`, `collectSliceJsonLd`, and `renderSlicesAsMarkdown`'s override registry now use `Object.hasOwn` so a slice named `constructor`/`toString`/`__proto__` can't resolve an inherited `Object.prototype` member; the API's read authorization now passes `slug`, `collectionId`, and `locale` into `AuthContext` the same way writes pass `slug`, so a per-slug/per-collection `AuthAdapter` policy can actually see what's being read; `GET /pages` and `GET /collections/:id` now send `Cache-Control: no-store` like the other draft-state endpoints; and `validateBootstrap` now rejects a non-boolean `onboarded`, matching what the docs already claimed `PUT /settings/bootstrap` enforced.
- 1aa05a6: `localAuth()` accepts an `isBoundToLoopback` option, so non-Next hosts such as Astro can supply the loopback-bind proof (alongside `getHost` for the Host header) instead of having every write denied. Next hosts need no change. A throw from any check now denies instead of propagating.
- e860046: `handleMediaUpload` no longer echoes a `MediaAdapter.upload()` failure's raw message to the client (it can carry storage paths, bucket names, or other backend detail); it now returns a generic "Upload failed" with the original status code and logs the detail via `console.error`. `processUpload`'s own validation errors (unsupported format, size limit, SVG disabled) are unchanged, since those are deliberately user-facing.
- 7489416: Notion-to-markdown conversion now escapes `|` and a line made entirely of `=` or `-` characters, so plain Notion text can no longer render as a GFM table column, a setext heading underline, or a thematic break it never asked for. Asterisk/underscore thematic breaks were already covered by the existing metacharacter escaping.
- 8f9c06e: SVG upload sanitization now strips `style` attributes and `<style>` elements, and drops any attribute whose value contains an external `url(...)` reference (a `fill`, `filter`, `clip-path`, `mask`, etc. pointing off-document). A same-document fragment reference (`url(#id)`) is kept. Closes a CSS-based tracking/exfiltration vector that survived the existing `<script>`/event-handler/`href` sanitization.

## 0.5.1

### Patch Changes

- e78fa80: `clerkAuthAdapter` now binds org roles to an `organizationId` option, required whenever
  `allowedRoles` or `adminRoles` is set, and only counts a role while that org is the session's
  active org (session token v1 `org_id`/`org_role` and v2 `o.id`/`o.rol` are both read). Before,
  any user who created their own organization was its `org:admin` and passed the role checks. The
  `"admin"` action also has to pass `allowedUserIds`/`allowedEmails`/`allowedRoles` first now.
  This changes the adapter's API; see `docs/migrations/core-0.5.0.md`.
- d8b5925: Bound front-matter writes by node count before dumping. Writes inline every shared object reference, so a ~1 KB editor payload built as a DAG of shared references expanded exponentially and exhausted the server's memory before the 256 KB size cap was checked. Such payloads, and circular ones, now fail fast with a "front matter too large" error; ordinary shared references (a duplicated slice) still save.
- dc12381: `localAuth()` now requires the Next server to be bound to loopback (`next dev -H 127.0.0.1`) and denies every request otherwise. The loopback `Host` check it relied on before is client-controlled, so a LAN client could spoof `Host: localhost` against a dev server listening on all interfaces (Next's default) and write content and media. Update your `dev` script if editor writes start failing in development; see the core 0.5.0 migration note.
- 38ee2d8: `handleMediaUpload` now refuses a cross-origin request with 403 (a cross-site `Sec-Fetch-Site`, or an `Origin` whose host isn't the request's). A multipart POST needs no CORS preflight, so any web page could previously upload to a developer's loopback dev server through a standalone media route. A host serving the editor from another origin passes it as the new optional `allowedOrigins` argument; `createTyprenApi` forwards its own `allowedOrigins`.
- 8db92cc: `nextAuthAdapter` now requires an `isEmailVerified(session)` callback whenever `allowedEmails` is
  set, and only lets the session email satisfy the allowlist when it returns `true`. NextAuth's
  session carries no verified-email signal, so an address from a provider that never verified it
  used to pass. This changes the adapter's API; see `docs/migrations/core-0.5.0.md`.
- bd91499: Fix a stored-XSS path in the Notion block converter: an inline-code run containing a line break ended its paragraph inside the would-be code span, so the rest of the run (for example `<div><img onerror=...></div>`) rendered as live HTML. Line endings inside inline code now collapse to spaces, which is how CommonMark renders them anyway.
- 1d632a0: Fix two stored-XSS paths in the Notion block converter: a nested code block's content lines weren't indented to match their list/quote/to-do container, letting the fence (and a payload like `<img onerror=...>`) break out as a top-level HTML block; and plain Notion text and bookmark/image captions weren't escaped for markdown metacharacters, letting a caption like `a](javascript:...) [b` or literal text `[x](javascript:...)` close its wrapper early and become a live, script-executing link.
- 7183ffa: Security review (group "yaml"): `createMarkdownAdapter` and `createGithubAdapter`
  now serialize front matter through the same safe path their `parse()` already
  used, instead of gray-matter's raw `stringify`.
  
  - Front matter is dumped with YAML anchors/aliases disabled (`noRefs: true`).
    Without it, a page whose slices share a nested object reference (as the
    editor's Duplicate control produces via a shallow copy) serialized to an
    anchor/alias pair that `parseMatter` refuses to read back: a saveDraft or
    Duplicate could make a page permanently unreadable, failing every build and
    listing that parses it.
  - Serializing now enforces the same front-matter size cap `parseMatter`
    enforces on read, by reading the result back with `parseMatter` before
    returning it. Oversized front matter now throws before anything is written,
    instead of writing a file no parser can ever read again.

## 0.5.0

### Minor Changes

- b0aa508: BREAKING: `ContentAdapter` and `ContentStore` are now fully async (issue #29),
  `ContentAdapter.root` was removed from the interface in favor of the exported
  `MarkdownAdapter` type, and the Notion adapter's `spawnSync` bridge is gone in
  favor of a plain `fetch`. See
  [`docs/migrations/core-0.5.0.md`](../docs/migrations/core-0.5.0.md) for the
  fix-up steps, or run `npx typren migrate` once it ships.
  
  Also new: `createGithubAdapter`'s `readInit` option for host-cache-tagged
  content reads, and `@typren/core/github-webhook` for invalidating that cache
  on a GitHub push (issue #29's "git runtime").
- d2c9f03: Add `AuthAdapter` mappings for Better Auth, Supabase, and generic OIDC/JWT
  (covering Okta, Entra ID, Auth0, Keycloak, and Google Workspace SSO), plus a
  `cfAccessAuthAdapter` preset for Cloudflare Access, so hosts can wire SSO,
  passkeys, magic links, and enterprise IdPs without Typren implementing any
  login flow itself.
- 07a5280: Redirects can now carry a per-entry HTTP status (301, the default, or
  302/307/308), closing the gap for migrators from `_redirects`/`vercel.json`
  who expect a temporary (302) or method-preserving permanent (308) redirect
  instead of a hardcoded 301. A `--map` entry sets it with a `status` field
  (`{ "from": "/old", "to": "/new", "status": 302 }`); `@typren/core`'s
  `toRedirectPairs` encodes it as a `"<status> <target>"` prefix on the stored
  value, and `resolveStaticHostRequest`, the CloudFront function, and the
  Cloudflare Worker all decode it the same way (an unrecognized status prefix
  is an invalid entry and fails open, same as any other invalid target).
- e20d2b8: Fix a GitHub-backed site's markdown mirror route listing every page on each
  request instead of checking one slug's existence, bound the concurrent
  fan-out `listPages`/sitemap/llms.txt/redirects open over a site's slugs, give
  `createGithubAdapter` a real optimistic-lock upgrade path
  (`ContentAdapter.writeRaw`/`writeDraftRaw` now take an optional
  `opts.expectedVersion`), and serialize its writes so concurrent per-locale
  deletes can't race each other's cached blob sha.
  
  `createGithubAdapter` also gains `draftBranch`, defaulting to
  `"typren-drafts"`: drafts now live on their own branch by default instead of
  the published branch, created lazily on first draft save. Pass
  `draftBranch: null` to keep the previous single-branch layout. See
  docs/migrations/core-0.5.0.md.
- b95f3cd: SVG uploads are now off by default. Set `allowSvg: true` in `CmsConfig` to accept them, and serve media from a
  separate origin or with `Content-Security-Policy: sandbox` (see docs/site/media-storage.md). Allowed SVGs also
  lose `<style>`, `<image>` and any `href` that is not a same-document `#fragment`. WebP and AVIF uploads are now
  re-encoded like every other raster format, which strips EXIF/GPS metadata and applies the 2000 px cap, and
  `handleMediaUpload` refuses a body whose `Content-Length` is over the limit before buffering it.

### Patch Changes

- 11b4619: Fix several `AuthAdapter` review findings:
  
  - OIDC, Better Auth, and Supabase mappings now omit `email` from the
    resolved `AuthUser` unless the provider reports it verified
    (`email_verified`, `session.user.emailVerified`, `email_confirmed_at`), so
    an unverified or unconfirmed email can never match `allowedEmails`.
  - `oidcAuthAdapter`'s discovery fetch now times out after 5s instead of
    hanging the adapter open, and `jwtVerify` requires `exp`/`sub` claims.
  - Better Auth's `rolesFrom` override normalizes a non-array result to no
    roles instead of leaking a bad shape to callers.
  - The allowlist's email comparison is ASCII-only: an email containing a
    non-ASCII character never matches, closing a locale-dependent lowercasing
    mismatch.
- 3e432fe: Dependency updates: next 16.4.0, dompurify 3.4.17, js-yaml 5.4.3, jsdom 30.1.2 and dev tooling (vitest, eslint,
  typescript-eslint, @types/node, @vitejs/plugin-react, lucide-react).
- 52e172a: Content parsing now refuses JavaScript front matter (`---js` / `---javascript`) in the markdown and GitHub
  adapters, so a content file can never execute code when it is parsed.
- 1130d81: Hardening pass on `typren migrate` and the breaking-change migration gate,
  all bug fixes with no API change:
  
  - `typren migrate` now drops (with a warning) a `--remote` note whose
    package/version isn't validly shaped, strips control characters from a
    remote note's title/body, and caps the remote fetch to 1 MB while
    streaming instead of after buffering the whole response.
  - `@typren/core`'s published package now also carries a `migrations/.min-version`
    file (the oldest migration note it kept); `migrate` reads it and warns
    (exiting non-zero) when a project's `--from` predates it, since older
    notes it may have needed were dropped from this release.
  - The project file walk `migrate` runs to detect matches no longer follows
    symlinks, caps per-file reads at 1 MB, reads each file once regardless of
    how many detect patterns/notes apply to it, and ignores a few more
    generated-output directories (`coverage`, `build`, `.turbo`, `.vercel`,
    `.svelte-kit`, `.output`).
  - Every `execFileSync("git", ...)` call in the CLI (`review`'s git-backed
    checks, and `--pr`'s checkout/commit/push) now runs with `envWithoutGit()`,
    closing the same inherited-`GIT_DIR` hazard `migrate`'s own git calls were
    already guarded against.
  - `bun run check:migrations` is now part of the local `pre-push` gate (it was
    already part of `bun run verify`, so CI already ran it); the gate itself
    now requires a migration note's version to exactly match the version a
    changeset's bump produces (not just any later version), tolerates
    CRLF/unquoted-or-single-quoted changeset frontmatter, and only enforces
    itself against packages whose notes are actually packed into the CLI
    (`@typren/core`; others get an informational note instead of a failure).
- f5ec0c8: Round 2 of the auth/settings/proxy security review:
  
  - `nextAuthAdapter` and `clerkAuthAdapter` now REQUIRE an allowlist
    (`allowedEmails`/`allowedRoles`, or `allowedUserIds` for Clerk) at
    construction, matching `betterAuthAdapter`. Without one, any signed-in user
    was authorized for every content-write action.
  - `clerkAuthAdapter` reads the verified primary email instead of
    `emailAddresses[0]`, so an unverified secondary address can no longer
    satisfy `allowedEmails`.
  - `localAuth` now also requires the request Host to resolve to loopback
    (`localhost`, `127.0.0.1`, `[::1]`, `*.localhost`) in addition to the
    existing `NODE_ENV === "development"` check: a dev server bound to
    `0.0.0.0` (common in containers/VMs) previously exposed its
    unauthenticated file writes to anything on the LAN. The scaffold's
    "Start your dev server" step now says to bind with `next dev -H 127.0.0.1`.
  - `createMarkdownAdapter` rejects a `locales`/`defaultLocale` entry that
    isn't BCP-47-ish shaped at construction: those values become path
    segments, and only membership in the allowlist was checked before, not
    whether the allowlist's own entries were safe.
  - `PUT /settings/bootstrap` now validates the merged bootstrap (known keys
    only, a safe non-reserved `adminRoute`, BCP-47-ish `locales` with
    `defaultLocale` among them, a real `routing` mode) instead of writing
    whatever the patch carried straight through. `validateBootstrap` moves
    from the CLI into `@typren/core` so `typren apply-settings` and this route
    share one rule set.
  - `createSettingsStore` throws when `config.siteId` is set (hosted/
    multi-tenant mode) but no `config.settingsAdapter` is given: the default
    bootstrap adapter is a single process-wide file that would otherwise
    collide across tenants.
  - `typrenBlocksDirectEditorAccess` (new, `@typren/core/proxy`) lets a host
    404 direct `/editor/**` access after renaming `adminRoute`, which
    previously kept serving at the old path indefinitely.
  - Draft, settings, and media-listing GET responses from the HTTP API now set
    `Cache-Control: private, no-store`, and a 500 response no longer echoes
    the thrown error's message (logged server-side instead).
- f5580aa: `createGithubAdapter`'s `listSlugs` now skips files whose names are not valid slugs instead of listing them,
  so one stray file in the content directory no longer breaks every page listing that reads it.
- c6f38fa: Notion block conversion now escapes `<`, `>` and `&` in text, keeps only http(s)/mailto link and image URLs
  (other links keep their text), fences code so its content cannot close the fence, and refuses component
  directive names outside `[A-Za-z0-9_-]`. A Notion page can no longer inject HTML into the rendered markdown.
- 8be319f: The GitHub webhook handler now records a delivery id as processed only after `onChange` succeeds, so GitHub's
  retry of a delivery whose `onChange` failed is processed instead of being dropped as a replay.
- 87ec75b: Front matter now refuses YAML aliases (`*ref`) and blocks over 256 KB, so a content file can no longer
  expand into gigabytes of objects (billion laughs) when it is parsed. Timestamps, merge keys and every other
  value parse exactly as before.
- d054689: Add `typren migrate`: reads the migration notes bundled with the installed
  `@typren/core` (`migrations/`, packed at build time from `docs/migrations/`)
  and checks the project against each one's `detect` patterns, printing
  file:line matches plus the note's Fix/Verify steps. `--remote` additionally
  checks `https://typren.com/migrations/index.json` for notes newer than the
  install, labelled unverified since they aren't pinned by the lockfile.
  
  `@typren/core` ships the `migrations/` directory (now in its package `files`)
  but no notes yet; this is a non-breaking addition and bumps patch.
  
  Also adds the breaking-change migration gate (`bun run check:migrations`,
  wired into `bun run verify`): a changeset whose body starts with `BREAKING:`
  must have a `docs/migrations/<package>-<version>.md` ahead of that package's
  current version, or `verify` fails with the missing file named.

## 0.4.0

### Minor Changes

- 7e13dc1: Add `@typren/core/static-host` (`resolveStaticHostRequest`), covering both
  static-export URL shapes: `trailingSlash: true` (the default) and Next's default
  bare URLs via `{ trailingSlash: false }`. Add host-agnostic redirect sourcing
  (`scanContentStore`, `loadRedirectMap`, `mergeRedirectEntries`,
  `toRedirectPairs`).

## 0.3.3

### Patch Changes

- aa2ebce: Bump runtime dependencies: dompurify 3.4.16, js-yaml 5.4.2, jsdom 30.1.1, sharp 0.35.5.

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- ff519d8: `@typren/core/seo`'s `markdown-route` now imports `next/server.js` instead of
  bare `next/server`. next@16 ships no `exports` map, so subpaths resolve as
  plain file paths — and Node's ESM resolution requires the extension there,
  which is why any Node-resolution consumer (vitest with the dep externalized,
  raw node ESM) importing `@typren/core/seo` hit `Cannot find module
  '.../next/server' — Did you mean to import "next/server.js"?`. Bundler
  consumers (Turbopack, webpack, vite) resolve `next/server.js` identically to
  the old bare specifier, so this is a no-op for them.

## 0.3.0

### Minor Changes

- fdb04a5: `buildSitemap` no longer stamps build time as every page's `lastmod`. A page
  that declares `sitemap.lastModified` in frontmatter (`YYYY-MM-DD` or full ISO
  datetime) has it passed through verbatim; every other page now omits `lastmod`
  entirely. Stamping build time told crawlers the whole site changed on every
  deploy, which teaches them to discount the signal — omission is valid per the
  sitemap protocol and honest. Breaking for anyone relying on the old build-time
  `lastModified` being present on every entry.

### Patch Changes

- 4a519e8: Security and correctness fixes from a repo-wide audit. adapter-cloudfront: the viewer-request function no longer emits protocol-relative redirect Locations (open redirect), preserves query strings on 301s, and emits canonical single-hop KVS targets; `setViewerRequestFunction` merges function associations instead of overwriting every event type. core: the locale router's redirect pathname collapses leading slashes (same open-redirect class), settings fall back to the default locale and detect draft-only versions, `listSlugs` skips non-slug filenames instead of throwing, `filePolicy` wildcard rules no longer apply to identities without an `@`, and the Notion adapter passes its token over stdin instead of child-process argv. cli: shared version read.

## 0.2.2

### Patch Changes

- e7c422f: Update all dependencies to latest, consolidating the open Dependabot PRs (#57–#61): js-yaml 5 (named exports, bundled types), jsdom 30, vitest 5, TypeScript 6 (typescript-eslint does not support TS 7.0 yet), @types/node 26, eslint 10.10 / @eslint/js 10, plus minor and patch bumps across the workspace. Package tsconfigs now declare `"types": ["node"]` explicitly, as TS 6+ no longer auto-includes hoisted @types packages.

## 0.2.1

## 0.2.0

### Minor Changes

- 38548ca: Add `content: "slices"` to `createNotionAdapter`: a Notion page now reads as
  a full typren page record whose `PageContent.slices` come from running the
  page's block tree through `blocksToSegments`/`pageRecordFrom` (prose runs
  become a `"prose"` markdown slice, `::componentName` directives become named
  slices, in document order) — the `content: "blocks"` mode's plumbing, now
  also wired into a real `slices` array instead of only a flattened markdown
  `body`. The host's own slice registry resolves each name at render time; an
  unregistered name is that registry's fallback to handle (unchanged), never
  a throw from this adapter. Read-only for now: `writeRaw`/`writeDraftRaw`
  still only push `properties`, with a loud one-time `typren:` console warning
  (not a silent drop) when a write would have carried slice edits — mirroring
  `content: "blocks"`'s existing body-write warning. Additive; no behavior
  change for `content: "none"` or `"blocks"` collections.
- 5d27c77: Added `buildRedirects(store, opts?)`, a framework-agnostic redirects API driven by page frontmatter: a page declares its own old URLs via `aliases: string[]` instead of every host hand-maintaining a redirect config. Validates absolute paths, rejects an alias that shadows another page's canonical path (including a page aliasing itself), de-duplicates across the whole site, and caps total entries (`maxEntries`, default 1000). Hosts turn the returned `RedirectEntry[]` into whatever their infra wants — Next `redirects()`, a Netlify/Cloudflare `_redirects` file, `vercel.json`, an nginx map, or a CloudFront KeyValueStore (see the new `@typren/adapter-cloudfront`).

### Patch Changes

- a6e618b: Add a Notion-backed `ContentAdapter` (`createNotionAdapter`,
  `createFetchNotionClient`) and let a `CollectionSection` take a pre-built
  `adapter` instead of `dir` for non-filesystem backends. The Notion adapter's
  property mapping is generic (driven entirely by a caller-supplied
  property-type map, no site/entity knowledge); `content: "blocks"` optionally
  reads a page's own block content (paragraphs, headings, lists, tables,
  toggles, ...) as markdown via a new pure block converter
  (`blocksToMarkdown`/`blocksToSegments`/`pageRecordFrom` in `notion-blocks.ts`),
  including a generic `::componentName` directive convention for calling a
  site's own components from inside a Notion page. Block writes are
  read-only for now (a loud `typren:` TODO marks the deferred write-back).
  All additive, no behaviour change for existing markdown-backed collections.

## 0.1.4

### Patch Changes

- 8cfe390: Bump dependencies: sharp 0.35.4, and dev-only updates (@types/node 26, next 16.3.4, @testing-library/react 16.3.3, @types/react-dom 19.2.5). No runtime behaviour change.

## 0.1.3

### Patch Changes

- cc9b5aa: Replace the polynomial dash-trim regex (`/^-+|-+$/g`) with an equivalent linear one in the three slugify sites (store, sections, media). Behavior is unchanged — after the alnum collapse consecutive dashes cannot occur — but hostile input can no longer trigger quadratic backtracking. Closes the three CodeQL alerts.

## 0.1.2

### Patch Changes

- Prepare the `typren` CLI for its first npm release, and align the `typren init` scaffold with what is actually published. The scaffold no longer emits the unpublished `@typren/editor` UI: the editor routes are gone, the content Server Actions now live in `cms-actions.ts`, and the media upload route now lives at `app/media/upload/route.ts`. The CLI gains `--version`, a `typren telemetry on|off` command (inert until a collector endpoint exists, disabled by `DO_NOT_TRACK`, `TYPREN_TELEMETRY=0`, or `CI`), and `typren review` now detects its paths instead of assuming a fixed layout, overridable via a `review` key in `typren.config.json`. CLI packaging is now npm-correct: `@typren/core` is declared as a semver range instead of `workspace:*`, and LICENSE and README ship in the package.
  
  This core release matters for the CLI even though the core API is unchanged: `buildTemplates` lives in `@typren/core/templates/init`, so the CLI must resolve a core version that contains the editor-free scaffold. Publishing the CLI against core 0.1.1 would scaffold imports of the unpublished editor package.

## 0.1.1

### Patch Changes

- Patch sharp to close four high-severity libvips CVEs (CVE-2026-33327,
  CVE-2026-33328, CVE-2026-35590, CVE-2026-35591). The fix shipped in sharp
  0.35.0, which `^0.34.5` could never reach, so this raises the range to
  `^0.35.3`.
  
  sharp 0.35 also folded AVIF detection into its heif decoder, so an AVIF upload
  now reports format `heif` with compression `av1` rather than a dedicated
  `avif` format. The upload guard checks compression alongside format, which
  keeps AVIF passthrough working without silently starting to accept plain HEIC.
  
  Adds a package README, so the npm page describes the package instead of
  showing nothing.
