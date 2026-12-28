// What the file of MMKV 2.4 does with its bytes (Core/MMKV_IO.cpp): it adds each value at
// the end, writes all of them again from the start when there is no room, and leaves the
// bytes behind them as they were. A removal is one more value to add: without room, it
// says no, and the value stays.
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
  const lengthOfAll = () =>
    [...file.values].reduce(
      (length, [key, value]) => length + `${key}=${value};`.length,
      0,
    )
  const add = (text: string): boolean => {
    if (file.used + text.length >= file.bytes.length) {
      const needed = lengthOfAll() + text.length
      if (needed >= file.bytes.length && file.isFull) return false
      while (needed >= file.bytes.length)
        file.bytes += "\0".repeat(file.bytes.length)
      writeAll()
    }
    write(text)
    return true
  }
  return {
    createMMKV: () => ({
      get byteSize() {
        return file.used
      },
      getString: (key: string) => file.values.get(key),
      set: (key: string, value: string) => {
        if (!add(`${key}=${value};`)) throw new Error("Failed to set value")
        file.values.set(key, value)
      },
      remove: (key: string) =>
        file.values.has(key) && add(`${key};`) && file.values.delete(key),
      contains: (key: string) => file.values.has(key),
      getAllKeys: () => [...file.values.keys()],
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
const {
  clearBackendBoundStorage,
  getString,
  overwriteRemovedValues,
  remove,
  setString,
} = jest.requireActual<typeof import("./index")>("./index")

const KEY = "search.recentQueries"
const FILLER_KEY = "leavingAccount.filler"
const KEPT = ["settings.themePreference", "legacyMigration.nativeEdits.v1"]

beforeEach(() => {
  mockFile.isFull = false
  mockFile.bytes = "\0".repeat(mockPage)
  mockFile.used = 0
  mockFile.values.clear()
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

it("does not count the filler of a try that was cut", () => {
  overwriteRemovedValues()
  const add = jest.spyOn(mockFile.values, "set")
  const longest = () =>
    Math.max(...add.mock.calls.map(([, value]) => value.length))
  overwriteRemovedValues()
  const usual = longest()
  add.mockClear()

  mockFile.values.set(FILLER_KEY, "0".repeat(100_000))
  add.mockClear()
  overwriteRemovedValues()

  // `trim` leaves a file of one page as it is.
  expect(longest()).toBeLessThan(usual + 2 * mockPage)
  expect([...mockFile.values.keys()]).toEqual(KEPT)
  add.mockRestore()
})

it("does not say that a value is gone when a full phone refused its removal", () => {
  // Not one byte is free for the removal.
  setString(KEY, "R".repeat(mockPage - mockFile.used - `${KEY}=;`.length - 1))
  mockFile.isFull = true

  expect(clearBackendBoundStorage).toThrow("A value was not removed")
  expect(getString(KEY)).toBeDefined()

  mockFile.isFull = false
  clearBackendBoundStorage()
  expect([...mockFile.values.keys()]).toEqual(KEPT)
})
