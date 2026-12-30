import { IntlMessageFormat } from "intl-messageformat"
import { describe, expect, it } from "vitest"
import {
  NAMESPACES as BUNDLED,
  REFERENCE_LANGUAGE,
  SUPPORTED_LANGUAGES,
} from "@/locales"
import { REPEAT_NAMESPACE, repeatResources } from "@/locales/repeat"
import { allResources as bundled } from "@/test/allLocales"

const NAMESPACES = [...BUNDLED, REPEAT_NAMESPACE] as const
const resources = {
  fr: { ...bundled.fr, repeat: repeatResources.fr },
  en: { ...bundled.en, repeat: repeatResources.en },
}

type Catalog = Record<string, unknown>

/** `{ a: { b: "x" } }` → `{ "a.b": "x" }`; non-string leaves are kept as is. */
const flatten = (catalog: Catalog, prefix = ""): Map<string, unknown> => {
  const entries = new Map<string, unknown>()
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [nested, leaf] of flatten(value as Catalog, path)) {
        entries.set(nested, leaf)
      }
    } else {
      entries.set(path, value)
    }
  }
  return entries
}

type AstNode = {
  type: number
  value?: unknown
  options?: Record<string, { value: AstNode[] }>
  children?: AstNode[]
}

/** The argument names an ICU message reads, including inside plurals and tags. */
const collectArguments = (nodes: AstNode[], names = new Set<string>()) => {
  for (const node of nodes) {
    // Literal (0) and pound (7) nodes carry no argument.
    if (node.type !== 0 && node.type !== 7 && typeof node.value === "string") {
      names.add(node.value)
    }
    for (const option of Object.values(node.options ?? {})) {
      collectArguments(option.value, names)
    }
    if (node.children) collectArguments(node.children, names)
  }
  return names
}

/** The rich-text tags a message wraps (`<strong>…</strong>`), for `<Trans>`. */
const collectTags = (message: string) =>
  new Set([...message.matchAll(/<\/?([\w-]+)\s*\/?>/g)].map((m) => m[1]))

const parse = (message: string, language: string) =>
  new IntlMessageFormat(message, language, undefined, {
    ignoreTag: true,
  }).getAst() as unknown as AstNode[]

/**
 * HTML void elements: `<Trans>` parses a message as HTML and drops the content
 * of `<link>…</link>` and the like, so a tag must not reuse their names.
 */
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
])

/** `t()` options i18next reads itself, so a variable must not take their names. */
const RESERVED_VARIABLES = new Set([
  "context",
  "defaultValue",
  "lng",
  "lngs",
  "ns",
  "keyPrefix",
  "ordinal",
  "replace",
  "returnObjects",
  "returnDetails",
  "joinArrays",
  "postProcess",
  "interpolation",
])

const sorted = (values: Iterable<string | undefined>) =>
  [...values].filter((v): v is string => v !== undefined).sort()

const reference = resources[REFERENCE_LANGUAGE]
const otherLanguages = SUPPORTED_LANGUAGES.filter(
  (language) => language !== REFERENCE_LANGUAGE,
)

describe("translation catalogs", () => {
  it("every locale ships exactly the reference namespaces", () => {
    for (const language of SUPPORTED_LANGUAGES) {
      expect(Object.keys(resources[language]).sort()).toEqual(
        [...NAMESPACES].sort(),
      )
    }
  })

  describe.each(SUPPORTED_LANGUAGES)("%s", (language) => {
    it.each(NAMESPACES)("%s holds only non-empty ICU strings", (ns) => {
      for (const [key, value] of flatten(resources[language][ns] as Catalog)) {
        expect(typeof value, `${language}/${ns}:${key}`).toBe("string")
        expect((value as string).trim(), `${language}/${ns}:${key}`).not.toBe(
          "",
        )
        const where = `${language}/${ns}:${key}`
        expect(() => parse(value as string, language), where).not.toThrow()
        // i18next's own `{{name}}` syntax does not apply under ICU.
        expect(value, where).not.toMatch(/\{\{/)
        for (const tag of collectTags(value as string)) {
          // A self-closing `<br/>` is fine; a wrapping void tag loses its text.
          if (tag && VOID_TAGS.has(tag) && tag !== "br") {
            expect.fail(`${where}: <${tag}> is an HTML void element`)
          }
        }
        for (const name of collectArguments(parse(value as string, language))) {
          expect(RESERVED_VARIABLES.has(name), `${where}: {${name}}`).toBe(
            false,
          )
        }
      }
    })
  })

  describe.each(otherLanguages)(
    "%s matches the reference locale",
    (language) => {
      it.each(NAMESPACES)("%s has the same keys", (ns) => {
        const expected = sorted(flatten(reference[ns] as Catalog).keys())
        const actual = sorted(
          flatten(resources[language][ns] as Catalog).keys(),
        )
        expect(actual).toEqual(expected)
      })

      it.each(NAMESPACES)(
        "%s uses the same interpolation variables and tags",
        (ns) => {
          const translated = flatten(resources[language][ns] as Catalog)
          for (const [key, source] of flatten(reference[ns] as Catalog)) {
            const target = translated.get(key)
            if (typeof source !== "string" || typeof target !== "string") {
              continue
            }
            const where = `${language}/${ns}:${key}`
            expect(
              sorted(collectArguments(parse(target, language))),
              where,
            ).toEqual(
              sorted(collectArguments(parse(source, REFERENCE_LANGUAGE))),
            )
            expect(sorted(collectTags(target)), where).toEqual(
              sorted(collectTags(source)),
            )
          }
        },
      )
    },
  )
})
