---
"@typren/core": minor
"@typren/studio": minor
---

Page settings show how a page looks when shared on eight platforms (LinkedIn, X, Facebook, Slack, Discord, iMessage and two WhatsApp cards), with crop and safe-zone overlays and plain-language image checks. A new "Social image" field saves the page's `ogImage`. `@typren/core` adds `GET /social` to the HTTP API, `client.socialPreview()`, `PageMetaPatch.ogImage`, and `SOCIAL_PLATFORMS`, `readSocialMeta`, `imageInfo` and `socialImageIssues` under `@typren/core/seo`.
