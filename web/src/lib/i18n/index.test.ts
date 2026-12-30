import i18next, { type i18n as I18nInstance } from "i18next"
import ICU from "i18next-icu"
import { describe, expect, it } from "vitest"
import { createFastIcu } from "./index"

const MESSAGES = {
  plain: "Voir l'emploi du temps",
  plainApostrophe: "Aujourd'hui, l'université ouvre",
  escapedQuote: "It''s a literal quote",
  variable: "Voir l'emploi du temps de {school}",
  plural:
    "{count, plural, =0 {Aucun établissement} one {1 établissement} other {{count} établissements}}",
  select:
    "{role, select, student {Étudiant} teacher {Enseignant} other {Invité}}",
  number: "{amount, number}",
} as const

type TestKey = keyof typeof MESSAGES

function createTestI18n(useFastPath: boolean) {
  const instance = i18next.createInstance()
  void instance.use(useFastPath ? createFastIcu() : ICU).init({
    resources: { fr: { test: MESSAGES } },
    lng: "fr",
    fallbackLng: "fr",
    ns: ["test"],
    defaultNS: "test",
    initAsync: false,
    interpolation: { escapeValue: false },
  })
  return instance
}

function translate(
  instance: I18nInstance,
  key: TestKey,
  options?: Record<string, unknown>,
): string {
  const fn = instance.t as unknown as (
    k: string,
    opts?: Record<string, unknown>,
  ) => string
  return fn(key, options)
}

describe("createFastIcu", () => {
  it("produces identical output to stock i18next-icu for plain and ICU strings", () => {
    const stock = createTestI18n(false)
    const fast = createTestI18n(true)

    expect(translate(fast, "plain")).toBe(translate(stock, "plain"))
    expect(translate(fast, "plainApostrophe")).toBe(
      translate(stock, "plainApostrophe"),
    )
    expect(translate(fast, "escapedQuote")).toBe(
      translate(stock, "escapedQuote"),
    )
    expect(translate(fast, "variable", { school: "INSA Lyon" })).toBe(
      translate(stock, "variable", { school: "INSA Lyon" }),
    )
    for (const count of [0, 1, 2, 42]) {
      expect(translate(fast, "plural", { count })).toBe(
        translate(stock, "plural", { count }),
      )
    }
    for (const role of ["student", "teacher", "guest"]) {
      expect(translate(fast, "select", { role })).toBe(
        translate(stock, "select", { role }),
      )
    }
    expect(translate(fast, "number", { amount: 1234 })).toBe(
      translate(stock, "number", { amount: 1234 }),
    )
  })

  it("bypasses IntlMessageFormat memoization for plain strings", () => {
    const icu = createFastIcu() as ReturnType<typeof createFastIcu> & {
      mem?: Record<string, unknown>
    }
    const instance = i18next.createInstance()
    void instance.use(icu).init({
      resources: { fr: { test: MESSAGES } },
      lng: "fr",
      ns: ["test"],
      defaultNS: "test",
      initAsync: false,
    })

    expect(translate(instance, "plain")).toBe(MESSAGES.plain)
    expect(icu.mem).toEqual({})

    expect(translate(instance, "variable", { school: "INSA Lyon" })).toBe(
      "Voir l'emploi du temps de INSA Lyon",
    )
    expect(Object.keys(icu.mem ?? {})).toContain("fr")
  })
})
