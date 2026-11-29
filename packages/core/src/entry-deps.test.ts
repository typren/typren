import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The build is unbundled (one dist file per src file), so this src import graph
// is the dist graph a Workers bundler walks from each edge-safe entry.
const SRC = path.dirname(new URL(import.meta.url).pathname);
const HEAVY = new Set(["sharp", "jsdom", "dompurify", "node:child_process"]);
// Type-only statements are erased by the build, so they are skipped.
const IMPORT_RE = /(?:^|[\s;])(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

function resolveRel(from: string, spec: string): string | undefined {
  const base = path.resolve(path.dirname(from), spec);
  return [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
}

/** The import chain from `entry` to the first heavy module, if one is reachable. */
function heavyChain(entry: string): string[] | undefined {
  const seen = new Set<string>();
  const walk = (file: string, chain: string[]): string[] | undefined => {
    if (seen.has(file)) return undefined;
    seen.add(file);
    // Comments are stripped so prose like "can import ... from" never reads as a statement.
    const text = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of text.matchAll(IMPORT_RE)) {
      const spec = (m[1] ?? m[2])!;
      if (HEAVY.has(spec)) return [...chain, path.relative(SRC, file), spec];
      if (!spec.startsWith(".")) continue;
      const next = resolveRel(file, spec);
      const found = next && walk(next, [...chain, path.relative(SRC, file)]);
      if (found) return found;
    }
    return undefined;
  };
  return walk(path.join(SRC, entry), []);
}

describe("edge-safe entries", () => {
  for (const entry of ["index.ts", "seo/index.ts", "i18n.ts", "proxy.ts", "static-host.ts"]) {
    it(`${entry} reaches no sharp, jsdom, dompurify or child_process`, () => {
      const chain = heavyChain(entry);
      expect(chain && chain.join(" -> ")).toBeUndefined();
    });
  }

  it("the walker finds sharp from media.ts", () => {
    expect(heavyChain("media.ts")?.at(-1)).toBe("sharp");
  });
});
