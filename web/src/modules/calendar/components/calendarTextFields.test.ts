import { describe, expect, it } from "vitest"

// Every text a student types in the calendar goes through one field, which asks
// the browser to keep nothing. The search has its own look, and says it itself.

const sources = import.meta.glob<string>(
  ["../**/*.tsx", "!../**/*.{test,stories}.tsx"],
  { query: "?raw", import: "default", eager: true },
)
const SHARED_FIELD = "./CalendarTextFieldUI.tsx"

const OTHER_FIELDS =
  /@mui\/material\/(TextField|OutlinedInput|FilledInput|Input|Autocomplete)"|\bTextField\b[^"]*"@mui\/material"|<(input|textarea)\b|contentEditable/

/** Nobody can type in these: each of their fields opens a list. */
const LISTS: Readonly<Record<string, string>> = {
  "./PersonalEvents/Repeat/CustomRepeatPage.tsx":
    "the unit: day, week, month or year",
  "./PersonalEvents/Repeat/RepeatChoiceField.tsx": "the lines of Répéter",
}

describe("the text fields of the calendar", () => {
  it("are all the shared one", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
    const others = Object.entries(sources)
      .filter(
        ([file, code]) => file !== SHARED_FIELD && OTHER_FIELDS.test(code),
      )
      .map(([file]) => file)
    expect(others.toSorted()).toEqual(Object.keys(LISTS).toSorted())
  })

  it.each(Object.keys(LISTS))("are not in %s, which has lists", (file) => {
    const code = sources[file] ?? ""
    const lists = /<TextField\s+select\s/g
    expect(code).toMatch(lists)
    // Without its lists, it is a file like the others.
    const left = code
      .replace(lists, "")
      .replace('import TextField from "@mui/material/TextField"', "")
    expect(left).not.toMatch(OTHER_FIELDS)
    expect(left).not.toContain("<TextField")
  })

  it("ask the browser to keep nothing", () => {
    expect(sources[SHARED_FIELD]).toContain('autoComplete="off"')
    const bare = Object.entries(sources).filter(([, code]) =>
      code.includes("<InputBase"),
    )
    expect(bare.length).toBeGreaterThan(0)
    for (const [file, code] of bare)
      expect(code, file).toContain('autoComplete: "off"')
  })
})
