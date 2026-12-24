import { lyrolabFrontend } from "@lyrolab/frontend-shared/oxlint"
import { defineConfig } from "oxlint"

// The shared Lyrolab frontend preset (recommended + type-aware rules,
// react-hooks v7, Storybook) plus the jsx-a11y and import rules the web app
// runs. `i18n` flags literal JSX text: every text a student reads comes from
// `src/login/i18n.ts` or from the copy of an email.
const preset = lyrolabFrontend({
  typeChecked: true,
  storybook: true,
  i18n: true,
  ignores: [
    "coverage/",
    "dist/",
    "dist_keycloak/",
    "scripts/",
    "public/keycloakify-dev-resources/",
    "src/kc.gen.tsx",
    "storybook-static/",
  ],
})

export default defineConfig({
  ...preset,
  plugins: [...(preset.plugins ?? []), "jsx-a11y", "import"],
  env: { ...preset.env, node: true },
  rules: {
    ...preset.rules,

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

    "import/no-anonymous-default-export": "warn",

    "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
    "jsx-a11y/aria-props": "warn",
    "jsx-a11y/aria-proptypes": "warn",
    "jsx-a11y/aria-unsupported-elements": "warn",
    "jsx-a11y/role-has-required-aria-props": "warn",
    "jsx-a11y/role-supports-aria-props": "warn",
    // Oxlint enables these beyond the ESLint baseline. MUI's Typography takes
    // heading children through props, and a list role on MUI's Grid keeps its
    // layout.
    "jsx-a11y/no-autofocus": "off",
    "jsx-a11y/heading-has-content": "off",
    "jsx-a11y/prefer-tag-over-role": "off",
  },
})
