// The jest-expo preset owns the transform + transformIgnorePatterns that RN/Expo
// modules need; hand-rolling them is the failure mode the preset exists to prevent.

const expoPreset = require("jest-expo/jest-preset")

// @lyrolab/mobile-shared ships ESM only, behind an `import`-only exports map
// (its `runtime` entry is the OTA foreground-update controller). Jest resolves
// with `require` conditions and skips node_modules transforms, so the entry is
// mapped to its file and the package joins the preset's transform allowlist —
// the preset's own patterns are reused, not hand-rolled.
const ESM_ONLY_PACKAGES = ["@lyrolab/mobile-shared"]
const [presetNodeModulesPattern, ...presetIgnorePatterns] =
  expoPreset.transformIgnorePatterns
if (!presetNodeModulesPattern.includes("(?!(.pnpm|")) {
  throw new Error(
    "jest-expo changed its transformIgnorePatterns; update ESM_ONLY_PACKAGES wiring in jest.config.js",
  )
}

const [babelJest, babelOptions] = expoPreset.transform["\\.[jt]sx?$"]

/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // Local runs never saturate the machine (mobile/AGENTS.md → Local testing
  // rules); CI keeps Jest's default of one worker per spare runner core. Jest
  // rejects `maxWorkers: undefined`, so the key is only set outside CI.
  ...(process.env.CI ? {} : { maxWorkers: 2 }),
  transformIgnorePatterns: [
    presetNodeModulesPattern.replace(
      "(?!(.pnpm|",
      `(?!(.pnpm|${ESM_ONLY_PACKAGES.join("|")}|`,
    ),
    ...presetIgnorePatterns,
  ],
  // The React Compiler is off under Jest. It is on for these files, as in the app:
  // their tests check what the compiler keeps from one draw to the next.
  transform: {
    "/src/features/calendar/(data/events\\.ts|renderer/owned-calendar-(shell|focus)\\.tsx?)$":
      [
        babelJest,
        {
          ...babelOptions,
          caller: { ...babelOptions.caller, supportsReactCompiler: true },
        },
      ],
  },
  // Reanimated 4.7+ and Worklets 0.13+ require their Jest resolver so Jest
  // loads the JS/web-safe initializers instead of native-only entrypoints.
  resolver: "<rootDir>/jest/reanimated-resolver.js",
  // Jest 30's default testMatch includes .cjs/.mjs; those suites in perf/ and
  // scripts/ run directly under `node --test`, not Jest. So do the lint-rule
  // suites (`pnpm run test:lint-rules`): Oxlint's RuleTester is ESM with a
  // native parser binding.
  testPathIgnorePatterns: [
    "/node_modules/",
    "\\.(c|m)js$",
    "<rootDir>/tools/eslint-rules/",
  ],
  moduleNameMapper: {
    "^@lyrolab/mobile-shared/runtime$":
      "<rootDir>/node_modules/@lyrolab/mobile-shared/dist/runtime/index.js",
    // The `@/assets/*` path alias maps to ./assets (tsconfig), but the jest-expo
    // preset only derives `@/*` → ./src from baseUrl — so an asset require like
    // `@/assets/images/tabIcons/home.png` would resolve to the nonexistent
    // ./src/assets/… and fail. Map it explicitly (more specific, so it must
    // precede the preset's generic `@/*`). The png itself is stubbed by the
    // preset's asset transformer once the path resolves.
    "^@/assets/(.*)$": "<rootDir>/assets/$1",
    // Jest can't transform CSS (Metro/web concern); stub every CSS import.
    "\\.css$": "<rootDir>/jest/css-stub.js",
  },
  // Initialize i18next once for the whole suite, like the app does at startup,
  // so components under test resolve real translations instead of raw keys.
  // setup-firebase mocks the native @react-native-firebase modules suite-wide;
  // setup-db mocks the expo-sqlite / drizzle SQLite seam (no off-device JS);
  // setup-storage stubs react-native-nitro-modules so MMKV's built-in Jest
  // mock loads (its factory imports Nitro at module top level).
  //
  // setup-storage MUST precede setup-i18n: i18n init now reads the Settings
  // language preference through @/storage (getInitialLocale), so the MMKV mock
  // must be loadable before `import "@/i18n"` evaluates (TIM-130 / D5).
  setupFilesAfterEnv: [
    "<rootDir>/jest/setup-firebase.ts",
    "<rootDir>/jest/setup-db.ts",
    "<rootDir>/jest/setup-storage.ts",
    "<rootDir>/jest/setup-i18n.ts",
    // setup-localization aligns the jest-expo device timezone with the machine
    // zone so "system"-preference zone resolution matches device-local fixtures.
    "<rootDir>/jest/setup-localization.ts",
    // setup-splash mocks expo-splash-screen (native preventAutoHide/hideAsync,
    // hit at import + on mount) and AccessibilityInfo's reduced-motion read.
    "<rootDir>/jest/setup-splash.ts",
    // RN 0.88's Fabric findNodeHandle returns null for test-renderer refs;
    // assign deterministic tags per non-null mounted ref for focus tests.
    "<rootDir>/jest/setup-find-node-handle.ts",
    // setup-expo-ui mocks @expo/ui's native universal controls (no off-device
    // JS) so the Settings screen renders and its picker onValueChange can be
    // driven under Jest. After setup-storage/setup-i18n since the screen reaches
    // A1's hooks → @/storage + @/i18n (TIM-131 / D6).
    "<rootDir>/jest/setup-expo-ui.ts",
    // setup-expo-camera mocks expo-camera's native CameraView +
    // useCameraPermissions (no off-device JS) so the QR scanner renders and a
    // synthetic onBarcodeScanned can be driven through the real parser under Jest
    // (Phase-3 ship 3 — the camera can't be CI/Maestro-driven).
    "<rootDir>/jest/setup-expo-camera.ts",
    // react-native-pager-view is a native UIPageViewController/ViewPager2
    // bridge. Its mock renders every page and exposes the imperative methods so
    // tests drive production onPageSelected state without a native runtime.
    "<rootDir>/jest/setup-pager-view.ts",
    // Register Gesture Handler's Jest native mocks (v3 UI runtime bindings)
    // and Reanimated's supported Jest matchers/runtime before suites render
    // feature-owned UI-thread styles.
    "<rootDir>/jest/setup-gesture-handler.ts",
    "<rootDir>/jest/setup-reanimated.ts",
    // react-native-keyboard-controller is native-only; its shipped Jest mock
    // renders the keyboard-safe layouts as plain Views (runtime.md).
    "<rootDir>/jest/setup-keyboard-controller.ts",
  ],
  // Per-test wall-clock budget (ADR 044, TIM-273). Jest's 5 000 ms default is
  // sized for trivial units; this harness mounts real React Native trees under
  // coverage instrumentation. RN/Expo host components do their transform,
  // evaluation and host-component registration LAZILY on first render, so that
  // whole one-time cost is billed to whichever test happens to mount them
  // first. ADR 044 is the canonical record of the load-regime measurements and
  // sizing rationale. CI runs cold whenever the Jest cache misses (a new
  // lockfile or Jest/Babel config), so that headroom is what the gate sits on.
  //
  // This is a CAPACITY setting: it bounds how long a test may take to execute.
  // It is NEVER a tool for giving a failing query more chances to find an
  // element — no waitFor/findBy timeout, retry, or matcher is relaxed by it.
  testTimeout: 30000,
  // Tests are colocated as *.test.ts(x) next to the source they cover.
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    // Codegen-owned (Orval) — not hand-written, excluded from coverage like from lint.
    "!src/api/generated/**",
    // Type-only declaration files carry no runtime code to cover (the typed-key
    // augmentation, the migrations bundle types) — they would report 0% as pure
    // noise. Excluded with reason, not silently.
    "!src/**/*.d.ts",
    // E2E-covered, not unit-covered — by design:
    //  - src/api/config.ts: a build-time base-URL constant (no logic to unit);
    //    its resolution is proven end to end by the Maestro round-trip.
    //  - src/app/**: route entrypoints / layout wiring — thin `export default`
    //    re-exports over feature ui/ screens (route-screen rule) and the root layout;
    //    exercised by the Maestro app launch, not unit tests.
    // NOTE: src/api/mutator.ts is NO LONGER excluded — it now has a direct unit
    // test (mutator.test.ts, the one suite that does not mock the mutator) proving
    // the non-2xx → ApiError contract + the timeout/cancellation forwarding.
    "!src/api/config.ts",
    "!src/app/**",
    // Test-support only — jest fixtures imported by tests, never production code
    // (e.g. the calendar dense-week fixture, relocated out of the feature tree).
    "!src/test-support/**",
    // Native-seam one-liners — pure `expo-crypto.randomUUID` forwarders
    // (`newId` / `newEventId`). Real id minting is proven on-device by E2E.
    "!src/db/id.ts",
    "!src/features/**/{id,uid}.ts",
    // Static declarations, generated migration bundles, asset/token tables, and
    // dev-only gallery fixtures carry no business logic worth padding tests for.
    "!src/db/schema.ts",
    "!src/db/migrations/**",
    "!src/design/gallery/**",
    "!src/**/*.gallery.tsx",
    "!src/design/status/status-artwork.ts",
    "!src/features/changelog/data/catalog.ts",
    "!src/theme/typography.ts",
  ],
  // Coverage gate: protect real domain logic via directory-level aggregates
  // (not per-file globs) so 2-line hooks, wrappers, and static declarations
  // never force artificial coverage-padding tests.
  //  - 80% lines / 75% branches aggregated across src/storage/ and src/db/;
  //  - 75% lines / 70% branches aggregated across src/features/;
  //  - 70% lines / 65% branches global floor across all of src/.
  coverageThreshold: {
    global: { lines: 70, branches: 65 },
    "./src/features/": { lines: 75, branches: 70 },
    "./src/storage/": { lines: 80, branches: 75 },
    "./src/db/": { lines: 80, branches: 75 },
  },
}
