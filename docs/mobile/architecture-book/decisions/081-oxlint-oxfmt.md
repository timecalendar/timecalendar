# 081 — Oxlint + Oxfmt replace ESLint + Prettier in `mobile/`

## Status

Accepted.

## Context

`expo lint --max-warnings 0` took about 46 s and 3.4 GB of RAM on `mobile/`, most of it in
`eslint-plugin-boundaries` resolving every `@/` import through the TypeScript resolver, and
Prettier ran inside it as a lint rule. `server/` (#555), `web/` (#558) and the company's Expo
reference app already lint with Oxlint and format with Oxfmt. The mobile config carries rules
that catch real bugs and cannot be dropped: the seam and boundary import bans, L11, worklet
safety (TIM-554), the SwiftUI container identifier rule (L12), and the design-system ratchets.

## Decision

- **Oxlint 1.97 / Oxfmt 0.82**, the same versions as `server/` and `web/`, configured in
  `mobile/oxlint.config.mts` and `mobile/oxfmt.config.mts`. CI's `mobile-static` runs
  `oxlint --deny-warnings --report-unused-disable-directives`, `oxfmt --check` and the lint-rule
  tests; `lint-staged` runs `oxlint --fix` then `oxfmt`.
- The ESLint flat-config blocks are ported one for one as ordered overrides. Oxlint resolves a
  rule's options from the last matching override, as flat config did, so every seam block keeps
  its `restrictedImports()` shape. The `eslint-config-expo` baseline is listed rule by rule, on
  top of Oxlint's `correctness` category (the opt-outs are commented in the config).
- The repo-local rules stay in `tools/eslint-rules/` on the ESLint rule API and run as an Oxlint
  JS plugin. `eslint-plugin-i18next` and `eslint-plugin-react-native-a11y` load as JS plugins.
- `eslint-plugin-boundaries` is replaced by `local/feature-boundaries`, which classifies by path
  with no resolver: sound because `../` is banned. ESLint's core `no-restricted-syntax` becomes
  `local/no-restricted-syntax` (Oxlint has none); `eslint-plugin-expo`'s two env-var rules become
  two of its selectors (the plugin depends on `eslint` itself).
- `simple-import-sort` is replaced by Oxfmt's `sortImports` with the same four groups; exports
  are no longer sorted.
- The rule suites move to Oxlint's `RuleTester` under `node:test` (`test:lint-rules`): it is ESM
  with a native binding, which jest-expo cannot load. `eslint`, `prettier`, `eslint-config-expo`,
  `eslint-plugin-boundaries`, `eslint-plugin-prettier`, `eslint-config-prettier`,
  `eslint-plugin-simple-import-sort`, `eslint-import-resolver-typescript` and `@eslint/compat`
  leave `devDependencies`.
- Parity was checked differentially before ESLint was removed: probe files in 27 seam zones, each
  with 40 banned or allowed import and syntax forms, gave the same 872 findings under both
  linters.

Rejected:

- Keeping `eslint-plugin-boundaries` as a JS plugin: it needs `eslint-module-utils` and the
  TypeScript resolver, the slow part this change removes.
- Type-aware linting (`oxlint-tsgolint`): neither the ESLint config nor `server/`/`web/` ran
  type-aware rules; enabling them is a separate change.

## Consequences

- `mobile-static` lints in under a second and checks formatting in tens of milliseconds.
- Oxlint's regex engine has no look-ahead, and a negated `group` entry exempts an import from
  every later pattern. The two "every folder but one" bans are generated from the folder listing
  when the config loads (`aliasGroups()`), so a new folder is covered with no config change.
- Oxlint's default `correctness` category adds rules ESLint did not run; the four Jest
  test-style rules and `unicorn/no-useless-spread` are off with reasons in the config.
- `eslint-disable` comments keep working (Oxlint reads them, old rule names included).

## Revisit if

- `eslint-plugin-react-native-a11y` or `eslint-plugin-i18next` breaks under Oxlint's JS plugin
  host: replace the four a11y rules with local rules, or the i18n rule with selectors.
- Oxlint adds look-ahead support or a native `no-restricted-syntax`.
- The team adopts type-aware rules across `server/`, `web/` and `mobile/`.

## Update — 2026-12-11

`server/` and `web/` now run the type-aware rule set (`oxlint-tsgolint`, the `typeCheckedRules`
of the `@lyrolab` presets). The server lifts the `any`-leak rules (`no-unsafe-*`), `require-await`
and `unbound-method` for tests only. tsgolint always loads each project's `tsconfig.json` with
TypeScript 7, so `server/tsconfig.json` maps its `src/`-rooted imports through `paths` instead of
the removed `baseUrl`. `mobile/` is not type-aware yet.
