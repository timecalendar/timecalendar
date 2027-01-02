// Oxlint config for mobile/. Each rule's rationale sits beside it.
//
// Overrides are ordered like the ESLint flat-config blocks they replace, and
// Oxlint resolves them the same way: for a rule, the LAST override that
// matches a file supplies its options. That is why every block that re-sets
// `no-restricted-imports` re-calls `restrictedImports()` with the full set of
// flags instead of listing only what it changes.

import { lyrolabMobileOxlint } from "@lyrolab/mobile-shared/lint"
import { readdirSync } from "node:fs"
import { defineConfig, type OxlintOverride } from "oxlint"

import adHocSeparator from "./tools/eslint-rules/ad-hoc-separator-allowlist.js"
import adHocStatus from "./tools/eslint-rules/ad-hoc-status-allowlist.js"
import headerAction from "./tools/eslint-rules/header-action-allowlist.js"
import rawButton from "./tools/eslint-rules/raw-button-allowlist.js"
import rawEventColor from "./tools/eslint-rules/raw-event-color-allowlist.js"
import rawPrimitive from "./tools/eslint-rules/raw-primitive-allowlist.js"
import rawTextInput from "./tools/eslint-rules/raw-text-input-allowlist.js"
import styleLiteral from "./tools/eslint-rules/style-literal-allowlist.js"

const { adHocSeparatorAllowlist } = adHocSeparator
const { adHocStatusAllowlist } = adHocStatus
const { headerActionAllowlist } = headerAction
const { rawButtonAllowlist } = rawButton
const { rawEventColorAllowlist } = rawEventColor
const { rawPrimitiveAllowlist, rawPrimitiveCategoryOption } = rawPrimitive
const { rawTextInputAllowlist } = rawTextInput
const { styleLiteralAllowlist, styleLiteralCategoryOption } = styleLiteral

// `@/<dir>/<module>` import groups for every module under src/<dir>/ except
// `except`, read when the config loads so a new folder is covered at once.
// Stands in for the ESLint regexes `^@/design/(?!gallery(/|$))` and
// `^@/components/(?!chrome(/|$))`: Oxlint's regex engine has no look-ahead,
// and a `!negated` group entry would also exempt the import from every later
// pattern (e.g. the gallery-entry ban).
function aliasGroups(dir: string, except: string[]): string[] {
  const excluded = new Set(except)
  const modules = new Set<string>()
  const entries = readdirSync(new URL(`./src/${dir}/`, import.meta.url), {
    withFileTypes: true,
  })
  for (const entry of entries) {
    if (!entry.isDirectory() && /\.(test|gallery)\.[jt]sx?$/.test(entry.name)) {
      continue
    }
    const name = entry.name.replace(/\.[jt]sx?$/, "")
    if (!excluded.has(name)) modules.add(name)
  }
  const groups: string[] = []
  for (const name of modules)
    groups.push(`@/${dir}/${name}`, `@/${dir}/${name}/**`)
  return groups
}

// Codegen-owned (Orval): exempt from hand-written-code rules, formatting still applies.
const generatedCode = "src/api/generated/**"

const styleLiteralIgnores = [
  generatedCode,
  "src/theme/**",
  "src/features/personal-events/ui/color-swatch-presets.ts",
  "src/features/subject-customization/ui/subject-palette.ts",
  "src/test-support/**",
  "**/*.test.{ts,tsx}",
]
const styleLiteralOptions = {
  colors: true,
  typography: true,
  shadows: true,
  spacing: true,
  radius: true,
}
const chromeStyleLiteralOptions = { ...styleLiteralOptions, typography: false }
const rawPrimitiveOptions = { text: true, modal: true }
const categoriesOff = (categories, categoryOption) =>
  Object.fromEntries(
    categories.map((category) => [categoryOption[category], false]),
  )
const chromeDir = "src/components/chrome/"

// The ../* ban below is what makes @/-prefixed boundary patterns sound:
// with parent-relative imports banned, the alias is the only way to cross
// directories, so path patterns can't be evaded by relative spelling.
const restrictedImportPatterns = [
  {
    regex: "^@react-navigation/",
    message:
      "Navigate with Expo Router (expo-router) — direct @react-navigation imports are banned.",
  },
  {
    regex: "^\\.\\./",
    message: "Cross-directory imports must use the @/ alias.",
  },
]

const restrictedImportPaths = [
  {
    name: "axios",
    message:
      "No axios in mobile — use the generated client (src/api/generated).",
  },
]

// The other half of the Activity seam (TIM-397): SQLite is the
// authoritative source for rendered Activity history and unread metadata, so the
// tables have exactly one writer. B-1 lets any feature's data/ import @/db, so
// only a NAMED-import ban confines these two tables to the Activity data layer.
// `importNames` is why this is a `paths` entry and not a `patterns` regex —
// every feature legitimately imports @/db, just not these bindings.
const dbActivityTablesImportPath = {
  name: "@/db",
  importNames: ["activityLogs", "activityState"],
  message:
    "Use the @/features/activity/data seam — the Activity tables are read and written only inside src/features/activity/data/ (TIM-397).",
}

// Storage backends are reachable only through their seams (src/storage/, src/db/).
// Applied below to every file EXCEPT the seam dirs (they are the wrappers), so
// feature code imports @/storage / @/db, never the backend directly (D6).
const storageBackendImportPatterns = [
  {
    regex: "^react-native-mmkv($|/)",
    message:
      "Use the @/storage seam — react-native-mmkv is imported only inside src/storage/.",
  },
  {
    regex: "^expo-sqlite($|/)",
    message: "Use the @/db seam — expo-sqlite is imported only inside src/db/.",
  },
  {
    regex: "^expo-secure-store($|/)",
    message:
      "Use the @/storage/secure seam: it says what happens to each secret when the student removes the data of the phone.",
  },
  {
    regex: "^drizzle-orm($|/)",
    message: "Use the @/db seam — drizzle-orm is imported only inside src/db/.",
  },
]

// Imports reachable only through a chrome wrapper (src/components/chrome/) — the
// single-import-site mechanism. Applied below to every file EXCEPT the chrome
// dir (the wrappers ARE the single import site), so feature/route code imports
// @/components/chrome, never the wrapped library directly. These are alpha
// native-chrome APIs banned for churn. Caveat: this catches the static import
// specifier, not a dynamic require()/import() evasion — it guards accident,
// review covers adversaries (same posture as raw-fetch).
const chromeSeamImportPatterns = [
  {
    regex: "^expo-router/(unstable-)?native-tabs($|/)",
    message:
      "Use the @/components/chrome seam — expo-router/native-tabs is imported only inside src/components/chrome/.",
  },
  {
    regex: "^expo-glass-effect($|/)",
    message:
      "Use the @/components/chrome seam — expo-glass-effect is imported only inside src/components/chrome/.",
  },
  {
    regex: "^expo-blur($|/)",
    message:
      "Use the @/components/chrome seam — expo-blur is imported only inside src/components/chrome/.",
  },
  {
    regex: "^@expo/ui($|/)",
    message:
      "Use the @/components/chrome seam — @expo/ui is imported only inside src/components/chrome/.",
  },
  {
    regex: "^react-native-screens/experimental($|/)",
    message:
      "Use the @/components/chrome seam — react-native-screens/experimental is imported only inside src/components/chrome/.",
  },
]

// The Activity refresh seam is the SINGLE issuer of calendar-log requests
// (TIM-397): every trigger — calendar sync, push, screen open,
// foreground — goes through @/features/activity/data so four triggers can never
// become four requests. That duplication is the capacity risk that got Activity
// switched off in the first place.
//
// B-1 does NOT already cover this. B-1 is SUBLAYER-scoped ("only a feature's
// data/ sublayer may import @/api/generated/**"), so it permits ANY feature's
// data/ to reach the calendar-log client. The restriction wanted here is to ONE
// feature's data/, which the feature-boundaries rule cannot express against a file
// inside a single element — hence the seam-ban idiom used here.
const activityClientImportPattern = {
  regex: "^@/api/generated/calendar-logs($|/)",
  message:
    "Use the @/features/activity/data seam — the generated calendar-log client is imported only inside src/features/activity/data/ (TIM-397).",
}

const exportGuideClientImportPattern = {
  regex: "^@/api/generated/export-guides($|/)",
  message:
    "Use the @/features/export-guides/data seam — the generated export-guide client is imported only inside src/features/export-guides/data/.",
}

// The single color-scheme seam (C1): @/hooks/use-color-scheme resolves the
// Settings theme override, so reading the device scheme anywhere else renders the
// wrong theme whenever the user has picked one.
const deviceColorSchemeImportPath = {
  name: "react-native",
  importNames: ["useColorScheme", "Appearance"],
  message:
    "Read the color scheme through @/hooks/use-color-scheme — it resolves the Settings theme override (C1). react-native's useColorScheme/Appearance are imported only inside src/hooks/use-color-scheme.ts.",
}

const deviceColorSchemeDeepImportPattern = {
  regex:
    "^react-native/Libraries/Utilities/(Appearance|useColorScheme)($|[./])",
  message: deviceColorSchemeImportPath.message,
}

// The environment selector's single home is the developer page (navigation.md →
// Developer page): Settings keeps one gated row to it, never the selector itself.
const developerToolsImportPath = {
  name: "@/features/environment",
  importNames: [
    "useEnvironmentSelector",
    "EnvironmentSettingsRow",
    "EnvironmentSelectorDialog",
  ],
  message:
    "The environment selector lives on the developer page — mount it from src/features/developer/ui only (navigation.md → Developer page).",
}

const developerToolsDeepImportPattern = {
  regex: "^@/features/environment/ui($|/)",
  importNames: [
    "useEnvironmentSelector",
    "EnvironmentSettingsRow",
    "EnvironmentSelectorDialog",
  ],
  message: developerToolsImportPath.message,
}

const designDeepImportPattern = {
  group: aliasGroups("design", ["gallery"]),
  message: "Import the design system through the @/design barrel.",
}

// Only the @/components/chrome barrel is public; the design layer and
// src/components/ reach chrome leaves by path.
const chromeDeepImportPattern = {
  regex: "^@/components/chrome/",
  message:
    "Import the native chrome seam through the @/components/chrome barrel.",
}

const appShellImportPattern = {
  group: aliasGroups("components", ["chrome"]),
  message:
    "src/components/ outside chrome is the app shell, composed by routes; shared UI comes from @/design or @/components/chrome.",
}

const galleryEntryImportPattern = {
  regex: "^@/design/gallery(/|$)",
  message:
    "The component gallery is developer-only: import @/design/gallery only from src/features/developer, fixtures and src/design/gallery.",
}

// Design primitives and chrome import design leaves by path: the barrel would
// close a require cycle (design/index → root-page → chrome → design/index).
const designBarrelImportPattern = {
  regex: "^@/design$",
  message:
    "Import the design module by its leaf path (@/design/<folder>/<file>), not the @/design barrel — the barrel would close a require cycle.",
}

// L9: every symbol icon declares its text scaling through the Icon primitive;
// the chrome seam wraps native symbol APIs itself. Type imports stay allowed.
const symbolViewImportPath = {
  name: "expo-symbols",
  importNames: ["SymbolView", "unstable_getMaterialSymbolSourceAsync"],
  message:
    "Render icons through Icon from @/design (accessibility.md → Icon scaling).",
}

const symbolsDeepImportPattern = {
  regex: "^expo-symbols/",
  message: symbolViewImportPath.message,
}

// Buttons are the shared Button. No file
// uses these, so the ban carries no flag and no seam exemption.
const rawTouchablesImportPath = {
  name: "react-native",
  importNames: [
    "Button",
    "TouchableOpacity",
    "TouchableHighlight",
    "TouchableWithoutFeedback",
    "TouchableNativeFeedback",
  ],
  message: "Use Button from @/design.",
}

// Keyboard avoidance belongs to react-native-keyboard-controller behind
// KeyboardSafeActionLayout (runtime.md → Native deps): RN's KeyboardAvoidingView
// compares a parent-relative frame with a window-space keyboard and drifts under
// Android edge-to-edge.
const rawKeyboardAvoidingImportPath = {
  name: "react-native",
  importNames: ["KeyboardAvoidingView"],
  message:
    "Use KeyboardSafeActionLayout from @/design (react-native-keyboard-controller, runtime.md → Native deps).",
}

// The library's own scroller leaves a page under its header each time an iPhone comes
// back to the app. The shared one sets the mode that does not.
const rawKeyboardAwareImportPath = {
  name: "react-native-keyboard-controller",
  importNames: ["KeyboardAwareScrollView"],
  message: "Use KeyboardAwareScrollView from @/design.",
}

// L11: zone offsets come from the instant. The root and
// `fp` barrels expose getTimezoneOffset (also as a default-import member), and
// each has its own sub-path export; dynamic import() is banned in
// restrictedSyntax.
const zoneOffsetTrapMessage =
  "getTimezoneOffset reads device-local Date fields; use zoneOffsetMinutes from @/features/calendar/data."
const zoneOffsetTrapImportPaths = ["date-fns-tz", "date-fns-tz/fp"].map(
  (name) => ({
    name,
    importNames: ["default", "getTimezoneOffset"],
    message: zoneOffsetTrapMessage,
  }),
)
const zoneOffsetTrapImportPattern = {
  regex: "^date-fns-tz/(fp/)?getTimezoneOffset$",
  message: zoneOffsetTrapMessage,
}

// The safe area moves a SwiftUI control that sits among React Native views (see
// swift-control-host.tsx). The bare host is for what is SwiftUI on its own. The
// universal one is the same host on iPhone.
const bareSwiftHostImportPattern = {
  regex: "^@expo/ui(/swift-ui)?$",
  importNames: ["Host"],
  message:
    "Use SwiftControlHost from @/components/chrome/swift-control-host: the bare Host draws a control in the wrong place once it goes under the title bar.",
}

// Route files are entrypoints, not modules. Named (rather than inlined in the
// block that applies it) because several blocks re-include it: any block that
// re-sets `no-restricted-imports` for files under src/ has to carry it forward,
// since an override's options REPLACE rather than merge.
const routeEntrypointImportPattern = {
  regex: "^@/app(/|$)",
  message:
    "Route files under src/app/ are entrypoints — move shared code to a module and import that instead.",
}

// The DIRECTION of the Activity ↔ calendar-sources edge (TIM-399).
// `activity/data/request.ts` imports @/features/calendar-sources/data, so an
// import the other way closes a module require cycle. Its failure mode under
// Metro is a binding that is `undefined` at module-init time — invisible to tsc,
// invisible to the feature-boundaries rule (which governs sublayer shape, not cycles
// between two named features), and dependent on import order, so it is exactly
// the kind of edge that has to fail at lint time or not at all.
//
// The prune that would otherwise want this import is inverted instead:
// `useActivityOwnershipPrune` lives in the Activity feature and OBSERVES the
// held-calendar set.
const activityFeatureImportPattern = {
  regex: "^@/features/activity($|/)",
  message:
    "calendar-sources is a leaf: it must not import @/features/activity — the Activity data layer imports calendar-sources, so the reverse edge closes a module cycle whose failure mode is an `undefined` binding at Metro module init, invisible to tsc (TIM-399). Observe the removal from the Activity side (useActivityOwnershipPrune).",
}

const accountTroubleImportPattern = {
  regex: "^@/features/account/ui/trouble(/index)?$",
  message:
    "Import @/features/account/ui/trouble/item-notice: this index also gives the Home lines, which read the session, which reads the calendar, which reads the tasks. That cycle gives an `undefined` binding when the app starts, and tsc does not see it.",
}

// False options belong only to the exact seam dirs/files that legitimately import
// the backends or wrapped APIs kept out of the rest of the app.
const restrictedImports = (
  extraPatterns = [],
  {
    banStorageBackends = true,
    banChromeSeam = true,
    banActivitySeam = true,
    banExportGuideSeam = true,
    banDeviceColorScheme = true,
    banDeveloperTools = true,
    banDesignDeepImports = true,
    banChromeDeepImports = true,
    banAppShellImports = true,
    banGalleryEntry = true,
    banDesignBarrel = false,
    banSymbolView = true,
    banZoneOffsetTrap = true,
  } = {},
) => [
  "error",
  {
    patterns: [
      ...restrictedImportPatterns,
      ...(banStorageBackends ? storageBackendImportPatterns : []),
      ...(banChromeSeam ? chromeSeamImportPatterns : []),
      ...(banActivitySeam ? [activityClientImportPattern] : []),
      ...(banExportGuideSeam ? [exportGuideClientImportPattern] : []),
      ...(banDeviceColorScheme ? [deviceColorSchemeDeepImportPattern] : []),
      ...(banDeveloperTools ? [developerToolsDeepImportPattern] : []),
      ...(banDesignDeepImports ? [designDeepImportPattern] : []),
      ...(banChromeDeepImports ? [chromeDeepImportPattern] : []),
      ...(banAppShellImports ? [appShellImportPattern] : []),
      ...(banGalleryEntry ? [galleryEntryImportPattern] : []),
      ...(banDesignBarrel ? [designBarrelImportPattern] : []),
      ...(banSymbolView ? [symbolsDeepImportPattern] : []),
      ...(banZoneOffsetTrap ? [zoneOffsetTrapImportPattern] : []),
      ...extraPatterns,
    ],
    paths: [
      ...restrictedImportPaths,
      ...(banActivitySeam ? [dbActivityTablesImportPath] : []),
      ...(banDeviceColorScheme ? [deviceColorSchemeImportPath] : []),
      ...(banDeveloperTools ? [developerToolsImportPath] : []),
      ...(banSymbolView ? [symbolViewImportPath] : []),
      ...(banZoneOffsetTrap ? zoneOffsetTrapImportPaths : []),
      rawTouchablesImportPath,
      rawKeyboardAvoidingImportPath,
      rawKeyboardAwareImportPath,
    ],
  },
]

const chromeSeamOptions = {
  banChromeSeam: false,
  banDesignDeepImports: false,
  banChromeDeepImports: false,
  banSymbolView: false,
  banDesignBarrel: true,
}

const restrictedGlobals = [
  {
    name: "fetch",
    message:
      "All HTTP goes through the generated client; only src/api/mutator.ts, and src/api/login-server.ts for the login server, may call fetch.",
  },
]

// Font scaling is never disabled (accessibility.md → Font scaling). The property
// selector covers spread props (`{...{ allowFontScaling: false }}`, shared
// `textProps`). L11 bans dynamic import() of date-fns-tz here. An override
// REPLACES a rule's options, so any later block that sets `local/no-restricted-syntax`
// must spread this list or it silently drops the bans.
const restrictedSyntax = [
  "JSXAttribute[name.name='allowFontScaling'][value.expression.value=false]",
  "Property[key.name='allowFontScaling'][value.value=false]",
].map((selector) => ({
  selector,
  message:
    "Text must follow the OS font size — do not disable allowFontScaling. Cap dense UI with maxFontSizeMultiplier instead (accessibility.md → Font scaling).",
}))
restrictedSyntax.push(
  ...[
    "JSXAttribute[name.name='aria-describedby']",
    "Property[key.value='aria-describedby']",
  ].map((selector) => ({
    selector,
    message:
      "React Native forwards no described-by relation; fold the error into accessibilityHint with fieldErrorHint",
  })),
)
restrictedSyntax.push(
  ...[
    "ImportExpression[source.value=/^date-fns-tz/]",
    "ImportExpression[source.type='TemplateLiteral'][source.quasis.0.value.cooked=/^date-fns-tz/]",
  ].map((selector) => ({
    selector,
    message:
      "Import date-fns-tz statically so L11 can check it; zone offsets come from zoneOffsetMinutes in @/features/calendar/data.",
  })),
)

// eslint-plugin-expo's env-var rules (from eslint-config-expo): babel-preset-expo
// inlines only static `process.env.EXPO_PUBLIC_*` reads, so a destructured or
// computed read is undefined in the bundle.
restrictedSyntax.push(
  {
    selector:
      "VariableDeclarator[id.type='ObjectPattern'][init.type='MemberExpression'][init.object.name='process'][init.property.name='env']",
    message:
      "Unexpected destructuring: read each variable as process.env.NAME so Expo can inline it.",
  },
  {
    selector:
      "VariableDeclarator[init.computed=true][init.object.type='MemberExpression'][init.object.object.name='process'][init.object.property.name='env']",
    message:
      "Unexpected dynamic access: read each variable as process.env.NAME so Expo can inline it.",
  },
)

// Worklet safety (TIM-554). A worklet may only call functions that are
// themselves workletized; a plain JS call throws on the UI thread at runtime and
// neither tsc (a string directive is invisible) nor Jest (Reanimated's mocks run
// on the JS thread) can see it. The rule blesses call targets by name, and
// time-grid.test.ts's "UI-thread (worklet) contract" suite proves every blessed
// name below really carries the directive — lint answers "is this name
// blessed?", the suite answers "is the blessed name actually a worklet?".
const workletSafeImports = {
  "@/features/calendar/data": [
    "clampRawOffset",
    "clampVerticalOffset",
    "clockHourAtFocalPoint",
    "eventHeight",
    "focalPreservingRawOffset",
    "fullDayContentHeight",
    "fullDayMajorMinutes",
    "fullDayMinorMinutes",
    "gridContentHeight",
    "hourLabels",
    "isValidPixelsPerHour",
    "maxVerticalOffset",
    "minutePositionTop",
    "minuteToPixel",
    "rawOffsetBounds",
    "resolvePixelsPerHour",
    "roundToDevicePixel",
    "stepPixelsPerHour",
    "usableViewportCenterY",
  ],
  "./owned-calendar-geometry": ["dayRowHeight"],
  // The checklist's long-press drag (reorder-math.test.ts pins the directive).
  "./reorder-math": [
    "clampTranslation",
    "settleTranslation",
    "siblingShift",
    "targetIndex",
  ],
  "react-native-reanimated": true,
  "react-native-worklets": true,
}

const testFiles = ["**/*.test.{js,jsx,ts,tsx}"]
const allSource = ["**/*.{js,jsx,ts,tsx}"]
const srcSource = ["src/**/*.{js,jsx,ts,tsx}"]

// A per-file override that keeps `no-restricted-imports` complete.
const importsBlock = (
  files: string[],
  rule: ReturnType<typeof restrictedImports>,
  excludeFiles: string[] = [],
): OxlintOverride => ({
  files,
  ...(excludeFiles.length > 0 ? { excludeFiles } : {}),
  rules: { "no-restricted-imports": rule },
})

export default defineConfig({
  extends: [lyrolabMobileOxlint],
  plugins: ["typescript", "react", "import", "oxc", "unicorn", "jest"],
  jsPlugins: [
    { name: "local", specifier: "./tools/eslint-rules/index.js" },
    "eslint-plugin-i18next",
    "eslint-plugin-react-native-a11y",
  ],
  env: { es2024: true },
  globals: { __DEV__: "readonly" },
  ignorePatterns: [
    ".expo/**",
    "android/**",
    "ios/**",
    "dist/**",
    "coverage/**",
    "expo-env.d.ts",
  ],
  rules: {
    // eslint-config-expo, core rules.
    eqeqeq: ["warn", "smart"],
    "no-dupe-keys": "error",
    "no-duplicate-case": "error",
    "no-empty-character-class": "warn",
    "no-empty-pattern": "warn",
    "no-extend-native": "warn",
    "no-extra-bind": "warn",
    "no-redeclare": "warn",
    "no-unreachable": "warn",
    "no-unsafe-negation": "warn",
    "no-unused-expressions": [
      "warn",
      { allowShortCircuit: true, enforceForJSX: true },
    ],
    "no-unused-labels": "warn",
    "no-unused-vars": [
      "warn",
      {
        vars: "all",
        args: "none",
        ignoreRestSiblings: true,
        caughtErrors: "all",
        caughtErrorsIgnorePattern: "^_",
      },
    ],
    "no-with": "warn",
    "unicode-bom": ["warn", "never"],
    "use-isnan": "error",
    "valid-typeof": "error",
    "no-var": "error",
    "no-dupe-class-members": "error",
    "no-useless-constructor": "warn",

    // eslint-config-expo, eslint-plugin-import `recommended` + `errors` (the
    // TypeScript flavour: tsc owns named/namespace/unresolved).
    "import/first": "warn",
    "import/export": "error",
    "import/no-duplicates": "warn",
    "import/no-named-as-default": "warn",
    "import/no-named-as-default-member": "warn",

    // eslint-config-expo, @typescript-eslint.
    "typescript/array-type": ["warn", { default: "array" }],
    "typescript/no-empty-object-type": "warn",
    "typescript/no-wrapper-object-types": "warn",
    "typescript/consistent-type-assertions": [
      "warn",
      { assertionStyle: "as", objectLiteralTypeAssertions: "allow" },
    ],
    "typescript/no-extra-non-null-assertion": "warn",

    // eslint-config-expo, eslint-plugin-react `recommended`.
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
    "react/no-unknown-property": "warn",
    "react/no-this-in-sfc": "warn",
    "react/require-render-return": "error",

    // eslint-plugin-react-hooks v7 `recommended`, native in Oxlint under the
    // `react/` prefix. `config` and `gating` validate React Compiler
    // annotations and have no Oxlint equivalent.
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "warn",
    "react/static-components": "error",
    "react/use-memo": "error",
    "react/void-use-memo": "error",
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

    // Oxlint's default `correctness` category stays on, minus what fights an
    // idiom the codebase uses on purpose:
    // - `for (const listener of [...listeners])` snapshots a Set before
    //   notifying, so a listener may unsubscribe mid-loop.
    "unicorn/no-useless-spread": "off",
    // Test-style opinions ESLint never enforced here: conditional and
    // helper-wrapped expects are deliberate, titles are often typed variables
    // (the rule cannot see types), and toThrow() without a message is fine.
    "jest/no-conditional-expect": "off",
    "jest/expect-expect": "off",
    "jest/valid-title": "off",
    "jest/require-to-throw-message": "off",
  },
  overrides: [
    {
      // eslint-config-expo applies this @typescript-eslint rule to TS only.
      files: ["**/*.{ts,tsx,mts,cts}"],
      rules: {
        "typescript/no-require-imports": [
          "warn",
          {
            allow: [
              "\\.(aac|aiff|avif|bmp|caf|db|gif|heic|html|jpeg|jpg|json|m4a|m4v|mov|mp3|mp4|mpeg|mpg|otf|pdf|png|psd|svg|ttf|wav|webm|webp|xml|yaml|yml|zip)$",
            ],
          },
        ],
      },
    },
    // Config files, scripts, tools and perf harnesses run under Node.
    {
      files: [
        "*.{js,cjs,mjs}",
        "scripts/**",
        "tools/**",
        "perf/**",
        "jest/**",
        "plugins/**",
        "modules/**/*.{js,cjs,mjs}",
        "e2e/**",
      ],
      env: { node: true },
    },
    {
      files: testFiles,
      env: { jest: true, node: true },
      // Tests read mock calls as `(calls[0]?.[1] as T).x`: a throw is the
      // failure they want.
      rules: { "no-unsafe-optional-chaining": "off" },
    },
    {
      // The SQLite fakes mimic Drizzle's thenable query builders.
      files: ["src/test-support/**", "src/db/live-query.test.ts"],
      rules: { "unicorn/no-thenable": "off" },
    },
    {
      files: allSource,
      excludeFiles: [generatedCode],
      rules: {
        "i18next/no-literal-string": [
          "error",
          {
            mode: "jsx-only",
            "jsx-attributes": {
              include: [
                "accessibilityLabel",
                "accessibilityHint",
                "placeholder",
                "title",
                "alt",
              ],
            },
          },
        ],
        "react-native-a11y/has-accessibility-props": "error",
        "react-native-a11y/has-valid-accessibility-descriptors": "error",
        "react-native-a11y/has-valid-accessibility-role": "error",
        "react-native-a11y/no-nested-touchables": "error",
        "no-restricted-imports": restrictedImports(),
        "no-restricted-globals": ["error", ...restrictedGlobals],
        "local/no-restricted-syntax": ["error", ...restrictedSyntax],
      },
    },
    // Route files are entrypoints, not modules: only src/app/ may import @/app/*.
    importsBlock(srcSource, restrictedImports([routeEntrypointImportPattern]), [
      "src/app/**",
      generatedCode,
    ]),
    // Routes compose the app shell; they may import @/app, so no route pattern.
    importsBlock(
      ["src/app/**"],
      restrictedImports([], { banAppShellImports: false }),
    ),
    importsBlock(
      ["src/features/developer/**"],
      restrictedImports([routeEntrypointImportPattern], {
        banDeveloperTools: false,
        banGalleryEntry: false,
      }),
    ),
    importsBlock(
      ["src/features/environment/**"],
      restrictedImports([routeEntrypointImportPattern], {
        banDeveloperTools: false,
      }),
    ),
    // Design primitives import each other by leaf path, never the barrel.
    // Fixtures, tests and the gallery get their own blocks below.
    importsBlock(
      ["src/design/**"],
      restrictedImports([routeEntrypointImportPattern], {
        banDesignDeepImports: false,
        banChromeDeepImports: false,
        banDesignBarrel: true,
      }),
      ["src/design/gallery/**", "**/*.gallery.tsx", "**/*.test.{ts,tsx}"],
    ),
    {
      // "off" exempts these files from EVERY restricted global, not just fetch.
      // If restrictedGlobals ever grows past fetch, re-list the others here.
      files: ["src/api/mutator.ts", "src/api/login-server.ts"],
      rules: { "no-restricted-globals": "off" },
    },
    {
      files: [generatedCode],
      rules: { "no-redeclare": "off" },
    },
    // The storage seam dirs ARE the wrappers for react-native-mmkv /
    // expo-sqlite / drizzle-orm. The real-SQLite repository harness builds a
    // Drizzle database for tests, so it reaches drizzle-orm directly too.
    importsBlock(
      [
        "src/storage/**",
        "src/db/**",
        "src/test-support/app-database.ts",
        "src/test-support/drizzle-sqlite.ts",
      ],
      restrictedImports([], { banStorageBackends: false }),
    ),
    // The app shell and the chrome seam reach each other by path.
    importsBlock(
      ["src/components/**"],
      restrictedImports([routeEntrypointImportPattern], {
        banChromeDeepImports: false,
        banAppShellImports: false,
      }),
    ),
    // The chrome wrappers ARE the seam — each is the single import site for
    // one wrapped native-chrome API. Chrome sits below the design layer: it
    // may import a design leaf, never the @/design barrel.
    importsBlock(
      ["src/components/chrome/**"],
      restrictedImports(
        [routeEntrypointImportPattern, bareSwiftHostImportPattern],
        chromeSeamOptions,
      ),
      ["**/*.gallery.tsx", "**/*.gallery.test.tsx"],
    ),
    // Whole SwiftUI screens and sheets, which need the safe area, and the wrapper.
    importsBlock(
      [
        "src/components/chrome/native-list.tsx",
        "src/components/chrome/native-list-numeric-editor.tsx",
        "src/components/chrome/native-text-entry-dialog-ios.tsx",
        "src/components/chrome/swift-control-host.tsx",
      ],
      restrictedImports([routeEntrypointImportPattern], chromeSeamOptions),
    ),
    // The Activity data sublayer is the single issuer of calendar-log
    // requests (TIM-397).
    importsBlock(
      ["src/features/activity/data/**"],
      restrictedImports([], { banActivitySeam: false }),
    ),
    importsBlock(
      ["src/features/export-guides/data/**"],
      restrictedImports([], { banExportGuideSeam: false }),
    ),
    // The one import site for the device color scheme.
    importsBlock(
      ["src/hooks/use-color-scheme.ts"],
      restrictedImports([routeEntrypointImportPattern], {
        banDeviceColorScheme: false,
      }),
    ),
    // Fixtures import gallery types from @/design/gallery.
    importsBlock(
      ["src/**/*.gallery.tsx", "src/**/*.gallery.test.tsx"],
      restrictedImports([routeEntrypointImportPattern], {
        banGalleryEntry: false,
      }),
    ),
    importsBlock(
      ["src/design/**/*.test.{ts,tsx}"],
      restrictedImports([routeEntrypointImportPattern], {
        banDesignDeepImports: false,
        banChromeDeepImports: false,
      }),
    ),
    importsBlock(
      [
        "src/design/**/*.gallery.tsx",
        "src/design/**/*.gallery.test.tsx",
        "src/design/gallery/**",
      ],
      restrictedImports([routeEntrypointImportPattern], {
        banDesignDeepImports: false,
        banChromeDeepImports: false,
        banGalleryEntry: false,
      }),
    ),
    importsBlock(
      [
        "src/components/chrome/**/*.gallery.tsx",
        "src/components/chrome/**/*.gallery.test.tsx",
      ],
      restrictedImports([routeEntrypointImportPattern], {
        banChromeSeam: false,
        banDesignDeepImports: false,
        banChromeDeepImports: false,
        banSymbolView: false,
        banGalleryEntry: false,
      }),
    ),
    // The Icon primitive is the one SymbolView renderer (L9).
    importsBlock(
      ["src/design/icon/icon.tsx", "src/design/icon/icon.test.tsx"],
      restrictedImports([routeEntrypointImportPattern], {
        banSymbolView: false,
        banDesignDeepImports: false,
        banChromeDeepImports: false,
        banDesignBarrel: true,
      }),
    ),
    // calendar-sources is a LEAF of the Activity graph and must never import
    // back into it (TIM-399). This block ADDS a ban, so it
    // re-calls restrictedImports() with every base ban; listing only the
    // Activity pattern would silently switch the others off for the feature.
    importsBlock(
      ["src/features/calendar-sources/**"],
      restrictedImports([
        routeEntrypointImportPattern,
        activityFeatureImportPattern,
      ]),
      ["**/*.gallery.tsx", "**/*.gallery.test.tsx"],
    ),
    // The editors sit below the session of the account in the module graph.
    importsBlock(
      [
        "src/features/event-checklists/**",
        "src/features/personal-events/**",
        "src/features/subject-customization/**",
      ],
      restrictedImports([
        routeEntrypointImportPattern,
        accountTroubleImportPattern,
      ]),
      ["**/*.gallery.tsx", "**/*.gallery.test.tsx"],
    ),
    {
      // Feature-module boundaries B-1, B-2, B-3, B-7; the rule file
      // documents each one. Generated code is not a feature; tests import
      // freely.
      files: srcSource,
      excludeFiles: [generatedCode, "**/*.test.{ts,tsx}"],
      rules: { "local/feature-boundaries": "error" },
    },
    {
      files: ["src/**/*.{ts,tsx}"],
      rules: {
        "local/no-js-call-in-worklet": [
          "error",
          { safeImports: workletSafeImports },
        ],
        "local/no-swiftui-container-identifier": "error",
        // The native list seam is NativeList* with no aliases.
        "local/no-retired-list-names": "error",
      },
    },
    {
      // Text buttons are the shared Button.
      files: ["src/**/*.tsx"],
      excludeFiles: [
        "src/design/button/button.tsx",
        // The Android date-time row is a field trigger drawn as a text field.
        "src/design/field/date-time-field.tsx",
        "src/components/chrome/**",
        "src/features/calendar/renderer/**",
        "**/*.test.tsx",
        ...rawButtonAllowlist,
      ],
      rules: { "local/no-raw-button": "error" },
    },
    {
      // Loading and list-empty states are the shared StatusView.
      files: ["src/**/*.tsx"],
      excludeFiles: [
        "src/design/**",
        "src/components/chrome/**",
        "src/features/calendar/renderer/**",
        "**/*.test.tsx",
        ...adHocStatusAllowlist,
      ],
      rules: { "local/no-ad-hoc-status": "error" },
    },
    {
      // List separators are the shared Separator / ListRowSeparator.
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: [
        "src/design/**",
        "src/theme/**",
        "src/features/calendar/renderer/**",
        "**/*.test.{ts,tsx}",
        ...adHocSeparatorAllowlist,
      ],
      rules: { "local/no-ad-hoc-separator": "error" },
    },
    {
      // Navigation-bar actions are declared through useHeaderActions.
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: [
        "src/components/chrome/**",
        "**/*.test.{ts,tsx}",
        ...headerActionAllowlist,
      ],
      rules: { "local/no-ad-hoc-header-action": "error" },
    },
    {
      // Event colors enter UI through ColorDot and EventSurface.
      files: ["src/**/*.tsx"],
      excludeFiles: [
        "src/design/**",
        "src/theme/**",
        "src/features/calendar/renderer/**",
        "**/*.test.{ts,tsx}",
        ...rawEventColorAllowlist,
      ],
      rules: { "local/no-raw-event-color": "error" },
    },
    {
      // Text fields are the shared TextField.
      files: ["src/**/*.tsx"],
      excludeFiles: [
        "src/design/**",
        "**/*.test.tsx",
        ...rawTextInputAllowlist,
      ],
      rules: { "local/no-raw-text-input": "error" },
    },
    {
      // Feature screens render ThemedText and Router sheets, not raw Text or
      // Modal.
      files: ["src/features/*/ui/**/*.{ts,tsx}"],
      excludeFiles: ["**/*.test.{ts,tsx}"],
      rules: { "local/no-raw-primitive": ["error", rawPrimitiveOptions] },
    },
    // One block per not-yet-migrated file turns off only the primitives it
    // still imports.
    ...rawPrimitiveAllowlist.map(({ path, categories }): OxlintOverride => ({
      files: [path],
      rules: {
        "local/no-raw-primitive": [
          "error",
          {
            ...rawPrimitiveOptions,
            ...categoriesOff(categories, rawPrimitiveCategoryOption),
          },
        ],
      },
    })),
    {
      // Visual-style values come from the tokens and the type ramp.
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: styleLiteralIgnores,
      rules: { "local/no-style-literals": ["error", styleLiteralOptions] },
    },
    {
      // Chrome mirrors SwiftUI/Compose type, which is not on the RN ramp.
      files: [`${chromeDir}**`],
      excludeFiles: styleLiteralIgnores,
      rules: {
        "local/no-style-literals": ["error", chromeStyleLiteralOptions],
      },
    },
    // One block per not-yet-migrated file turns off only the categories it
    // still violates; every other category stays on.
    ...styleLiteralAllowlist.map(({ path, categories }): OxlintOverride => ({
      files: [path],
      rules: {
        "local/no-style-literals": [
          "error",
          {
            ...(path.startsWith(chromeDir)
              ? chromeStyleLiteralOptions
              : styleLiteralOptions),
            ...categoriesOff(categories, styleLiteralCategoryOption),
          },
        ],
      },
    })),
    {
      // A single choice is ColorSwatchField or a NativeList choice row.
      files: ["src/features/**/*.tsx", "src/app/**/*.tsx"],
      excludeFiles: ["**/*.test.tsx"],
      rules: { "local/no-raw-radio-group": "error" },
    },
    {
      // Node has it, so no test sees that it is missing on the phone.
      files: ["src/**"],
      excludeFiles: [...testFiles, "src/test-support/**"],
      rules: {
        "no-restricted-properties": [
          "error",
          {
            property: "toSorted",
            message:
              "The JavaScript engine of the phone (Hermes) does not have it. Sort a copy.",
          },
        ],
      },
    },
    {
      // Colocated tests assert against literal UI strings on purpose.
      files: testFiles,
      rules: { "i18next/no-literal-string": "off" },
    },
  ],
})
