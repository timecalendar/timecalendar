// Same options as the Prettier config this replaces (and the shared Lyrolab
// Oxfmt preset): no semicolons, double quotes, trailing commas everywhere,
// 80 columns. package.json key order is left alone.
const config = {
  semi: false,
  singleQuote: false,
  trailingComma: "all",
  printWidth: 80,
  sortPackageJson: false,
  ignorePatterns: ["next-env.d.ts"],
}

export default config
