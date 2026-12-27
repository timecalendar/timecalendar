import { act, renderHook } from "@testing-library/react-native"

import { remove, setString, STORAGE_KEYS } from "@/storage"

import { useIsRepeatOffered } from "./use-is-repeat-offered"

jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))

const says = (repeat: unknown) => ({
  sync: { enabled: true, minimumVersion: null },
  signIn: { offered: true, minimumVersion: null },
  newAccounts: { enabled: true },
  repeat,
})
const keep = (value: unknown) =>
  setString(STORAGE_KEYS.clientConfiguration, JSON.stringify(value))

beforeEach(() => remove(STORAGE_KEYS.clientConfiguration))

it("is closed until a server says something", async () => {
  const { result } = await renderHook(() => useIsRepeatOffered())
  expect(result.current).toBe(false)
})

it.each([
  ["open for every version", { offered: true, minimumVersion: null }, true],
  ["open from this version", { offered: true, minimumVersion: "4.0.0" }, true],
  [
    "open from a later version",
    { offered: true, minimumVersion: "4.1.0" },
    false,
  ],
  ["closed", { offered: false, minimumVersion: null }, false],
])("follows a switch that is %s", async (_name, repeat, isOffered) => {
  keep(says(repeat))
  const { result } = await renderHook(() => useIsRepeatOffered())
  expect(result.current).toBe(isOffered)
})

it("is closed when an older server does not know the switch", async () => {
  const { repeat: _, ...older } = says(null)
  keep(older)
  const { result } = await renderHook(() => useIsRepeatOffered())
  expect(result.current).toBe(false)
})

it("opens on the screen that shows once the server opens it", async () => {
  const { result } = await renderHook(() => useIsRepeatOffered())
  await act(() => keep(says({ offered: true, minimumVersion: null })))
  expect(result.current).toBe(true)
})
