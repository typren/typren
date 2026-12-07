---
"@typren/locale": minor
---

Sign manifests with post-quantum ML-DSA-65 (FIPS 204) by default. `keys init`, `keys rotate` and `generateSigningKey()` now make ML-DSA-65 keys, published as JOSE `AKP` JWKs (`{ kty: "AKP", alg: "ML-DSA-65", pub }`). Each trusted key's type decides the accepted `alg`, so a manifest cannot downgrade itself by relabelling its signature.

Existing EC P-256 keys keep signing and verifying as ES256. To migrate a channel: upgrade `@typren/locale` in the app and CI, run `typren-locale keys rotate`, deploy apps with the new `publicKeys`, switch the `TYPREN_SIGNING_KEY` secret to the new key, then remove the EC key from `publicKeys` in a later release. Signatures grow to 3309 bytes and public keys to about 2.6 KB of base64url. See "Moving to post-quantum keys" in docs/locale.md.
