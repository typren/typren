---
"@typren/core": minor
---

Root metadata now emits `<meta name="generator" content="Typren">` so tools such as WhatCMS, Wappalyzer and BuiltWith can detect Typren sites. The tag carries no version. Set `generator` on `SeoConfig` to change the content, or to `false` to omit the tag.
