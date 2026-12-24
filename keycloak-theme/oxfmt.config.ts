import shared from "@lyrolab/frontend-shared/oxfmt"

const config = {
  ...shared,
  ignorePatterns: [
    "coverage/**",
    "dist/**",
    "dist_keycloak/**",
    "public/keycloakify-dev-resources/**",
    "src/kc.gen.tsx",
    "storybook-static/**",
  ],
}

export default config
