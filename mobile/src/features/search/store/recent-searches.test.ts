import { act, renderHook } from "@testing-library/react-native"

import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

import {
  clearRecentSearches,
  getRecentSearches,
  MAX_RECENT_SEARCHES,
  parseRecentSearches,
  recordRecentSearch,
  removeRecentSearch,
  useRecentSearches,
  withRecentSearch,
} from "./recent-searches"

const KEY = STORAGE_KEYS.recentSearches

beforeEach(() => remove(KEY))

describe("parseRecentSearches", () => {
  it("reads missing, malformed and wrong-shape values as empty", () => {
    expect(parseRecentSearches(undefined)).toEqual([])
    expect(parseRecentSearches("{not json")).toEqual([])
    expect(parseRecentSearches('{"a":1}')).toEqual([])
    expect(parseRecentSearches('["ok", 2]')).toEqual([])
  })

  it("trims, drops blanks and caps", () => {
    expect(
      parseRecentSearches(JSON.stringify([" a ", "", "b", "c", "d", "e", "f"])),
    ).toEqual(["a", "b", "c", "d", "e"])
  })
})

describe("withRecentSearch", () => {
  it("puts the newest first and dedupes accent/case-insensitively", () => {
    expect(withRecentSearch(["Maths", "Économie"], "  economie ")).toEqual([
      "economie",
      "Maths",
    ])
  })

  it("caps the history", () => {
    const history = ["1", "2", "3", "4", "5"]
    expect(withRecentSearch(history, "6")).toHaveLength(MAX_RECENT_SEARCHES)
    expect(withRecentSearch(history, "6")[0]).toBe("6")
  })

  it("ignores blank and oversized queries", () => {
    expect(withRecentSearch(["a"], "   ")).toEqual(["a"])
    expect(withRecentSearch(["a"], "x".repeat(81))).toEqual(["a"])
  })
})

describe("the persisted store", () => {
  it("records, removes and clears", () => {
    recordRecentSearch("Maths")
    recordRecentSearch("Chimie")
    expect(getRecentSearches()).toEqual(["Chimie", "Maths"])
    removeRecentSearch("Maths")
    expect(getRecentSearches()).toEqual(["Chimie"])
    clearRecentSearches()
    expect(getString(KEY)).toBeUndefined()
  })

  it("skips the write when nothing changes", () => {
    recordRecentSearch("Maths")
    const before = getString(KEY)
    recordRecentSearch(" ")
    expect(getString(KEY)).toBe(before)
  })

  it("survives a corrupt stored value", () => {
    setString(KEY, "corrupt")
    recordRecentSearch("Maths")
    expect(getRecentSearches()).toEqual(["Maths"])
  })

  it("is reactive", async () => {
    const { result } = await renderHook(() => useRecentSearches())
    expect(result.current).toEqual([])
    await act(async () => recordRecentSearch("Physique"))
    expect(result.current).toEqual(["Physique"])
  })
})
