import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const srcDir = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src`, import.meta.url));

export default defineConfig({
  // `@typren/core`'s exports map points at dist, because that is the shape every
  // real consumer resolves, including sibling workspace packages under raw Node
  // (the CLI's postbuild smoke test runs `node dist/cli.js`, which resolved the
  // workspace link to TypeScript source and died on extensionless imports).
  // Tests alias back to src so they need no build step first.
  // Order matters: the subpath rule must come first, since a bare-name rule
  // would otherwise swallow `@typren/core/api` too. Subpaths map by directory
  // (`/api` -> `src/api` -> `src/api/index.ts`), which is why this is a prefix
  // rewrite rather than one entry per export.
  resolve: {
    alias: [
      { find: /^@typren\/core\/(.*)$/, replacement: `${srcDir("core")}/$1` },
      { find: /^@typren\/core$/, replacement: `${srcDir("core")}/index.ts` },
    ],
  },
  plugins: [react()],
  test: {
    css: false,
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Building a jsdom window per file was a third of the suite's time, and
    // most .ts tests never touch the DOM. A .ts test that does opts back in
    // with a `// @vitest-environment jsdom` docblock.
    projects: [
      {
        extends: true,
        test: { name: "dom", environment: "jsdom", setupFiles: ["./vitest.dom-setup.ts"], include: ["packages/*/src/**/*.test.tsx", "apps/*/lib/**/*.test.tsx"] },
      },
      {
        extends: true,
        test: { name: "node", environment: "node", include: ["packages/*/src/**/*.test.ts", "apps/*/lib/**/*.test.ts"] },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov", "json-summary"],
      // An app's logic lives in lib/; its app/ routes and components/ are
      // framework glue over it.
      include: ["packages/*/src/**", "apps/*/lib/**"],
      exclude: [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/*.d.ts",
        "**/dist/**",
        // Scaffold source strings, not executed code. `tsc` and vitest never run them.
        "packages/*/src/templates/**",
        // The ported editor UI has no tests yet. Excluded so the ratchet
        // measures tested code; remove this line when its tests land, and
        // re-seed the thresholds then.
        "packages/studio/**",
        // Thin `aws` CLI glue (parse `--output json`, done), exercising it
        // for real needs a live AWS account. The actual logic it's glue for
        // (diff/chunk/ETag-chain, the guard/upsert flow) is fully unit-tested
        // against the same KvsClient/CloudFrontClient interface with fakes;
        // see sync.test.ts and bootstrap.test.ts.
        "packages/adapter-cloudfront/src/aws-cli-clients.ts",
        // Same reasoning, Cloudflare side: thin `wrangler` CLI glue, exercising
        // it for real needs a live Cloudflare account. sync.test.ts covers the
        // actual diff logic against the same KvClient interface with a fake.
        "packages/adapter-cloudflare/src/wrangler-cli.ts",
        // CloudFront Functions: their own *.function.test.ts DOES exercise
        // them (loads the real source and runs its handler), but via `new
        // Function(...)`, not an import, v8 can't attribute coverage back
        // to eval'd code, so it reports 0% despite being tested. Same
        // "genuinely untestable [by this instrumentation]" case as the
        // templates/** line below.
        "packages/adapter-cloudfront/src/redirects.function.js",
        "packages/adapter-cloudfront/src/redirects-bare-url.function.js",
      ],
      thresholds: {
        // Ratchets up as coverage improves, fails a regression below the last
        // seeded value. See package.json's "test:coverage" and the pre-push hook.
        // Floored to one decimal: CI runs on Linux, where a few macOS-only
        // branches go uncovered, so an exact local ratchet fails CI by ~0.02.
        autoUpdate: (n: number) => Math.floor(n * 10) / 10,
        lines: 97.8,
        statements: 96.5,
        functions: 96.7,
        branches: 91.4,
      },
    },
  },
});
