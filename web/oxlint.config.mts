// Port of the ESLint config this replaces: `eslint-config-next/core-web-vitals`
// (Next.js, React, react-hooks v7, jsx-a11y and import rules at their original
// severities) plus the local overrides. The `@lyrolab/frontend-shared` preset
// targets Vite + TanStack apps (data-layer import bans, i18n literal strings),
// which this Next.js site does not follow, so the rules are listed here.
// Oxlint's default `correctness` category stays on.
const config = {
  plugins: ["typescript", "react", "nextjs", "jsx-a11y", "import"],
  env: { browser: true, node: true, es2024: true },
  ignorePatterns: ["next-env.d.ts", ".next/**"],
  rules: {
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

    // @next/next `recommended` + `core-web-vitals`.
    "nextjs/google-font-display": "warn",
    "nextjs/google-font-preconnect": "warn",
    "nextjs/next-script-for-ga": "warn",
    "nextjs/no-async-client-component": "warn",
    "nextjs/no-before-interactive-script-outside-document": "warn",
    "nextjs/no-css-tags": "warn",
    "nextjs/no-head-element": "warn",
    "nextjs/no-html-link-for-pages": "error",
    "nextjs/no-page-custom-font": "warn",
    "nextjs/no-styled-jsx-in-document": "warn",
    "nextjs/no-sync-scripts": "error",
    "nextjs/no-title-in-document-head": "warn",
    "nextjs/no-typos": "warn",
    "nextjs/no-unwanted-polyfillio": "warn",
    "nextjs/inline-script-id": "error",
    "nextjs/no-assign-module-variable": "error",
    "nextjs/no-document-import-in-page": "error",
    "nextjs/no-duplicate-head": "error",
    "nextjs/no-head-import-in-document": "error",
    "nextjs/no-script-component-in-head": "error",
    // Plain <img> is deliberate here (the ESLint config turned it off too).
    "nextjs/no-img-element": "off",

    "import/no-anonymous-default-export": "warn",

    "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
    "jsx-a11y/aria-props": "warn",
    "jsx-a11y/aria-proptypes": "warn",
    "jsx-a11y/aria-unsupported-elements": "warn",
    "jsx-a11y/role-has-required-aria-props": "warn",
    "jsx-a11y/role-supports-aria-props": "warn",
    // Oxlint enables these beyond the ESLint baseline. The dialog's autofocus
    // is deliberate, shadcn's CardTitle spreads its children through props, and
    // swapping ARIA roles for semantic tags is a markup change for its own PR.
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
