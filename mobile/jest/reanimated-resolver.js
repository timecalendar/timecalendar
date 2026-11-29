// Reanimated 4.7+ and Worklets 0.13+ require their Jest resolvers so Jest
// avoids native-only entrypoints (e.g. initializers.native.ts). However,
// react-native-worklets/jest/resolver checks `basedir.includes('react-native-worklets')`,
// which under pnpm falsely matches `node_modules/.pnpm/react-native-reanimated@4.7.1_react-native-worklets@0.13.0_...`
// and strips `.native` extensions from all of Reanimated (loading web ReducedMotion.ts).
// Match only the actual package path segment instead.
const path = require("node:path")

const WEB_ONLY_IN_JEST = new Set([
  "initializers",
  "mutables",
  "mappers",
  "ConfigHelper",
  "UpdateLayoutAnimations",
  "useAnimatedRef",
  "useAnimatedStyle",
  "WorkletEventHandler",
  "JSPropsUpdater",
  "updateProps",
  "util",
  "css/component/AnimatedComponent",
])

const REANIMATED_SEGMENT = `${path.sep}node_modules${path.sep}react-native-reanimated`
const WORKLETS_SEGMENT = `${path.sep}node_modules${path.sep}react-native-worklets`

const isInsidePackage = (basedir, segment) =>
  basedir.endsWith(segment) || basedir.includes(`${segment}${path.sep}`)

/** @type {import('jest-resolve').SyncResolver} */
module.exports = (request, options) => {
  const basename = request.split("/").pop()
  const isWebOnlyReanimated =
    request.startsWith(".") &&
    isInsidePackage(options.basedir, REANIMATED_SEGMENT) &&
    [...WEB_ONLY_IN_JEST].some((entry) =>
      entry.includes("/") ? request.endsWith(entry) : basename === entry,
    )

  const isWorklets =
    isInsidePackage(options.basedir, WORKLETS_SEGMENT) ||
    request === "react-native-worklets" ||
    request.startsWith("react-native-worklets/")

  if (isWebOnlyReanimated || isWorklets) {
    return options.defaultResolver(request, {
      ...options,
      extensions: options.extensions?.filter((ext) => !ext.includes("native")),
    })
  }

  return options.defaultResolver(request, options)
}
