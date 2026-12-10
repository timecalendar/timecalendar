// Oxlint loads JS plugins from a module whose default export is `{ meta, rules }`.
// `@lyrolab/nest-shared/eslint` exports the plugin as a named CommonJS export, so
// this wrapper re-exports its rules under the `nestjs-architecture` prefix.
// The rules are built on `@typescript-eslint/utils`, which loads `eslint` at
// import time: that is the only reason `eslint` stays in devDependencies.
import { nestArchitecturePlugin } from "@lyrolab/nest-shared/eslint"

export default {
  meta: { name: "nestjs-architecture" },
  rules: nestArchitecturePlugin.rules,
}
