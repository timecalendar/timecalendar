import { describe, expect, it } from "vitest"
import { NAMESPACES, SUPPORTED_LANGUAGES } from "@/locales"
import { allResources as resources } from "@/test/allLocales"

// "Synchroniser" ("sync") is kept for a student's account. Fetching the
// timetable from the school is "actualiser" ("refresh").

/**
 * The messages that may use the word, as `namespace:key`, each with the reason.
 * All are about the account: its own catalog, on screens behind the sign-in
 * switch, and what we publish about it, which nobody sees before
 * `ACCOUNT_TEXTS_DATE` (client-core) is set.
 */
const ALLOWED: Readonly<Record<string, string>> = {
  "about:openSource.bodyWithAccount": "What the account does with the data",
  "home:privacy.bodyWithAccount": "What the account does with the data",
  "privacyPolicy:account.deletion.body":
    "Account and sync, a screen of the app",
  "privacyPolicy:legalBases.items.account":
    "What the account does with the data",
  "privacyPolicy:server.logs.bodyWithAccount":
    "What the account does with the data",
  "privacyPolicy:summary.points.onDeviceUnlessAccount":
    "What the account does with the data",
  "support:deletion.items.inApp": "Account and sync, a screen of the app",
  "support:lostNotes.items.sameAccount":
    "Account and sync, a screen of the app",
  "support:lostNotes.items.waiting": "Account and sync, a screen of the app",
  "support:signIn.items.lostPhone": "Account and sync, a screen of the app",
  "account:title": "The name of the screen",
  "account:paused": "The account needs the student",
  "account:otherDevices.body": "The other devices leave the account",
  "account:joining.emptyHelp": "Names the screen of the other device",
  "account:state.upToDate": "The last exchange with the account",
  "account:state.upToDateOn": "The last exchange with the account",
  "account:state.pausedTitle": "The exchange with the account failed",
  "account:state.restSynced": "The account refused an item",
  "account:state.updateRequired": "The account waits for an update",
  "account:state.updateRequiredUnsaved": "The account waits for an update",
  "account:state.itemsRefused": "The account refused an item",
  "account:state.itemsNotSynced": "The account refused an item",
  "account:refused.other": "The account refused an item",
  "account:state.pausedSince": "The session has ended",
  "account:state.notStarted": "The account lost the data",
  "account:state.notStartedUnsaved": "The account lost the data",
  "account:state.resume": "The account lost the data",
  "account:storage.paused": "The account needs the student",
  "account:tooLong.saved": "The account cannot take a class",
  "account:tooLong.hint": "The account refused an item",
}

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
