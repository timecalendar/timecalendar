// React, react-hooks v7, jsx-a11y and import rules (the former
// `eslint-config-next/core-web-vitals` set, minus the Next.js plugin) plus the
// local overrides. The `@lyrolab/frontend-shared` preset adds data-layer import
// bans and i18n literal-string rules this bilingual marketing site does not
// follow yet, so the rules are listed here. Oxlint's default `correctness`
// category stays on.

// The type-aware rule set of the @lyrolab presets (`typeCheckedRules`), run by
// oxlint-tsgolint against tsconfig.json.
const typeCheckedRules = {
  "typescript/await-thenable": "error",
  "typescript/no-array-delete": "error",
  "typescript/no-base-to-string": "error",
  "typescript/no-duplicate-type-constituents": "error",
  "typescript/no-floating-promises": "error",
  "typescript/no-for-in-array": "error",
  "typescript/no-implied-eval": "error",
  "typescript/no-misused-promises": "error",
  "typescript/no-redundant-type-constituents": "error",
  "typescript/no-unnecessary-type-assertion": "error",
  "typescript/no-unsafe-argument": "error",
  "typescript/no-unsafe-assignment": "error",
  "typescript/no-unsafe-call": "error",
  "typescript/no-unsafe-enum-comparison": "error",
  "typescript/no-unsafe-member-access": "error",
  "typescript/no-unsafe-return": "error",
  "typescript/no-unsafe-unary-minus": "error",
  "typescript/only-throw-error": "error",
  "typescript/prefer-promise-reject-errors": "error",
  "typescript/require-await": "error",
  "typescript/restrict-plus-operands": "error",
  "typescript/restrict-template-expressions": "error",
  "typescript/unbound-method": "error",
} as const

const config = {
  plugins: ["typescript", "react", "jsx-a11y", "import"],
  options: { typeAware: true },
  env: { browser: true, node: true, es2024: true },
  ignorePatterns: [
    "src/routeTree.gen.ts",
    ".output/**",
    "dist/**",
    ".tanstack/**",
    ".nitro/**",
    "storybook-static/**",
    "test-results/**",
    "playwright-report/**",
  ],
  rules: {
    ...typeCheckedRules,
    // TanStack Router's control flow: loaders and guards throw `redirect()`
    // and `notFound()` results, which are not Error objects by design.
    "typescript/only-throw-error": [
      "error",
      {
        allow: [
          {
            from: "package",
            package: "@tanstack/router-core",
            name: ["Redirect", "NotFoundError"],
          },
        ],
      },
    ],

    // eslint-plugin-react `recommended` (jsx-runtime flavour).
    "react/display-name": "error",
    "react/jsx-key": "error",
    "react/jsx-no-comment-textnodes": "error",
    "react/jsx-no-duplicate-props": "error",
    "react/jsx-no-undef": "error",
    "react/no-children-prop": "error",
    "react/no-danger-with-children": "error",
    "react/no-direct-mutation-state": "error",
    "react/no-find-dom-node": "error",
    "react/no-is-mounted": "error",
    "react/no-render-return-value": "error",
    "react/no-string-refs": "error",
    "react/no-unescaped-entities": "error",
    "react/require-render-return": "error",

    // eslint-plugin-react-hooks v7 `recommended`, implemented natively by
    // Oxlint under the `react/` prefix. `config` and `gating` validate React
    // Compiler annotations and have no Oxlint equivalent.
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "warn",
    "react/static-components": "error",
    "react/use-memo": "error",
    "react/preserve-manual-memoization": "error",
    "react/incompatible-library": "warn",
    "react/immutability": "error",
    "react/globals": "error",
    "react/refs": "error",
    "react/set-state-in-effect": "error",
    "react/error-boundaries": "error",
    "react/purity": "error",
    "react/set-state-in-render": "error",
    "react/unsupported-syntax": "warn",

    "import/no-anonymous-default-export": "warn",

    "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
    "jsx-a11y/aria-props": "warn",
    "jsx-a11y/aria-proptypes": "warn",
    "jsx-a11y/aria-unsupported-elements": "warn",
    "jsx-a11y/role-has-required-aria-props": "warn",
    "jsx-a11y/role-supports-aria-props": "warn",
    // Oxlint enables these beyond the ESLint baseline. The error dialog's
    // autofocus is deliberate, MUI's Typography takes heading children through
    // props, and a list role on MUI's Grid keeps its layout.
    "jsx-a11y/no-autofocus": "off",
    "jsx-a11y/heading-has-content": "off",
    "jsx-a11y/prefer-tag-over-role": "off",

    "no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrors: "none",
      },
    ],
  },
}

export default config
