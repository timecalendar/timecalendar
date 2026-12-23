import { Platform } from "react-native"

import { readClientHeader } from "./client-header"

const mockApplication: { version: string | null; build: string | null } = {
  version: null,
  build: null,
}
const mockUpdates: { isEnabled: boolean; channel: string | null } = {
  isEnabled: true,
  channel: null,
}

jest.mock("expo-application", () => ({
  get nativeApplicationVersion() {
    return mockApplication.version
  },
  get nativeBuildVersion() {
    return mockApplication.build
  },
}))
jest.mock("expo-updates", () => ({
  get isEnabled() {
    return mockUpdates.isEnabled
  },
  get channel() {
    return mockUpdates.channel
  },
}))

afterEach(() => jest.restoreAllMocks())

it.each(["ios", "android"] as const)("names a store build on %s", (os) => {
  jest.replaceProperty(Platform, "OS", os)
  Object.assign(mockApplication, { version: "4.0.0", build: "57" })
  Object.assign(mockUpdates, { isEnabled: true, channel: "production" })

  expect(readClientHeader()).toBe(
    `TimeCalendar/4.0.0 (${os}; build=57; channel=production)`,
  )
})

it("leaves out what a development build does not have", () => {
  jest.replaceProperty(Platform, "OS", "android")
  Object.assign(mockApplication, { version: null, build: null })
  Object.assign(mockUpdates, { isEnabled: false, channel: null })

  expect(readClientHeader()).toBe("TimeCalendar/unknown (android)")
})

it("leaves out what a header cannot hold", () => {
  jest.replaceProperty(Platform, "OS", "ios")
  Object.assign(mockApplication, { version: "4.0.0\nx", build: "5 7" })
  Object.assign(mockUpdates, { isEnabled: true, channel: "bêta" })

  expect(readClientHeader()).toBe("TimeCalendar/unknown (ios)")
})
