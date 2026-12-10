import type { ConfigContext } from "expo/config"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

// app.config.ts sits at the mobile/ root, outside src/: no @/ alias reaches it.
// eslint-disable-next-line no-restricted-imports
import createConfig from "../app.config"

// The store compliance kit (mobile/store/README.md): the text pasted into App
// Store Connect and the Play Console, checked against each console's limits,
// the routes of web/ and the app's own config.

const storeDirectory = __dirname
const mobileDirectory = join(storeDirectory, "..")
const webDirectory = join(mobileDirectory, "..", "web")
const read = (path: string) => readFileSync(join(storeDirectory, path), "utf8")

type Fields = Record<string, string>

function fieldsOf(path: string): Fields {
  const [, ...sections] = read(path).split(/^## /m)
  return Object.fromEntries(
    sections.map((section) => {
      const [heading = "", ...body] = section.split("\n")
      return [heading.trim(), body.join("\n").trim()]
    }),
  )
}

const SITE = "https://timecalendar.app"
const SUPPORT_EMAIL = "hello@timecalendar.app"
const PRIVACY_URL = {
  en: `${SITE}/privacy-policy/en`,
  fr: `${SITE}/privacy-policy`,
} as const

const languages = [
  { locale: "en", folder: "en-US" },
  { locale: "fr", folder: "fr-FR" },
] as const

const appStoreLimits: Record<string, number | null> = {
  Name: 30,
  Subtitle: 30,
  "Promotional text": 170,
  Description: 4000,
  Keywords: 100,
  "What's New": 4000,
  "Support URL": null,
  "Marketing URL": null,
  "Privacy policy URL": null,
  Copyright: null,
  "Primary category": null,
  "Secondary category": null,
}

const googlePlayLimits: Record<string, number | null> = {
  "App name": 30,
  "Short description": 80,
  "Full description": 4000,
  "Release notes": 500,
  Category: null,
  Email: null,
  Website: null,
  "Privacy policy URL": null,
}

// Apple 2.3.7 / Google's metadata policy: no price talk in the metadata.
const sharedForbidden = [
  "price",
  "pricing",
  "free",
  "purchase",
  "subscription",
  "prix",
  "gratuit",
  "gratuite",
  "abonnement",
  "achat",
]
const forbiddenByStore = {
  "app-store": ["android", "google", "play", "pixel"],
  "google-play": ["apple", "iphone", "ios", "ipad", "app store", "itunes"],
}

const wordIn = (text: string, word: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, "iu").test(text)

const listings = (["app-store", "google-play"] as const).flatMap((store) =>
  languages.map((language) => ({
    store,
    ...language,
    path: `${store}/${language.folder}.md`,
  })),
)

/** A timecalendar.app URL resolves to a web/ App Router page (and its anchor). */
function expectServedByWeb(url: string) {
  const { origin, pathname, hash } = new URL(url)
  expect(origin).toBe(SITE)
  const page = join(webDirectory, "app", pathname, "page.tsx")
  expect(existsSync(page)).toBe(true)
  if (hash) {
    const modules = join(webDirectory, "modules", "privacy-policy")
    const sources = readdirSync(modules)
      .map((file) => readFileSync(join(modules, file), "utf8"))
      .join("\n")
    expect(sources).toContain(`id="${hash.slice(1)}"`)
  }
}

describe("listings", () => {
  for (const { store, locale, path } of listings) {
    const limits = store === "app-store" ? appStoreLimits : googlePlayLimits

    describe(path, () => {
      const fields = fieldsOf(path)

      it("has exactly the console's fields", () => {
        expect(Object.keys(fields)).toEqual(Object.keys(limits))
      })

      it("keeps every field filled and inside its limit", () => {
        for (const [field, limit] of Object.entries(limits)) {
          const value = fields[field] ?? ""
          expect({ field, empty: value === "" }).toEqual({
            field,
            empty: false,
          })
          if (limit !== null)
            expect({ field, length: value.length }).toEqual({
              field,
              length: Math.min(value.length, limit),
            })
        }
      })

      it("points to the public pages of its language", () => {
        expect(fields["Privacy policy URL"]).toBe(PRIVACY_URL[locale])
        expectServedByWeb(fields["Privacy policy URL"] ?? "")
        if (store === "app-store") {
          expect(fields["Support URL"]).toBe(`${PRIVACY_URL[locale]}#contact`)
          expectServedByWeb(fields["Support URL"] ?? "")
          expect(fields["Marketing URL"]).toBe(SITE)
          expect(fields["Primary category"]).toBe("Education")
          expect(fields["Secondary category"]).toBe("Productivity")
        } else {
          expect(fields.Website).toBe(SITE)
          expect(fields.Email).toBe(SUPPORT_EMAIL)
          expect(fields.Category).toBe("Education")
        }
      })

      it("keeps App Store keywords comma-separated without spaces after commas", () => {
        if (store !== "app-store") return
        expect(fields.Keywords).not.toMatch(/,\s/)
      })

      it("says nothing about price or the other store's platform", () => {
        const text = Object.values(fields).join("\n")
        const found = [...sharedForbidden, ...forbiddenByStore[store]].filter(
          (word) => wordIn(text, word),
        )
        expect(found).toEqual([])
      })
    })
  }

  it("names the app the same everywhere", () => {
    const names = listings.map(({ store, path }) => {
      const fields = fieldsOf(path)
      return store === "app-store" ? fields.Name : fields["App name"]
    })
    expect(new Set(names)).toEqual(new Set(["TimeCalendar"]))
  })
})

describe("review-notes.md", () => {
  const notes = read("review-notes.md")

  it("fits Apple's notes field", () => {
    const section = notes.split("## Notes")[1] ?? ""
    expect(section.trim().length).toBeGreaterThan(0)
    expect(section.trim().length).toBeLessThan(4000)
  })

  it("carries no credential and no address but the support one", () => {
    expect(notes).not.toMatch(
      /password|passwd|mot de passe|api[_-]?key|secret|\{\{/i,
    )
    const addresses = notes.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []
    expect(addresses.filter((address) => address !== SUPPORT_EMAIL)).toEqual([])
  })

  it("links only public pages of the site", () => {
    const urls = notes.match(/https?:\/\/[^\s)]+/g) ?? []
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) expectServedByWeb(url.replace(/[.,]$/, ""))
  })
})

const manifestTypeOfLabel: Record<string, string> = {
  "Identifiers → Device ID": "NSPrivacyCollectedDataTypeDeviceID",
  "Diagnostics → Crash Data": "NSPrivacyCollectedDataTypeCrashData",
  "Diagnostics → Performance Data": "NSPrivacyCollectedDataTypePerformanceData",
  "Usage Data → Product Interaction":
    "NSPrivacyCollectedDataTypeProductInteraction",
  "Contact Info → Email Address": "NSPrivacyCollectedDataTypeEmailAddress",
  "User Content → Customer Support":
    "NSPrivacyCollectedDataTypeCustomerSupport",
  "Diagnostics → Other Diagnostic Data":
    "NSPrivacyCollectedDataTypeOtherDiagnosticData",
}

function productionConfig() {
  const previous = { ...process.env }
  process.env.APP_VARIANT = "production"
  process.env.OTA_CHANNEL = "production"
  try {
    return createConfig({ config: {} } as ConfigContext)
  } finally {
    process.env = previous
  }
}

/** "Purposes: App Functionality, Analytics" → the manifest's purpose keys. */
function purposesOf(body: string): string[] {
  const line = body.match(/^Purposes: (.+)$/m)?.[1] ?? ""
  return line
    .split(",")
    .map(
      (purpose) =>
        `NSPrivacyCollectedDataTypePurpose${purpose.replace(/\s/g, "")}`,
    )
    .sort()
}

describe("app-privacy.md", () => {
  const answers = fieldsOf("app-privacy.md")
  const config = productionConfig()
  const manifest = config.ios?.privacyManifests

  it("answers only with data types a privacy manifest knows", () => {
    expect(
      Object.keys(answers).filter(
        (heading) => !(heading in manifestTypeOfLabel),
      ),
    ).toEqual([])
  })

  it("matches the production privacy manifest, type by type and purpose by purpose", () => {
    expect(manifest?.NSPrivacyTracking).toBe(false)
    const declared = Object.fromEntries(
      (manifest?.NSPrivacyCollectedDataTypes ?? []).map((entry) => [
        entry.NSPrivacyCollectedDataType,
        {
          linked: entry.NSPrivacyCollectedDataTypeLinked,
          tracking: entry.NSPrivacyCollectedDataTypeTracking,
          purposes: [...entry.NSPrivacyCollectedDataTypePurposes].sort(),
        },
      ]),
    )
    const answered = Object.fromEntries(
      Object.entries(answers).map(([heading, body]) => [
        manifestTypeOfLabel[heading],
        { linked: false, tracking: false, purposes: purposesOf(body) },
      ]),
    )

    expect(answered).toEqual(declared)
  })

  it("keeps the build's export compliance answer", () => {
    expect(config.ios?.config?.usesNonExemptEncryption).toBe(false)
  })

  it("keeps Firebase Analytics off the advertising identifier", () => {
    const firebase = JSON.parse(
      readFileSync(join(mobileDirectory, "firebase.json"), "utf8"),
    ) as { "react-native"?: Record<string, unknown> }
    expect(
      firebase["react-native"]?.google_analytics_adid_collection_enabled,
    ).toBe(false)
    expect(config.android?.blockedPermissions).toContain(
      "com.google.android.gms.permission.AD_ID",
    )
  })
})

describe("the app's own privacy link", () => {
  it("opens a privacy policy page that web/ serves", () => {
    const about = readFileSync(
      join(mobileDirectory, "src/features/about/ui/about-screen.tsx"),
      "utf8",
    )
    const url = about.match(/PRIVACY_URL = "([^"]+)"/)?.[1]
    expect(url).toBe(PRIVACY_URL.fr)
    expectServedByWeb(url ?? "")
  })
})

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

describe("README.md", () => {
  const readme = read("README.md")
  const listed = [...readme.matchAll(/^\| `([^`]+)`/gm)].map(([, path]) => path)
  const files = filesUnder(storeDirectory)
    .map((path) => relative(storeDirectory, path))
    .filter((file) => file !== "README.md")

  it("lists exactly the files of the folder", () => {
    expect([...listed].sort()).toEqual([...files].sort())
  })

  it("links both privacy policy pages", () => {
    expect(readme).toContain(PRIVACY_URL.en)
    expect(readme).toContain(PRIVACY_URL.fr)
  })
})
