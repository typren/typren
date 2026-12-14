---
"@typren/locale": patch
---

`isUnsafeHtml("")` now returns `false`, so `assertNoHtml` accepts empty catalog strings. `merge` with `allowRemove` applies removals before changes, so a key that turns from a string into a group keeps its new children.
