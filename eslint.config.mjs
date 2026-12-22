import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Hebcal (GPL-2.0-or-later) is a development-time test oracle only (scripts/oracle/, scripts/test-own-provider.mjs).
  // Nothing under src/ may import it. See docs/hebcal-licensing-assessment.md.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@hebcal/*"], message: "Hebcal is GPL-2.0-or-later and a test oracle only. Use src/lib/today-learning/provider.ts." }] },
      ],
    },
  },
]);

export default eslintConfig;
