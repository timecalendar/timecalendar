import en from "./locales/en.json"
import fr from "./locales/fr.json"

// "Synchroniser" ("sync") is kept for a student's account. Fetching the
// timetable from the school is "actualiser" ("refresh").

/**
 * The messages that may use the word, each with the reason.
 * None today: the app has no account.
 */
const ALLOWED: Readonly<Record<string, string>> = {}

const RESERVED_WORD = /sync/i

const keysUsingTheWord = (messages: Record<string, string>): string[] =>
  Object.entries(messages)
    .filter(([, text]) => RESERVED_WORD.test(text))
    .map(([key]) => key)

describe("the word kept for the account", () => {
  it.each([
    ["French", fr],
    ["English", en],
  ])("%s uses it only in allowed keys", (_language, messages) => {
    expect(
      keysUsingTheWord(messages).filter((key) => !(key in ALLOWED)),
    ).toEqual([])
  })

  it("lists only keys that still use it", () => {
    const used = new Set([...keysUsingTheWord(fr), ...keysUsingTheWord(en)])
    expect(Object.keys(ALLOWED).filter((key) => !used.has(key))).toEqual([])
  })
})
