---
"@typren/core": patch
---

`nextAuthAdapter` and `betterAuthAdapter` now return `false` from `authorize()` when the host's session lookup throws synchronously, or when a host `rolesFrom` throws, instead of rejecting.
