import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import aboutEn from "./en/about.json"
import accountDeletionEn from "./en/accountDeletion.json"
import homeEn from "./en/home.json"
import privacyPolicyEn from "./en/privacyPolicy.json"
import schoolEn from "./en/school.json"
import supportEn from "./en/support.json"

// docs/projects/cloud-sync/published-texts.md says, sentence by sentence, what
// makes the texts about the account true. This test keeps its quotes equal to
// the texts, in English: parity.test.ts keeps both languages on the same keys.

const page = readFileSync(
  join(
    import.meta.dirname,
    "../../../docs/projects/cloud-sync/published-texts.md",
  ),
  "utf8",
)

type Catalog = { [key: string]: string | Catalog }

const flatten = (catalog: Catalog, prefix: string): [string, string][] =>
  Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[`${prefix}.${key}`, value] as [string, string]]
      : flatten(value, `${prefix}.${key}`),
  )

const published = new Map(
  Object.entries({
    privacyPolicy: privacyPolicyEn,
    support: supportEn,
    home: homeEn,
    about: aboutEn,
    school: schoolEn,
    accountDeletion: accountDeletionEn,
  }).flatMap(([name, catalog]) => flatten(catalog, name)),
)

/** A text as a reader sees it: no tag, the address written out, no link label. */
const plain = (text: string) =>
  text
    .replace(/ <\w+>Privacy policy<\/\w+>$/, "")
    .replaceAll("<contact/>", "hello@timecalendar.app")
    .replace(/<\/?\w+>/g, "")

const rows = [
  ...page.matchAll(
    /^\| ((?:PP|SU|AD|WE)\d+) +\| `([\w.]+)` +\| (.+?) +\| .+ \|$/gm,
  ),
].map(([, number = "", key = "", sentence = ""]) => ({ number, key, sentence }))

const quoted = new Map<string, string>()
for (const { key, sentence } of rows)
  quoted.set(key, [quoted.get(key), sentence].filter(Boolean).join(" "))

/** The last number of each section: a line that disappears fails here. */
const LINES = { RE: 23, PP: 125, SU: 42, AD: 47, WE: 5, ST: 17 }

describe("published-texts.md", () => {
  it("quotes each text exactly, all its sentences included", () => {
    expect(rows.length).toBeGreaterThan(0)
    for (const [key, text] of quoted)
      expect({ key, text }).toEqual({
        key,
        text: plain(published.get(key) ?? ""),
      })
  })

  it("has a line for every text that only the account shows", () => {
    const missing = [...published.keys()].filter(
      (key) =>
        (/(?:body|intro)WithAccount$|WithAccount$/.test(key) ||
          key.startsWith("privacyPolicy.account.") ||
          /^support\.(?:lostNotes|signIn|deletion)\./.test(key)) &&
        !/\.(?:id|title|titleWith(?:out)?Account)$/.test(key) &&
        !quoted.has(key),
    )
    expect(missing).toEqual([])
  })

  it("has a line for every sentence of the page that deletes an account", () => {
    // A title, a button or a label does not end with a full stop.
    const missing = [...published].filter(
      ([key, text]) =>
        key.startsWith("accountDeletion.") &&
        text.endsWith(".") &&
        !quoted.has(key),
    )
    expect(missing).toEqual([])
  })

  it.each(Object.entries(LINES))(
    "holds each line of %s once",
    (section, count) => {
      const numbers = [
        ...page.matchAll(new RegExp(`^\\| ${section}(\\d+) `, "gm")),
      ].map(([, number]) => Number(number))
      expect(
        numbers.sort((a, b) => a - b),
        "a new line: raise its count in LINES",
      ).toEqual(Array.from({ length: count }, (_, index) => index + 1))
    },
  )
})
