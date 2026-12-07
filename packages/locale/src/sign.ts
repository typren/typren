import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import type { Manifest, MlDsaPublicJwk, TrustedKey } from "./types";

export const SIGNING_KEY_ENV = "TYPREN_SIGNING_KEY";

/** ML-DSA-65 private key: the public JWK plus `priv`, base64url of the 32-byte FIPS 204 key-generation seed. */
export interface MlDsaPrivateJwk extends MlDsaPublicJwk {
  priv: string;
}

export interface SigningKey {
  kid: string;
  /** ML-DSA-65 for keys made by `generateSigningKey`; EC P-256 for keys made before 0.5.0. */
  privateJwk: MlDsaPrivateJwk | JsonWebKey;
}
export type VerifyManifestResult = { ok: true } | { ok: false; reason: string };

const EC = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;
const ML_DSA = "ML-DSA-65";

/** True for an ML-DSA-65 JWK (JOSE `AKP` key type), whose alg the key pins. */
export function isMlDsaJwk(jwk: unknown): jwk is MlDsaPublicJwk {
  return !!jwk && typeof jwk === "object" && (jwk as MlDsaPublicJwk).kty === "AKP" && (jwk as MlDsaPublicJwk).alg === ML_DSA;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const std = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(std.padEnd(Math.ceil(std.length / 4) * 4, "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function canonical(value: unknown, top: boolean): string {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v, false)).join(",")}]`;
  if (value && typeof value === "object") {
    const parts: string[] = [];
    for (const key of Object.keys(value).sort()) {
      if (top && key === "signature") continue;
      if ((value as Record<string, unknown>)[key] === undefined) continue;
      parts.push(`${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key], false)}`);
    }
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The exact bytes signed and verified: sorted-key JSON of every own field except `signature` and undefined-valued members (as JSON.stringify drops them). Built by concatenation so a `__proto__` key cannot drop out. */
export function manifestSigningInput(manifest: Manifest): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(canonical(manifest, true));
}

/** RFC 7638 thumbprint, base64url: sha256 of {"alg","kty","pub"} for an ML-DSA key, {"crv","kty","x","y"} for EC, in that order with no whitespace. */
export async function jwkThumbprint(jwk: MlDsaPublicJwk | JsonWebKey): Promise<string> {
  const json = isMlDsaJwk(jwk)
    ? `{"alg":${JSON.stringify(jwk.alg)},"kty":${JSON.stringify(jwk.kty)},"pub":${JSON.stringify(jwk.pub)}}`
    : `{"crv":${JSON.stringify(jwk.crv)},"kty":${JSON.stringify(jwk.kty)},"x":${JSON.stringify(jwk.x)},"y":${JSON.stringify(jwk.y)}}`;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(json));
  return toBase64Url(new Uint8Array(digest));
}

/** New ML-DSA-65 key from a random seed. publicJwk is {kty:"AKP",alg:"ML-DSA-65",pub}; secret = base64url(JSON.stringify({...publicJwk, priv, kid})). */
export async function generateSigningKey(): Promise<{ kid: string; publicJwk: MlDsaPublicJwk; secret: string }> {
  const seed = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const publicJwk: MlDsaPublicJwk = { kty: "AKP", alg: ML_DSA, pub: toBase64Url(ml_dsa65.keygen(seed).publicKey) };
  const kid = await jwkThumbprint(publicJwk);
  const secret = toBase64Url(new TextEncoder().encode(JSON.stringify({ ...publicJwk, priv: toBase64Url(seed), kid })));
  return { kid, publicJwk, secret };
}

const ecPublic = ({ kty, crv, x, y }: JsonWebKey): JsonWebKey => ({ kty, crv, x, y });

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Decodes a TYPREN_SIGNING_KEY value (a pasted `TYPREN_SIGNING_KEY=` prefix and surrounding quotes are stripped). Throws Error naming the problem, never including the input. */
export function parseSigningKey(secret: string): SigningKey {
  const bad = new Error(`${SIGNING_KEY_ENV} is not a valid signing key (expected the value printed by \`typren-locale keys init\`)`);
  let jwk: Record<string, unknown>;
  try {
    jwk = JSON.parse(new TextDecoder().decode(fromBase64Url(secret.trim().replace(new RegExp(`^${SIGNING_KEY_ENV}\\s*=\\s*`), "").replace(/^(["'])(.*)\1$/s, "$2").trim())));
  } catch {
    throw bad;
  }
  if (jwk && isMlDsaJwk(jwk) && isStr(jwk.kid) && isStr(jwk.priv)) {
    let seed: Uint8Array;
    try {
      seed = fromBase64Url(jwk.priv);
    } catch {
      throw bad;
    }
    // The secret's own `pub` must be the key its seed derives, or bake's publicKeys check would pass a key that signs differently.
    if (seed.length !== 32 || toBase64Url(ml_dsa65.keygen(seed).publicKey) !== jwk.pub) throw bad;
    return { kid: jwk.kid, privateJwk: { kty: "AKP", alg: ML_DSA, pub: jwk.pub, priv: jwk.priv } };
  }
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !isStr(jwk.kid) || !isStr(jwk.d) || !isStr(jwk.x) || !isStr(jwk.y)) {
    throw bad;
  }
  const { kid, ...privateJwk } = jwk;
  return { kid: kid as string, privateJwk: privateJwk as JsonWebKey };
}

/** Validates an untrusted `publicKeys` value; returns a fresh array. */
export function parseTrustedKeys(value: unknown): TrustedKey[] {
  const err = new Error("publicKeys must be a non-empty array of { kid, jwk } or { kid, spki } entries (unique kids; jwk is an ML-DSA-65 or EC P-256 public key)");
  if (!Array.isArray(value) || value.length === 0) throw err;
  const seen = new Set<string>();
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object" || !isStr(entry.kid) || seen.has(entry.kid)) throw err;
    seen.add(entry.kid);
    const { kid, jwk, spki } = entry as { kid: string; jwk?: JsonWebKey; spki?: unknown };
    if (isStr(spki)) return { kid, spki };
    if (jwk && typeof jwk === "object" && ("d" in jwk || "priv" in jwk)) {
      throw new Error(`publicKeys entry ${index} contains a PRIVATE key; remove it from the config and rotate`);
    }
    if (isMlDsaJwk(jwk) && isStr(jwk.pub)) return { kid, jwk: { kty: jwk.kty, alg: jwk.alg, pub: jwk.pub } };
    if (jwk && typeof jwk === "object" && jwk.kty === "EC" && jwk.crv === "P-256" && isStr(jwk.x) && isStr(jwk.y)) {
      return { kid, jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
    }
    throw err;
  });
}

/** Returns a NEW manifest: input minus any old signature, plus { signature: { kid, alg, sig } }, alg "ML-DSA-65" or, for an EC key, "ES256". */
export async function signManifest(manifest: Manifest, key: SigningKey): Promise<Manifest> {
  const rest = { ...manifest };
  delete rest.signature;
  const input = manifestSigningInput(rest);
  const jwk = key.privateJwk;
  if (isMlDsaJwk(jwk)) {
    const sig = ml_dsa65.sign(input, ml_dsa65.keygen(fromBase64Url((jwk as MlDsaPrivateJwk).priv)).secretKey);
    return { ...rest, signature: { kid: key.kid, alg: ML_DSA, sig: toBase64Url(sig) } };
  }
  const { subtle } = globalThis.crypto;
  const { kty, crv, x, y, d } = jwk;
  const priv = await subtle.importKey("jwk", { kty, crv, x, y, d }, EC, false, ["sign"]);
  const sig = await subtle.sign(SIGN, priv, input);
  return { ...rest, signature: { kid: key.kid, alg: "ES256", sig: toBase64Url(new Uint8Array(sig)) } };
}

/** Never throws. The trusted key's type decides the algorithm, so a signature whose `alg` differs from it is refused: an ML-DSA kid never accepts an ES256 signature. */
export async function verifyManifestSignature(manifest: Manifest, trusted: readonly TrustedKey[]): Promise<VerifyManifestResult> {
  try {
    const signature = manifest.signature;
    if (!signature) return { ok: false, reason: "unsigned" };
    if (signature.alg !== ML_DSA && signature.alg !== "ES256") return { ok: false, reason: "unsupported alg" };
    const { sequence, issuedAt, expiresAt } = manifest;
    if (
      !Number.isSafeInteger(sequence) ||
      (sequence as number) < 0 ||
      typeof issuedAt !== "string" ||
      Number.isNaN(Date.parse(issuedAt)) ||
      typeof expiresAt !== "string" ||
      Number.isNaN(Date.parse(expiresAt))
    ) {
      return { ok: false, reason: "missing signed fields" };
    }
    const key = trusted.find((k) => k.kid === signature.kid);
    if (!key) return { ok: false, reason: `unknown kid ${signature.kid}` };
    const mlDsa = "jwk" in key && isMlDsaJwk(key.jwk);
    if (signature.alg !== (mlDsa ? ML_DSA : "ES256")) return { ok: false, reason: "alg does not match key" };
    let raw: Uint8Array<ArrayBuffer> = new Uint8Array(0);
    try {
      raw = fromBase64Url(signature.sig);
    } catch {
      // length check below reports it
    }
    if (raw.length !== (mlDsa ? ml_dsa65.lengths.signature : 64)) return { ok: false, reason: "malformed signature" };
    if (mlDsa) {
      let pub: Uint8Array;
      try {
        pub = fromBase64Url((key.jwk as MlDsaPublicJwk).pub);
      } catch {
        return { ok: false, reason: "key import failed" };
      }
      if (pub.length !== ml_dsa65.lengths.publicKey) return { ok: false, reason: "key import failed" };
      return ml_dsa65.verify(raw, manifestSigningInput(manifest), pub) ? { ok: true } : { ok: false, reason: "bad signature" };
    }
    const { subtle } = globalThis.crypto;
    let pub: CryptoKey;
    try {
      pub =
        "jwk" in key
          ? await subtle.importKey("jwk", ecPublic(key.jwk as JsonWebKey), EC, false, ["verify"])
          : await subtle.importKey("spki", fromBase64Url(key.spki), EC, false, ["verify"]);
    } catch {
      return { ok: false, reason: "key import failed" };
    }
    const ok = await subtle.verify(SIGN, pub, raw, manifestSigningInput(manifest));
    return ok ? { ok: true } : { ok: false, reason: "bad signature" };
  } catch (error) {
    return { ok: false, reason: `verify error: ${(error as Error).message}` };
  }
}
