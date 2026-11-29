---
package: "@typren/core"
version: "0.8.0"
title: "Node-only exports moved to subpaths; uploads need processUpload"
detect:
  - pattern: "(processUpload|handleMediaUpload|MAX_UPLOAD_BYTES|createFsMediaAdapter|createGitRepo|explainGitError|createLocalSiteConfig|rewriteSiteFiles|studioSiteConfig|loadStudioProps|loadStudio|previewBase|sectionRouteUrl|siteTrailingSlash)[^;]*from \"@typren/core\""
    glob: "**/*.{ts,tsx,js,jsx,mjs}"
    hint: "Moved off the root entry: media names to `@typren/core/media`, git names to `@typren/core/git`, local-site and studio-site names to `@typren/core/local`."
---
## What changed

The `@typren/core` root entry no longer pulls in `sharp`, `jsdom`,
`dompurify` or `node:child_process`, so a Cloudflare Workers site that imports
`@typren/core` and `@typren/core/seo` bundles none of them. The Node-only
exports moved to subpaths, with no aliases left on the root:

- `@typren/core/media`: `processUpload`, `handleMediaUpload`,
  `MAX_UPLOAD_BYTES`, `createFsMediaAdapter`, `FsMediaAdapterOptions`.
- `@typren/core/git`: `createGitRepo`, `explainGitError`, and the `Git*` types.
- `@typren/core/local`: `createLocalSiteConfig`, `rewriteSiteFiles`,
  `studioSiteConfig`, `loadStudio`, `loadStudioProps`, `previewBase`,
  `sectionRouteUrl`, `siteTrailingSlash`.

`GitError`, `GIT_NO_BRANCH`, `commitOrRestore` and the types stay on the root.

## Uploads

`CmsConfig` has a new optional `processUpload`. `makeActions().uploadMedia` no
longer imports it lazily and throws without it. `handleMediaUpload` and
`createLocalSiteConfig` set it for you, so API hosts and the CLI need no
change. If you call `uploadMedia` yourself, pass it:

```ts
import { processUpload } from "@typren/core/media";

const config = { ...base, mediaAdapter, processUpload };
```
