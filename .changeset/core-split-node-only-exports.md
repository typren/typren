---
"@typren/core": minor
"typren": minor
---

Take sharp, jsdom, dompurify and `node:child_process` out of the `@typren/core` root entry, so a Cloudflare Workers site that imports `@typren/core` and `@typren/core/seo` bundles none of them. The Node-only exports moved to subpaths: `@typren/core/media` (`processUpload`, `handleMediaUpload`, `MAX_UPLOAD_BYTES`, `createFsMediaAdapter`), `@typren/core/git` (`createGitRepo`, `explainGitError`) and `@typren/core/local` (`createLocalSiteConfig`, `rewriteSiteFiles`, `studioSiteConfig`, `loadStudio`, `loadStudioProps`, `previewBase`, `sectionRouteUrl`, `siteTrailingSlash`). `CmsConfig` gains an optional `processUpload`, which `uploadMedia` now requires instead of importing it lazily; `handleMediaUpload` and `createLocalSiteConfig` supply it. `GitError`, `GIT_NO_BRANCH` and `commitOrRestore` stay on the root.
