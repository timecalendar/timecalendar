import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { hideAsync } from "expo-splash-screen"
import { StyleSheet, Text } from "react-native"

import {
  isBackendRuntimeReady,
  setBackendRuntimeReady,
} from "@/config/backend-runtime"
import { setCrashlyticsAttributes } from "@/firebase"
import { clearBackendResetJournal, readBackendResetJournal } from "@/storage"

import { EnvironmentRuntimeGate } from "./environment-runtime-gate"

let mockScheme: "light" | "dark" = "light"
const mockStatusBar = jest.fn()
jest.mock("expo-status-bar", () => ({
  StatusBar: (props: { style: string }) => {
    mockStatusBar(props)
    return null
  },
}))
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

const mockEnvironment = "preprod"
const mockRecover = jest.fn()
let mockCapability = "development"

jest.mock("@/features/environment/data/runtime", () => ({
  getBackendEnvironmentCapability: () => mockCapability,
}))

jest.mock("@/features/environment/data/store", () => ({
  useEffectiveBackendEnvironment: () => mockEnvironment,
}))

jest.mock("@/features/environment/data/switch", () => ({
  recoverBackendEnvironmentSwitch: (...args: unknown[]) => mockRecover(...args),
}))

jest.mock("@/storage", () => ({
  readBackendResetJournal: jest.fn(),
  clearBackendResetJournal: jest.fn(),
}))

jest.mock("@/firebase", () => ({
  setCrashlyticsAttributes: jest.fn(),
}))

const mockReadJournal = readBackendResetJournal as jest.Mock
const mockAttributes = setCrashlyticsAttributes as jest.Mock

beforeEach(() => {
  mockScheme = "light"
  mockCapability = "development"
  ;(clearBackendResetJournal as jest.Mock).mockReset()
  ;(hideAsync as jest.Mock).mockClear()
  mockRecover.mockReset().mockResolvedValue("switched")
  mockReadJournal.mockReset().mockReturnValue({ state: "absent" })
  mockAttributes.mockReset().mockResolvedValue(undefined)
  setBackendRuntimeReady(true)
})

it("mounts children only with no journal and records safe diagnostics", async () => {
  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )
  expect(screen.getByText("normal routes")).toBeTruthy()
  await waitFor(() =>
    expect(mockAttributes).toHaveBeenCalledWith({
      backendEnvironment: "preprod",
    }),
  )
})

it("blocks children and resumes a valid cold-start journal", async () => {
  const journal = { version: 1, current: "preprod", target: "production" }
  mockReadJournal.mockReturnValue({ state: "valid", journal })

  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )

  expect(screen.queryByText("normal routes")).toBeNull()
  expect(
    screen.getByRole("progressbar", { name: "Finishing environment switch…" }),
  ).toBeTruthy()
  await waitFor(() => expect(mockRecover).toHaveBeenCalledWith(journal))
})

it("fails malformed journals closed and exposes an accessible retry", async () => {
  mockReadJournal.mockReturnValue({ state: "malformed" })
  mockRecover.mockRejectedValueOnce(new Error("reset failed"))

  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )

  await waitFor(() =>
    expect(screen.getByText("Environment switch incomplete")).toBeTruthy(),
  )
  expect(screen.queryByText("normal routes")).toBeNull()
  expect(
    screen.getByTestId("backend-environment-retry").props.accessibilityRole,
  ).toBe("button")

  fireEvent.press(screen.getByTestId("backend-environment-retry"))
  await waitFor(() => expect(mockRecover).toHaveBeenCalledTimes(2))
})

it("keeps progress neutral and renders dark recovery before navigation providers", async () => {
  mockScheme = "dark"
  mockReadJournal.mockReturnValue({ state: "malformed" })
  mockRecover.mockReturnValue(new Promise(() => {}))
  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )
  expect(screen.queryByRole("alert")).toBeNull()
  expect(screen.queryByTestId("backend-environment-retry")).toBeNull()
  const owner = screen.getByTestId("backend-environment-recovery").parent!
  expect(StyleSheet.flatten(owner.props.style).backgroundColor).toBe("#000000")
})

it("owns a theme-matched status bar and a readable lane while blocked", async () => {
  mockScheme = "dark"
  mockReadJournal.mockReturnValue({ state: "malformed" })
  mockRecover.mockReturnValue(new Promise(() => {}))
  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )
  expect(mockStatusBar).toHaveBeenLastCalledWith({ style: "light" })
  expect(screen.getByTestId("backend-environment-lane")).toBeOnTheScreen()
})

it("releases the native splash so recovery and its retry are visible", async () => {
  mockReadJournal.mockReturnValue({ state: "malformed" })
  mockRecover.mockRejectedValueOnce(new Error("reset failed"))
  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )
  await waitFor(() =>
    expect(screen.getByTestId("backend-environment-retry")).toBeTruthy(),
  )
  expect(hideAsync).toHaveBeenCalled()
})

it("leaves the native splash to the app when no recovery is needed", async () => {
  await render(
    <EnvironmentRuntimeGate>
      <Text>normal routes</Text>
    </EnvironmentRuntimeGate>,
  )
  expect(hideAsync).not.toHaveBeenCalled()
})

it.each(["malformed", "valid"] as const)(
  "drops a %s journal in production builds without any reset",
  async (state) => {
    mockCapability = "production"
    setBackendRuntimeReady(false)
    mockReadJournal.mockReturnValue(
      state === "valid"
        ? {
            state,
            journal: {
              version: 1,
              current: "production",
              target: "production",
            },
          }
        : { state },
    )
    await render(
      <EnvironmentRuntimeGate>
        <Text>normal routes</Text>
      </EnvironmentRuntimeGate>,
    )
    expect(screen.getByText("normal routes")).toBeTruthy()
    expect(clearBackendResetJournal).toHaveBeenCalledTimes(1)
    expect(isBackendRuntimeReady()).toBe(true)
    expect(mockRecover).not.toHaveBeenCalled()
  },
)
