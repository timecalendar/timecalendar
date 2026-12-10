// Oxlint's RuleTester (the same JS-plugin host that runs these rules in
// `pnpm run lint`), wired to node:test. The rule suites run under
// `pnpm run test:lint-rules`, not Jest: the tester is ESM with a native
// parser binding, which jest-expo's CommonJS runtime cannot load.
const { describe, it } = require("node:test")
const { RuleTester } = require("oxlint/plugins-dev")

RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

// `lang` is the parser dialect: "tsx" unless a suite pins plain JS. `config`
// adds tester options, e.g. a `cwd` that test-case filenames resolve against.
function createRuleTester(lang = "tsx", config = {}) {
  return new RuleTester({
    ...config,
    eslintCompat: true,
    languageOptions: { sourceType: "module", parserOptions: { lang } },
  })
}

module.exports = { createRuleTester }
