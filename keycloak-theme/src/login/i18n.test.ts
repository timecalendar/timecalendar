import { expect, it, vi } from "vitest"

type Texts = Record<string, string>

const written = vi.hoisted((): { fr: Texts; en: Texts } => ({ fr: {}, en: {} }))
vi.mock("keycloakify/login", () => ({
  i18nBuilder: {
    withThemeName: () => ({
      withCustomTranslations: (texts: typeof written) => {
        Object.assign(written, texts)
        return { build: () => ({}) }
      },
    }),
  },
}))
await import("./i18n")

const { fr, en } = written
const holes = (text: string) => (text.match(/\{\d\}/g) ?? []).toSorted()

// A name or a hole to fill reads the same in both languages.
const SAME = [
  "loginTitle",
  "loginTitleHtml",
  "confirmEmailAddressVerification",
  "federatedIdentityConfirmLinkMessage",
]

it("has every text in French and in English", () => {
  expect(Object.keys(fr).length).toBeGreaterThan(150)
  expect(Object.keys(fr).toSorted()).toEqual(Object.keys(en).toSorted())
  expect(Object.keys(fr).filter((key) => fr[key] === en[key])).toEqual(SAME)
})

it("fills the same holes in both languages", () => {
  for (const [key, text] of Object.entries(fr))
    expect(holes(text), key).toEqual(holes(en[key] ?? ""))
})

it("names no other product, and has no apostrophe that Keycloak removes", () => {
  for (const text of [...Object.values(fr), ...Object.values(en)])
    expect(text).not.toMatch(/keycloak|administrat|courriel|'|!$/i)
})
