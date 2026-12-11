import shared from "@lyrolab/frontend-shared/oxfmt"

const config = {
  ...shared,
  ignorePatterns: [
    "src/routeTree.gen.ts",
    ".output/**",
    "dist/**",
    ".tanstack/**",
    ".nitro/**",
    "storybook-static/**",
  ],
}

export default config
