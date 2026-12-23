import { describe, expect, it } from "vitest"
import { NAMESPACES, SUPPORTED_LANGUAGES, resources } from "@/locales"

// "Synchroniser" ("sync") is kept for a student's account. Fetching the
// timetable from the school is "actualiser" ("refresh").

/**
 * The messages that may use the word, as `namespace:key`, each with the reason.
 * None today: the website has no account.
 */
const ALLOWED: Readonly<Record<string, string>> = {}

const RESERVED_WORD = /sync/i

const messages = (node: unknown, path: string): [string, string][] => {
  if (typeof node === "string") return [[path, node]]
  return Object.entries(node as Record<string, unknown>).flatMap(
    ([key, value]) =>
      messages(value, path.endsWith(":") ? path + key : `${path}.${key}`),
  )
}

const usingTheWord = (language: (typeof SUPPORTED_LANGUAGES)[number]) =>
  NAMESPACES.flatMap((ns) =>
    messages(resources[language][ns], `${ns}:`),
  ).filter(([, text]) => RESERVED_WORD.test(text))

describe("the word kept for the account", () => {
  it.each(SUPPORTED_LANGUAGES)(
    "%s uses it only in allowed keys",
    (language) => {
      expect(
        usingTheWord(language).filter(([key]) => !(key in ALLOWED)),
      ).toEqual([])
    },
  )

  it("lists only keys that still use it", () => {
    const keys = new Set(
      SUPPORTED_LANGUAGES.flatMap(usingTheWord).map(([key]) => key),
    )
    expect(Object.keys(ALLOWED).filter((key) => !keys.has(key))).toEqual([])
  })
})
