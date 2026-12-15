import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fromYaml, toYaml } from "./yaml";

describe("properties", () => {
  // `__proto__` is excluded as a key: a generated plain object cannot hold it as an own key.
  const key = fc.string({ minLength: 1 }).filter((k) => k !== "__proto__");
  // Finite doubles without -0, which YAML has no distinct round-trip for.
  const num = fc.double({ noNaN: true, noDefaultInfinity: true }).map((n) => (Object.is(n, -0) ? 0 : n));
  const yamlValue = fc.letrec((tie) => ({
    value: fc.oneof(
      { maxDepth: 3 },
      fc.string({ unit: "grapheme" }),
      fc.constantFrom("", "---", "a: b", "# c", "'q'", "multi\nline", "trailing\n", "trailing\n\n", " pad ", "2001-01-01", "null", "true", "é日本😀"),
      num,
      fc.boolean(),
      fc.array(tie("value"), { maxLength: 4 }),
      fc.dictionary(key, tie("value"), { maxKeys: 4 })
    ),
  })).value;

  it("fromYaml(toYaml(v)) returns v for every JSON-shaped value", () => {
    fc.assert(
      fc.property(yamlValue, (v) => {
        expect(fromYaml(toYaml(v))).toEqual({ ok: true, value: v });
      })
    );
  });

  it("fromYaml never throws on arbitrary text", () => {
    fc.assert(fc.property(fc.string(), (s) => typeof fromYaml(s).ok === "boolean"));
  });
});
