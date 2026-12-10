import { lyrolabNest } from "@lyrolab/nest-shared/oxlint"
import { join } from "node:path"

const base = lyrolabNest({
  // The ESLint config this replaces ran typescript-eslint's non-type-checked
  // `recommended` preset; type-aware rules are a separate follow-up.
  typeChecked: false,
  rules: {
    "typescript/no-require-imports": "off",
    "no-unused-expressions": "off",
    "no-unused-vars": ["error", { caughtErrors: "none" }],
    // Absolute imports from `src/` (tsconfig `baseUrl`) instead of `../`.
    "no-restricted-imports": ["error", { patterns: ["../*"] }],
    "prefer-template": "error",

    // Rules from the preset's correctness category the codebase opts out of:
    // - `new Array<T>(n)` preallocation is deliberate on the calendar-sync and
    //   calendar-log hot paths (see the server perf harness).
    "unicorn/no-new-array": "off",
    // `new Error(message, { cause })` needs the ES2022 lib; tsconfig targets
    // ES2017.
    "preserve-caught-error": "off",

    // eslint-plugin-import `recommended` (no-unresolved and named were off).
    "import/default": "error",
    "import/export": "error",
    "import/namespace": "error",
    "import/no-duplicates": "warn",
    "import/no-named-as-default": "warn",
    "import/no-named-as-default-member": "warn",

    // @lyrolab/nest-shared repository-pattern rules: keep TypeORM Repository
    // usage inside repositories/, off controllers, and unexported from modules.
    "nestjs-architecture/no-typeorm-in-non-repository": "error",
    "nestjs-architecture/no-repository-in-controller": "error",
    "nestjs-architecture/no-export-repository-in-module": "error",
  },
})

export default {
  ...base,
  plugins: [...base.plugins, "import"],
  jsPlugins: [
    ...base.jsPlugins,
    {
      name: "nestjs-architecture",
      specifier: join(
        import.meta.dirname,
        "oxlint/nest-architecture-plugin.mjs",
      ),
    },
  ],
}
