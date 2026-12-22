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
  // Hebcal (GPL-2.0-or-later) may be imported only by the server-side calendar provider. Everything else goes through
  // src/lib/today-learning/provider.ts. See docs/hebcal-licensing-assessment.md.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/today-learning/schedule.ts", "src/lib/today-learning/hebcal-provider.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@hebcal/*"], message: "Hebcal is GPL-2.0-or-later and server-only. Use src/lib/today-learning/provider.ts." }] },
      ],
    },
  },
]);

export default eslintConfig;
