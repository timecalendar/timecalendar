// Created for Drizzle's Expo migration bundling: Metro must resolve .sql as a
// source extension so the generated migration files bundle. Otherwise this is
// the Expo default (getDefaultConfig), with a cache key per checkout (below).
const { getDefaultConfig } = require("expo/metro-config")

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

config.resolver.sourceExts.push("sql")

// Defer module factory evaluation until first use so cold start only executes
// modules needed for Frame 1 instead of every reachable screen in the bundle.
// Requires experimentalImportSupport: false so Babel lowers ESM imports to
// require() calls that Metro's inline-requires transform can inline safely.
const previousGetTransformOptions = config.transformer?.getTransformOptions
config.transformer = {
  ...config.transformer,
  getTransformOptions: async (entryPoints, options, getDependenciesOf) => {
    const previous = previousGetTransformOptions
      ? await previousGetTransformOptions(
          entryPoints,
          options,
          getDependenciesOf,
        )
      : {}
    return {
      ...previous,
      transform: {
        ...previous?.transform,
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }
  },
}

// Matches `app.config.ts` (`isDev`): development and profileable perf builds
// keep the accessibility probe fixture; production store builds strip it.
const isDevOrPerfBuild =
  process.env.APP_VARIANT === "development" ||
  process.env.APP_VARIANT === "perf"

const isPlatformMismatchExpoUi = (moduleName, platform) =>
  (platform === "ios" &&
    (moduleName === "@expo/ui/jetpack-compose" ||
      moduleName.startsWith("@expo/ui/jetpack-compose/"))) ||
  (platform === "android" &&
    (moduleName === "@expo/ui/swift-ui" ||
      moduleName.startsWith("@expo/ui/swift-ui/")))

const isDevOnlyAccessibilityProbe = (moduleName) =>
  !isDevOrPerfBuild &&
  (moduleName === "@/test-support/owned-calendar/accessibility-probe" ||
    moduleName.endsWith("/test-support/owned-calendar/accessibility-probe"))

// Drop platform-mismatched `@expo/ui` subtrees (Jetpack Compose on iOS,
// SwiftUI on Android — all call sites are already Platform.OS-gated with zero
// module-level evaluation) and the dev-only accessibility probe fixture in
// production bundles, while keeping Jest tests able to exercise both platforms.
const upstreamResolveRequest = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    isPlatformMismatchExpoUi(moduleName, platform) ||
    isDevOnlyAccessibilityProbe(moduleName)
  ) {
    return { type: "empty" }
  }
  if (upstreamResolveRequest) {
    return upstreamResolveRequest(context, moduleName, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

// All checkouts of a computer share Metro's cache and pnpm's store, and Metro's
// key has no trace of the checkout. But some cached results belong to one: the
// folder of the pages (expo-router/_ctx), the folder of .env.local in development
// (expo/virtual/env), the text of the migrations. Without this line, a build can
// have the pages, the server address or the migrations of another checkout.
// --reset-cache is no answer: Expo ignores it when CI is set.
config.cacheVersion = `${config.cacheVersion}:${__dirname}:${isDevOrPerfBuild ? "dev" : "prod"}`

module.exports = config
