import { defineConfig } from "oxfmt"

// Same options as the Prettier config this replaces (and server/ + web/): no
// semicolons, double quotes, trailing commas everywhere, 80 columns.
// package.json key order is left alone.
export default defineConfig({
  semi: false,
  singleQuote: false,
  trailingComma: "all",
  printWidth: 80,
  sortPackageJson: false,
  // Replaces eslint-plugin-simple-import-sort with the same four groups:
  // side effects (kept in place: `import "@/i18n"` is an init seam), Node
  // builtins + packages, the `@/` alias, then `./` siblings (`../` is banned).
  sortImports: {
    groups: [
      "side_effect",
      ["builtin", "external"],
      "internal",
      ["parent", "sibling", "index"],
    ],
    internalPattern: ["@/"],
  },
  ignorePatterns: [
    "android/**",
    "ios/**",
    ".expo/**",
    "dist/**",
    "coverage/**",
    "expo-env.d.ts",
    "pnpm-lock.yaml",
    // Tool-written artifacts, kept byte-for-byte as their generators emit
    // them (drizzle-kit snapshots, Firebase console downloads, perf runs).
    "src/db/migrations/**",
    "firebase/**",
    "perf/samples/**",
  ],
})
