// What the file of MMKV 2.4 does with its bytes (Core/MMKV_IO.cpp): it adds each value at
// the end, writes all of them again from the start when there is no room, and leaves the
// bytes behind them as they were.
const mockPage = 4096
const mockFile = {
  bytes: "\0".repeat(mockPage),
  used: 0,
  values: new Map<string, string>(),
  isFull: false,
}

jest.mock("react-native-mmkv", () => {
  const file = mockFile
  const write = (text: string) => {
    file.bytes =
      file.bytes.slice(0, file.used) +
      text +
      file.bytes.slice(file.used + text.length)
    file.used += text.length
  }
  const writeAll = () => {
    file.used = 0
    for (const [key, value] of file.values) write(`${key}=${value};`)
  }
  const add = (text: string) => {
    if (file.used + text.length >= file.bytes.length) {
      if (file.isFull) throw new Error("Failed to set value")
      writeAll()
      while (file.used + text.length >= file.bytes.length)
        file.bytes += "\0".repeat(file.bytes.length)
    }
    write(text)
  }
  return {
    createMMKV: () => ({
      get byteSize() {
        return file.used
      },
      getString: (key: string) => file.values.get(key),
      set: (key: string, value: string) => {
        add(`${key}=${value};`)
        file.values.set(key, value)
      },
      remove: (key: string) => {
        if (file.values.delete(key)) add(`${key};`)
      },
      trim: () => {
        if (file.bytes.length <= mockPage) return
        writeAll()
        while (file.bytes.length > Math.max(2 * file.used, mockPage))
          file.bytes = file.bytes.slice(0, file.bytes.length / 2)
      },
    }),
  }
})

// The setup of the suite has loaded the storage before the mock above.
jest.resetModules()
const { getString, overwriteRemovedValues, remove, setString } =
  jest.requireActual<typeof import("./index")>("./index")

const KEY = "search.recentQueries"
const KEPT = ["settings.themePreference", "legacyMigration.nativeEdits.v1"]

beforeEach(() => {
  mockFile.isFull = false
  setString("settings.themePreference", "dark")
})

it.each([10, 3_000, 100_000])(
  "leaves no old value in the file, and every value that stays (%i letters)",
  (length) => {
    setString(KEY, "Replaced " + "a".repeat(length))
    setString(KEY, "Removed " + "b".repeat(length))
    remove(KEY)
    expect(mockFile.bytes).toContain("Removed")

    overwriteRemovedValues()

    expect(mockFile.bytes).not.toContain("Replaced")
    expect(mockFile.bytes).not.toContain("Removed")
    expect([...mockFile.values.keys()]).toEqual(KEPT)
    expect(getString("settings.themePreference")).toBe("dark")
    expect(mockFile.bytes).toHaveLength(mockPage)
  },
)

it("says so when the file cannot grow, and loses nothing that stays", () => {
  setString(KEY, "Removed")
  remove(KEY)
  mockFile.isFull = true

  expect(overwriteRemovedValues).toThrow("Failed to set value")

  expect(getString("settings.themePreference")).toBe("dark")
  expect([...mockFile.values.keys()]).toEqual(KEPT)
})
