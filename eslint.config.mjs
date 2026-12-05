/** @file Keep shared Next.js lint checks and the Library's documentation requirements in CI. */
import { defineConfig, globalIgnores } from "eslint/config";
import jsdoc from "eslint-plugin-jsdoc";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: { jsdoc },
    rules: {
      "jsdoc/check-tag-names": "error",
      "jsdoc/no-blank-blocks": "error",
    },
  },
  {
    files: [
      "app/actions/library.ts",
      "app/library/**/*.{ts,tsx}",
      "components/LibraryControls.tsx",
      "eslint.config.mjs",
      "lib/db/progressRow.ts",
      "lib/library/**/*.ts",
      "playwright.config.ts",
      "scripts/{e2e-setup,e2e-server,test-ranking-db}.mjs",
      "tests/{actions/library,library/params}.test.ts",
      "tests/e2e/{fixtures,library.spec}.ts",
    ],
    rules: {
      "jsdoc/require-file-overview": "error",
      "jsdoc/require-jsdoc": ["error", {
        enableFixer: false,
        publicOnly: true,
        require: { ArrowFunctionExpression: true, FunctionExpression: true },
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local dev scratch (git-ignored, see .gitignore)
    ".preview/**",
    ".e2e/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
