---
"@typren/core": minor
---

Content adapters now refuse more unsafe input, and redirect loops are caught at build time.

- The markdown, GitHub and Notion adapters reject any slug longer than 200 characters.
- The Notion adapter applies the markdown slug rule (letters, digits, `-`, `/`-separated segments) to `slugProperty` values. A row whose slug breaks the rule is left out of `listSlugs`.
- `mergeRedirectEntries` throws on a redirect chain that leads back to itself, including one formed across frontmatter and a redirect map.

**Migration:** rename any Notion row whose slug has spaces or characters other than ASCII letters, digits, `-` and `/`, and any page slug over 200 characters. Break any redirect loop the build now reports.
