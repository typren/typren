/**
 * Nested JSON catalog. Leaves are plain strings, which may contain flat
 * single-brace `{var}` placeholders. No arrays, no plurals. Keep the
 * shape flat/simple so a consuming app's own render engine stays in sync
 * with what this package can express.
 */
export interface Catalog {
  [key: string]: string | Catalog;
}

export interface ManifestEntry {
  hash: string;
  /**
   * Prior release hash -> hash the OTA client's additive merge of that release's precomputed delta
   * must produce. Lives in the manifest so a delta file can never vouch for its own content.
   */
  deltas?: Record<string, string>;
}

export interface ManifestSignature {
  /** Matches a TrustedKey.kid the app embeds. */
  kid: string;
  /** "ML-DSA-65" (FIPS 204), or "ES256" (ECDSA P-256 over SHA-256) for keys made before 0.5.0. Must match the trusted key's type. */
  alg: "ML-DSA-65" | "ES256";
  /** base64url of the raw signature: 3309 bytes for ML-DSA-65, the 64-byte r||s (IEEE P1363) for ES256. */
  sig: string;
}

/** ML-DSA-65 public key as a JOSE `AKP` JWK; `pub` is the base64url raw public key. */
export interface MlDsaPublicJwk {
  kty: "AKP";
  alg: "ML-DSA-65";
  pub: string;
}

/** `spki` entries are EC P-256 only. */
export type TrustedKey = { kid: string; jwk: MlDsaPublicJwk | JsonWebKey } | { kid: string; spki: string };

/** Per {app,lang} content hash, published alongside each release. */
export interface Manifest {
  v: 1;
  buildVersion: string;
  /** Monotonic per manifest URL. Optional in the type because the manifest is untrusted input the verifier validates. */
  sequence?: number;
  /** ISO 8601. */
  issuedAt?: string;
  /** ISO 8601. */
  expiresAt?: string;
  apps: {
    [app: string]: {
      [lang: string]: ManifestEntry;
    };
  };
  signature?: ManifestSignature;
}

/** Flat dot-path delta between two catalogs. */
export interface Delta {
  changed: Record<string, string>;
  removed: string[];
}
