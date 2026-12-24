import en from "./locales/en.json"
import fr from "./locales/fr.json"

// "Synchroniser" ("sync") is kept for a student's account. Fetching the
// timetable from the school is "actualiser" ("refresh").

/** The texts of the account's own screens, one group per ticket. */
const ACCOUNT_GROUP = "account."

/**
 * The messages of other screens that may use the word, each with the reason.
 * None today: no other screen mentions the account.
 */
const ALLOWED: Readonly<Record<string, string>> = {}

const RESERVED_WORD = /sync/i

const keysUsingTheWord = (messages: Record<string, string>): string[] =>
  Object.entries(messages)
    .filter(
      ([key, text]) =>
        !key.startsWith(ACCOUNT_GROUP) && RESERVED_WORD.test(text),
    )
    .map(([key]) => key)

describe("the word kept for the account", () => {
  it.each([
    ["French", fr],
    ["English", en],
  ])(
    "%s uses it only on the account's screens and in allowed keys",
    (_language, messages) => {
      expect(
        keysUsingTheWord(messages).filter((key) => !(key in ALLOWED)),
      ).toEqual([])
    },
  )

  it("lists only keys that still use it", () => {
    const used = new Set([...keysUsingTheWord(fr), ...keysUsingTheWord(en)])
    expect(Object.keys(ALLOWED).filter((key) => !used.has(key))).toEqual([])
  })
})
