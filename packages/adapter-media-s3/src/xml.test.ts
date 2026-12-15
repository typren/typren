import fc from "fast-check";
import { describe, it, expect } from "vitest";
import { decodeXmlEntities, parseListObjectsV2 } from "./xml";

describe("decodeXmlEntities", () => {
  it("decodes named entities", () => {
    expect(decodeXmlEntities("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;")).toBe(`a & b <c> "d" 'e'`);
  });

  it("decodes decimal and hex numeric entities", () => {
    expect(decodeXmlEntities("&#65;&#x42;")).toBe("AB");
  });

  it("leaves an unparseable numeric entity untouched", () => {
    expect(decodeXmlEntities("&#a;")).toBe("&#a;"); // "a" isn't a decimal digit; parseInt(..., 10) is NaN
  });
});

describe("parseListObjectsV2", () => {
  it("throws on a Contents entry missing a required field", () => {
    const xml = "<ListBucketResult><Contents><Key>a.webp</Key></Contents></ListBucketResult>";
    expect(() => parseListObjectsV2(xml)).toThrow(/malformed ListObjectsV2 entry/);
  });
});

describe("properties", () => {
  const escapeXml = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

  it("decodeXmlEntities(escapeXml(s)) returns s for every string", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (s) => decodeXmlEntities(escapeXml(s)) === s));
  });

  // Base64url characters only: the parser reads the continuation token verbatim, without entity decoding.
  const token = fc.stringMatching(/^[A-Za-z0-9_=-]{1,40}$/);
  const entry = fc.record({
    key: fc.string({ minLength: 1, unit: "binary" }),
    size: fc.nat(),
    lastModified: fc.date({ noInvalidDate: true }).map((d) => d.toISOString()),
  });

  it("parseListObjectsV2 recovers every generated key, size and timestamp, plus the token when truncated", () => {
    fc.assert(
      fc.property(fc.array(entry), fc.option(token, { nil: undefined }), (entries, next) => {
        const contents = entries
          .map(
            (e) =>
              `<Contents><Key>${escapeXml(e.key)}</Key><LastModified>${e.lastModified}</LastModified><Size>${e.size}</Size></Contents>`
          )
          .join("");
        const tail = next === undefined ? "<IsTruncated>false</IsTruncated>" : `<IsTruncated>true</IsTruncated><NextContinuationToken>${next}</NextContinuationToken>`;
        const xml = `<?xml version="1.0"?><ListBucketResult><Name>b</Name>${contents}${tail}</ListBucketResult>`;
        expect(parseListObjectsV2(xml)).toEqual({ entries, nextContinuationToken: next });
      })
    );
  });
});
