import { deriveUpdateInfo, readUpdateInfo } from "./update-info"

const mockUpdates = {
  isEnabled: true,
  isEmbeddedLaunch: false,
  updateId: "8f3c2a1b-1111-2222-3333-444455556666" as string | null,
  channel: "preview" as string | null,
  runtimeVersion: "1ec41fdc03dd201ea00b631f493af10d6a0b02cd" as string | null,
  createdAt: new Date("2026-12-11T08:01:00.000Z") as Date | null,
}

jest.mock("expo-updates", () => ({
  get isEnabled() {
    return mockUpdates.isEnabled
  },
  get isEmbeddedLaunch() {
    return mockUpdates.isEmbeddedLaunch
  },
  get updateId() {
    return mockUpdates.updateId
  },
  get channel() {
    return mockUpdates.channel
  },
  get runtimeVersion() {
    return mockUpdates.runtimeVersion
  },
  get createdAt() {
    return mockUpdates.createdAt
  },
}))

describe("deriveUpdateInfo", () => {
  it("reports an OTA update with id, timestamp, channel and runtime version", () => {
    const published = new Date("2026-12-11T08:01:00.000Z")
    expect(
      deriveUpdateInfo({
        isEnabled: true,
        isEmbeddedLaunch: false,
        updateId: "  8f3c2a1b-1111-2222-3333-444455556666  ",
        channel: " preview ",
        runtimeVersion: " 1ec41fdc ",
        createdAt: published,
      }),
    ).toEqual({
      update: {
        kind: "ota",
        id: "8f3c2a1b-1111-2222-3333-444455556666",
        createdAt: published,
      },
      channel: { kind: "named", name: "preview" },
      runtimeVersion: { kind: "known", value: "1ec41fdc" },
    })
  })

  it("reports embedded when launched from the embedded bundle", () => {
    expect(
      deriveUpdateInfo({
        isEnabled: true,
        isEmbeddedLaunch: true,
        updateId: "some-id",
        channel: "production",
        runtimeVersion: "1ec41fdc",
        createdAt: new Date("2026-12-11T08:01:00.000Z"),
      }),
    ).toEqual({
      update: { kind: "embedded" },
      channel: { kind: "named", name: "production" },
      runtimeVersion: { kind: "known", value: "1ec41fdc" },
    })
  })

  it("reports embedded and updates off when expo-updates is disabled", () => {
    expect(
      deriveUpdateInfo({
        isEnabled: false,
        isEmbeddedLaunch: false,
        updateId: "some-id",
        channel: "preview",
        runtimeVersion: null,
        createdAt: null,
      }),
    ).toEqual({
      update: { kind: "embedded" },
      channel: { kind: "off" },
      runtimeVersion: { kind: "unknown" },
    })
  })

  it("falls back to embedded and unknown for blank fields or invalid dates", () => {
    expect(
      deriveUpdateInfo({
        isEnabled: true,
        isEmbeddedLaunch: false,
        updateId: "   ",
        channel: "  ",
        runtimeVersion: "",
        createdAt: new Date("invalid"),
      }),
    ).toEqual({
      update: { kind: "embedded" },
      channel: { kind: "unknown" },
      runtimeVersion: { kind: "unknown" },
    })

    expect(
      deriveUpdateInfo({
        isEnabled: true,
        isEmbeddedLaunch: false,
        updateId: "ota-1",
        channel: "preview",
        runtimeVersion: "rt-1",
        createdAt: new Date("invalid"),
      }),
    ).toEqual({
      update: { kind: "ota", id: "ota-1", createdAt: null },
      channel: { kind: "named", name: "preview" },
      runtimeVersion: { kind: "known", value: "rt-1" },
    })
  })
})

describe("readUpdateInfo", () => {
  it("reads the current expo-updates runtime values", () => {
    expect(readUpdateInfo()).toEqual({
      update: {
        kind: "ota",
        id: "8f3c2a1b-1111-2222-3333-444455556666",
        createdAt: new Date("2026-12-11T08:01:00.000Z"),
      },
      channel: { kind: "named", name: "preview" },
      runtimeVersion: {
        kind: "known",
        value: "1ec41fdc03dd201ea00b631f493af10d6a0b02cd",
      },
    })
  })
})
