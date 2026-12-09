import { jwkThumbprint } from "../sign";

/** A P-256 key in the TYPREN_SIGNING_KEY format generateSigningKey wrote before 0.5.0, for the ES256 rotation path. */
export async function generateEcSigningKey(): Promise<{ kid: string; publicJwk: JsonWebKey; secret: string }> {
  const { subtle } = globalThis.crypto;
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const privateJwk = await subtle.exportKey("jwk", pair.privateKey);
  const { kty, crv, x, y } = privateJwk;
  const publicJwk: JsonWebKey = { kty, crv, x, y };
  const kid = await jwkThumbprint(publicJwk);
  const secret = Buffer.from(JSON.stringify({ ...privateJwk, kid })).toString("base64url");
  return { kid, publicJwk, secret };
}
