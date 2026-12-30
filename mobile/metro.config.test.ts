/** @jest-environment ./jest/node-environment.js */
import config from "./metro.config"

function loadConfigWithVariant(variant: string | undefined) {
  const prev = process.env.APP_VARIANT
  if (variant === undefined) delete process.env.APP_VARIANT
  else process.env.APP_VARIANT = variant
  try {
    let loaded!: typeof config
    jest.isolateModules(() => {
      loaded = jest.requireActual<typeof config>("./metro.config")
    })
    return loaded
  } finally {
    if (prev === undefined) delete process.env.APP_VARIANT
    else process.env.APP_VARIANT = prev
  }
}

function resolveWith(
  metroConfig: typeof config,
  moduleName: string,
  platform: string,
) {
  const fallback = jest.fn(() => ({
    type: "sourceFile" as const,
    filePath: `/resolved/${moduleName}`,
  }))
  const result = metroConfig.resolver!.resolveRequest!(
    { resolveRequest: fallback } as never,
    moduleName,
    platform,
  )
  return { result, fallback }
}

// Metro puts `cacheVersion` in the key of each cached file.
it("keeps the cached files of this checkout apart from those of the others", () => {
  expect(config.cacheVersion).toContain(__dirname)
})

it("drops Jetpack Compose on iOS and SwiftUI on Android while keeping native platform imports", () => {
  expect(resolveWith(config, "@expo/ui/jetpack-compose", "ios").result).toEqual(
    { type: "empty" },
  )
  expect(
    resolveWith(config, "@expo/ui/jetpack-compose/modifiers", "ios").result,
  ).toEqual({ type: "empty" })
  expect(
    resolveWith(config, "@expo/ui/swift-ui", "ios").fallback,
  ).toHaveBeenCalled()

  expect(resolveWith(config, "@expo/ui/swift-ui", "android").result).toEqual({
    type: "empty",
  })
  expect(
    resolveWith(config, "@expo/ui/swift-ui/modifiers", "android").result,
  ).toEqual({ type: "empty" })
  expect(
    resolveWith(config, "@expo/ui/jetpack-compose", "android").fallback,
  ).toHaveBeenCalled()
})

it("strips the accessibility probe only in production builds", () => {
  const prod = loadConfigWithVariant(undefined)
  const dev = loadConfigWithVariant("development")
  const perf = loadConfigWithVariant("perf")

  expect(
    resolveWith(
      prod,
      "@/test-support/owned-calendar/accessibility-probe",
      "ios",
    ).result,
  ).toEqual({ type: "empty" })
  expect(
    resolveWith(dev, "@/test-support/owned-calendar/accessibility-probe", "ios")
      .fallback,
  ).toHaveBeenCalled()
  expect(
    resolveWith(
      perf,
      "@/test-support/owned-calendar/accessibility-probe",
      "android",
    ).fallback,
  ).toHaveBeenCalled()
  expect(prod.cacheVersion).not.toBe(dev.cacheVersion)
})
