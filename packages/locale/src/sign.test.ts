import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  generateSigningKey,
  jwkThumbprint,
  manifestSigningInput,
  parseSigningKey,
  parseTrustedKeys,
  signManifest,
  verifyManifestSignature,
} from "./sign";
import type { Manifest, TrustedKey } from "./types";
import { generateEcSigningKey } from "./__fixtures__/ec-signing-key";

const base: Manifest = {
  v: 1,
  buildVersion: "v1",
  sequence: 5,
  issuedAt: "2030-01-01T00:00:00.000Z",
  expiresAt: "2030-02-01T00:00:00.000Z",
  apps: { demo: { en: { hash: "aaa", deltas: { old: "bbb" } } } },
};

async function setup(generate: typeof generateSigningKey | typeof generateEcSigningKey = generateSigningKey) {
  const { kid, publicJwk, secret } = await generate();
  const key = parseSigningKey(secret);
  const trusted: TrustedKey[] = [{ kid, jwk: publicJwk }];
  return { kid, publicJwk, secret, key, trusted, signed: await signManifest(base, key) };
}

const b64u = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("signing keys", () => {
  it("round-trips the secret and the kid is the JWK thumbprint", async () => {
    const { kid, publicJwk, key } = await setup();
    expect(key.kid).toBe(kid);
    expect(await jwkThumbprint(publicJwk)).toBe(kid);
    expect(publicJwk).toEqual({ kty: "AKP", alg: "ML-DSA-65", pub: expect.any(String) });
    expect(key.privateJwk).toEqual({ ...publicJwk, priv: expect.any(String) });
  });

  it("still parses and thumbprints a pre-0.5.0 EC secret", async () => {
    const { kid, publicJwk, key } = await setup(generateEcSigningKey);
    expect(key.kid).toBe(kid);
    expect(await jwkThumbprint(publicJwk)).toBe(kid);
    expect((key.privateJwk as JsonWebKey).d).toBeTruthy();
  });

  it("rejects an ML-DSA secret whose seed is malformed or does not derive its pub", async () => {
    const { secret } = await setup();
    const decoded = JSON.parse(Buffer.from(secret, "base64url").toString());
    const other = JSON.parse(Buffer.from((await generateSigningKey()).secret, "base64url").toString());
    const variant = (over: object) => b64u(JSON.stringify({ ...decoded, ...over }));
    for (const input of [variant({ priv: "AAAA" }), variant({ priv: "***" }), variant({ priv: undefined }), variant({ pub: other.pub }), variant({ alg: "ML-DSA-44" })]) {
      expect(() => parseSigningKey(input)).toThrow(/not a valid signing key/);
    }
  });

  it("rejects garbage, wrong curve and missing d without echoing the input", async () => {
    const { key } = await setup();
    const jwk = (over: object) => b64u(JSON.stringify({ kty: "EC", crv: "P-256", kid: "k", d: "d", x: "x", y: "y", ...over }));
    const inputs = ["not-a-key-SECRET!!", b64u("not json SECRET"), jwk({ crv: "P-384" }), jwk({ d: undefined }), b64u("null")];
    for (const input of inputs) {
      expect(() => parseSigningKey(input)).toThrow(/not a valid signing key/);
      try {
        parseSigningKey(input);
      } catch (error) {
        expect((error as Error).message).not.toContain(input);
      }
    }
    expect(key.kid).toBeTruthy();
  });
});

describe("parseSigningKey paste tolerance", () => {
  it("strips a TYPREN_SIGNING_KEY= prefix, whitespace and quotes", async () => {
    const { secret, kid } = await setup();
    for (const v of [`TYPREN_SIGNING_KEY=${secret}`, `  TYPREN_SIGNING_KEY = "${secret}"\n`, `'${secret}'`]) {
      expect(parseSigningKey(v).kid).toBe(kid);
    }
  });
});

describe("undefined members", () => {
  it("a signed manifest with an undefined field still verifies after a JSON round trip", async () => {
    const { key, trusted } = await setup();
    const signed = await signManifest({ ...base, buildVersion: undefined } as unknown as Manifest, key);
    expect(await verifyManifestSignature(JSON.parse(JSON.stringify(signed)), trusted)).toEqual({ ok: true });
  });
});

describe("parseTrustedKeys", () => {
  const jwk = { kty: "EC", crv: "P-256", x: "x", y: "y" };
  const akp = { kty: "AKP", alg: "ML-DSA-65", pub: "p" };
  it("accepts jwk and spki entries and returns a fresh array", () => {
    const input = [{ kid: "a", jwk }, { kid: "b", spki: "AAAA" }, { kid: "c", jwk: akp }];
    const out = parseTrustedKeys(input);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it("rejects a private jwk and strips extra members", () => {
    expect(() => parseTrustedKeys([{ kid: "a", jwk: { ...jwk, d: "secret" } }])).toThrow(/PRIVATE key/);
    expect(() => parseTrustedKeys([{ kid: "leaky-kid", jwk: { ...jwk, d: "secret" } }])).toThrow(/^(?!.*leaky-kid)/);
    expect(parseTrustedKeys([{ kid: "a", jwk: { ...jwk, ext: true } }])[0]).toEqual({ kid: "a", jwk });
    expect(() => parseTrustedKeys([{ kid: "a", jwk: { ...akp, priv: "secret" } }])).toThrow(/PRIVATE key/);
    expect(parseTrustedKeys([{ kid: "a", jwk: { ...akp, ext: true } }])[0]).toEqual({ kid: "a", jwk: akp });
  });

  it.each([
    ["non-array", {}],
    ["empty", []],
    ["duplicate kid", [{ kid: "a", spki: "x" }, { kid: "a", spki: "y" }]],
    ["no kid", [{ jwk }]],
    ["no key material", [{ kid: "a" }]],
    ["wrong curve", [{ kid: "a", jwk: { ...jwk, crv: "P-384" } }]],
    ["other ML-DSA level", [{ kid: "a", jwk: { kty: "AKP", alg: "ML-DSA-44", pub: "p" } }]],
    ["ML-DSA without pub", [{ kid: "a", jwk: { kty: "AKP", alg: "ML-DSA-65" } }]],
    ["null entry", [null]],
  ])("rejects %s", (_name, value) => {
    expect(() => parseTrustedKeys(value)).toThrow(/publicKeys must be a non-empty array/);
  });
});

describe("manifestSigningInput", () => {
  it("is independent of key order and excludes the signature", () => {
    const shuffled = { apps: base.apps, expiresAt: base.expiresAt, issuedAt: base.issuedAt, sequence: base.sequence, buildVersion: "v1", v: 1 } as Manifest;
    const withSig = { ...base, signature: { kid: "k", alg: "ES256", sig: "s" } } as Manifest;
    expect(manifestSigningInput(shuffled)).toEqual(manifestSigningInput(base));
    expect(manifestSigningInput(withSig)).toEqual(manifestSigningInput(base));
  });

  it("covers an own __proto__ key and arrays", () => {
    const evil = JSON.parse('{"v":1,"buildVersion":"v1","apps":{"__proto__":{"x":1}}}') as Manifest;
    const plain = { v: 1, buildVersion: "v1", apps: {} } as Manifest;
    expect(manifestSigningInput(evil)).not.toEqual(manifestSigningInput(plain));
    const arr = { ...base, list: [1, "a"] } as unknown as Manifest;
    expect(new TextDecoder().decode(manifestSigningInput(arr))).toContain('"list":[1,"a"]');
  });
});

describe("signManifest / verifyManifestSignature", () => {
  it("verifies with a jwk key, does not mutate the input, and replaces an old signature", async () => {
    const { key, trusted, signed } = await setup();
    expect(base.signature).toBeUndefined();
    expect(signed.signature?.alg).toBe("ML-DSA-65");
    expect(await verifyManifestSignature(signed, trusted)).toEqual({ ok: true });
    const resigned = await signManifest(signed, key);
    expect(await verifyManifestSignature(resigned, trusted)).toEqual({ ok: true });
  });

  it("signs and verifies ES256 with a pre-0.5.0 EC key", async () => {
    const { trusted, signed } = await setup(generateEcSigningKey);
    expect(signed.signature?.alg).toBe("ES256");
    expect(await verifyManifestSignature(signed, trusted)).toEqual({ ok: true });
  });

  it("lets the trusted key's type pin the alg, so neither alg verifies under the other's key", async () => {
    const pq = await setup();
    const ec = await setup(generateEcSigningKey);
    const both = [...pq.trusted, ...ec.trusted];
    expect(await verifyManifestSignature(pq.signed, both)).toEqual({ ok: true });
    expect(await verifyManifestSignature(ec.signed, both)).toEqual({ ok: true });
    const relabel = (m: Manifest, kid: string, alg: string) => ({ ...m, signature: { ...m.signature!, kid, alg } }) as Manifest;
    expect(await verifyManifestSignature(relabel(ec.signed, pq.kid, "ES256"), both)).toEqual({ ok: false, reason: "alg does not match key" });
    expect(await verifyManifestSignature(relabel(ec.signed, pq.kid, "ML-DSA-65"), both)).toEqual({ ok: false, reason: "malformed signature" });
    expect(await verifyManifestSignature(relabel(pq.signed, ec.kid, "ML-DSA-65"), both)).toEqual({ ok: false, reason: "alg does not match key" });
    expect(await verifyManifestSignature(relabel(pq.signed, ec.kid, "ES256"), both)).toEqual({ ok: false, reason: "malformed signature" });
  });

  it("verifies with the same key as spki (base64 and base64url)", async () => {
    const { publicJwk, kid, signed } = await setup(generateEcSigningKey);
    const pub = await crypto.subtle.importKey("jwk", publicJwk as JsonWebKey, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
    const der = new Uint8Array(await crypto.subtle.exportKey("spki", pub));
    const std = btoa(String.fromCharCode(...der));
    expect(await verifyManifestSignature(signed, [{ kid, spki: std }])).toEqual({ ok: true });
    expect(await verifyManifestSignature(signed, [{ kid, spki: std.replace(/\+/g, "-").replace(/\//g, "_") }])).toEqual({ ok: true });
  });

  it("reports each reason", async () => {
    const { kid, trusted, signed } = await setup();
    const reason = async (m: unknown, t: readonly TrustedKey[] = trusted) => {
      const r = await verifyManifestSignature(m as Manifest, t);
      return r.ok ? "ok" : r.reason;
    };
    const sig = signed.signature!;
    expect(await reason(base)).toBe("unsigned");
    expect(await reason({ ...signed, signature: { ...sig, alg: "none" } })).toBe("unsupported alg");
    for (const bad of [{ sequence: -1 }, { sequence: 1.5 }, { sequence: undefined }, { issuedAt: "nope" }, { expiresAt: undefined }]) {
      expect(await reason({ ...signed, ...bad })).toBe("missing signed fields");
    }
    expect(await reason(signed, [])).toBe(`unknown kid ${kid}`);
    expect(await reason({ ...signed, signature: { ...sig, sig: "AAAA" } })).toBe("malformed signature");
    expect(await reason({ ...signed, signature: { ...sig, sig: "***" } })).toBe("malformed signature");
    expect(await reason({ ...signed, signature: { ...sig, sig: 7 } })).toBe("malformed signature");
    expect(await reason(signed, [{ kid, spki: "AAAA" }])).toBe("alg does not match key");
    expect(await reason(signed, [{ kid, jwk: { kty: "AKP", alg: "ML-DSA-65", pub: "AAAA" } }])).toBe("key import failed");
    expect(await reason(signed, [{ kid, jwk: { kty: "AKP", alg: "ML-DSA-65", pub: "***" } }])).toBe("key import failed");
    const ec = await setup(generateEcSigningKey);
    expect(await reason(ec.signed, [{ kid: ec.kid, spki: "AAAA" }])).toBe("key import failed");
    expect(await reason(ec.signed, [{ kid: ec.kid, jwk: { kty: "EC", crv: "P-256", x: "bad", y: "bad" } }])).toBe("key import failed");
    expect(await reason({ ...signed, buildVersion: "evil" })).toBe("bad signature");
    expect(await reason({ ...signed, sequence: 6 })).toBe("bad signature");
    expect(await reason({ ...signed, expiresAt: "2099-01-01T00:00:00.000Z" })).toBe("bad signature");
    expect(await reason({ ...signed, apps: { demo: { en: { hash: "evil", deltas: { old: "bbb" } } } } })).toBe("bad signature");
    expect(await reason({ ...signed, apps: { demo: { en: { hash: "aaa", deltas: { old: "evil" } } } } })).toBe("bad signature");
  });

  it("never throws", async () => {
    const { trusted } = await setup();
    const r = await verifyManifestSignature({ signature: null, ...base, get sequence(): number { throw new Error("boom"); } } as unknown as Manifest, trusted);
    expect(r.ok).toBe(false);
    const r2 = await verifyManifestSignature({ ...base, signature: { kid: "k", alg: "ES256", sig: "x" }, get sequence(): number { throw new Error("boom"); } } as unknown as Manifest, trusted);
    expect(r2).toEqual({ ok: false, reason: "verify error: boom" });
  });
});

describe("properties", () => {
  // ML-DSA signing is slow, so each property runs few cases.
  const runs = { numRuns: 20 };
  const word = fc.stringMatching(/^[a-z0-9]{1,8}$/);
  const manifest: fc.Arbitrary<Manifest> = fc.record({
    v: fc.constant(1 as const),
    buildVersion: fc.string(),
    sequence: fc.nat(),
    issuedAt: fc.date({ min: new Date("2000-01-01"), max: new Date("2100-01-01"), noInvalidDate: true }).map((d) => d.toISOString()),
    expiresAt: fc.date({ min: new Date("2000-01-01"), max: new Date("2100-01-01"), noInvalidDate: true }).map((d) => d.toISOString()),
    apps: fc.dictionary(
      word,
      fc.dictionary(word, fc.record({ hash: fc.string({ minLength: 1 }), deltas: fc.option(fc.dictionary(word, fc.string()), { nil: undefined }) }), { minKeys: 1 }),
      { minKeys: 1 }
    ),
  });
  const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
  const text = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  it("verifies any signed manifest, whatever its key insertion order", async () => {
    const { key, trusted } = await setup();
    await fc.assert(
      fc.asyncProperty(manifest, async (m) => {
        const signed = await signManifest(m, key);
        expect(await verifyManifestSignature(signed, trusted)).toEqual({ ok: true });
        const reordered = Object.fromEntries(Object.entries(signed).reverse()) as Manifest;
        expect(await verifyManifestSignature(reordered, trusted)).toEqual({ ok: true });
      }),
      runs
    );
  });

  it("rejects a signature with any one byte changed", async () => {
    const { key, trusted } = await setup();
    await fc.assert(
      fc.asyncProperty(manifest, fc.nat(), fc.integer({ min: 1, max: 255 }), async (m, at, mask) => {
        const signed = await signManifest(m, key);
        const sig = bytes(signed.signature!.sig);
        sig[at % sig.length] ^= mask;
        const forged = { ...signed, signature: { ...signed.signature!, sig: text(sig) } };
        expect((await verifyManifestSignature(forged, trusted)).ok).toBe(false);
      }),
      runs
    );
  });

  it("rejects a manifest whose signed payload changed in any field", async () => {
    const { key, trusted } = await setup();
    await fc.assert(
      fc.asyncProperty(manifest, fc.string({ minLength: 1 }), fc.constantFrom("buildVersion", "sequence", "expiresAt", "hash"), async (m, extra, field) => {
        const signed = await signManifest(m, key);
        const tampered: Manifest = { ...signed };
        if (field === "buildVersion") tampered.buildVersion += extra;
        else if (field === "sequence") tampered.sequence = signed.sequence! + 1;
        else if (field === "expiresAt") tampered.expiresAt = new Date(Date.parse(signed.expiresAt!) + 1000).toISOString();
        else {
          const [app, langs] = Object.entries(signed.apps)[0];
          const [lang, entry] = Object.entries(langs)[0];
          tampered.apps = { ...signed.apps, [app]: { ...langs, [lang]: { ...entry, hash: entry.hash + extra } } };
        }
        expect((await verifyManifestSignature(tampered, trusted)).ok).toBe(false);
      }),
      runs
    );
  });
});
