import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import type { ConfigContext } from "expo/config"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

// app.config.ts sits at the mobile/ root, outside src/: no @/ alias reaches it.
// eslint-disable-next-line no-restricted-imports
import createConfig, { iosPrivacyManifests } from "../app.config"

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
const SUPPORT_URL = {
  en: `${SITE}/support/en`,
  fr: `${SITE}/support`,
} as const
const GITHUB_ISSUES = "https://github.com/timecalendar/timecalendar/issues"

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

/**
 * The answers exist twice: without an account, and with the optional account
 * from the day ACCOUNT_TEXTS_DATE is set. Both are always checked, whatever the
 * date says, so the second set cannot rot before that day.
 */
const states = [
  { folder: "", withAccount: false },
  { folder: "with-account/", withAccount: true },
] as const

// Served by a web route of T34. It may be missing only while no account text is public.
const ACCOUNT_DELETION_URL = `${SITE}/account-deletion`

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

/**
 * A timecalendar.app URL resolves to a web/ TanStack Start route file (and its
 * anchor). `/a/b` is served by `src/app/a/b.tsx` or `src/app/a/b/index.tsx`.
 */
function expectServedByWeb(url: string) {
  const { origin, pathname, hash } = new URL(url)
  expect(origin).toBe(SITE)
  const routes = join(webDirectory, "src", "app")
  const routeFile = [
    join(routes, `${pathname}.tsx`),
    join(routes, pathname, "index.tsx"),
  ].find((file) => existsSync(file))
  expect({ url, routeFile: routeFile !== undefined }).toEqual({
    url,
    routeFile: true,
  })
  if (hash) {
    // The page module of the route's section (`src/modules/support/` for
    // /support), the privacy policy's module, or a locale catalog (section ids
    // such as `"id": "contact"`) renders the anchor.
    const section = pathname.split("/")[1] ?? ""
    const modules = join(webDirectory, "src", "modules")
    const sources = [
      readFileSync(routeFile ?? "", "utf8"),
      ...[
        join(modules, section),
        join(modules, "privacy-policy"),
        join(webDirectory, "src", "locales"),
      ]
        .filter((directory) => existsSync(directory))
        .flatMap((directory) => filesUnder(directory))
        .map((file) => readFileSync(file, "utf8")),
    ].join("\n")
    const id = hash.slice(1)
    expect(
      sources.includes(`id="${id}"`) || sources.includes(`"id": "${id}"`),
    ).toBe(true)
  }
}

/** The lines of a listing that change with the account, from `listings.md`. */
function replacementsOf(folder: string) {
  const section = fieldsOf("with-account/listings.md")[folder] ?? ""
  return [...section.matchAll(/^- Before: (.+)\n- After: (.+)$/gm)].map(
    ([, before = "", after = ""]) => ({ before, after }),
  )
}

/** The fields of a listing as they are pasted in the console, in one state. */
function listingIn(path: string, folder: string, withAccount: boolean): Fields {
  const fields = fieldsOf(path)
  if (!withAccount) return fields
  return Object.fromEntries(
    Object.entries(fields).map(([field, value]) => [
      field,
      replacementsOf(folder).reduce(
        (text, { before, after }) =>
          text
            .split("\n")
            .map((line) => (line === before ? after : line))
            .join("\n"),
        value,
      ),
    ]),
  )
}

const listingStates = listings.flatMap((listing) =>
  states.map(({ withAccount }) => ({ ...listing, withAccount })),
)

describe("listings", () => {
  for (const { store, locale, folder, path, withAccount } of listingStates) {
    const limits = store === "app-store" ? appStoreLimits : googlePlayLimits

    describe(`${path}, ${withAccount ? "with" : "without"} the account`, () => {
      const fields = listingIn(path, folder, withAccount)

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
          expect(fields["Support URL"]).toBe(SUPPORT_URL[locale])
          expectServedByWeb(fields["Support URL"] ?? "")
          expect(fields["Marketing URL"]).toBe(SITE)
          expect(fields["Primary category"]).toBe("Education")
          expect(fields["Secondary category"]).toBe("Productivity")
        } else {
          // The Play listing has no support URL field: the description ends on it.
          expect(fields["Full description"]).toContain(SUPPORT_URL[locale])
          expectServedByWeb(SUPPORT_URL[locale])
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

  it.each(listings)(
    "replaces two lines of $path, each found once",
    ({ folder, path }) => {
      const lines = read(path).split("\n")
      const replacements = replacementsOf(folder)
      expect(replacements).toHaveLength(2)
      for (const { before, after } of replacements) {
        expect(lines.filter((line) => line === before)).toEqual([before])
        expect(after).not.toBe(before)
      }
    },
  )

  it("names the app the same everywhere", () => {
    const names = listings.map(({ store, path }) => {
      const fields = fieldsOf(path)
      return store === "app-store" ? fields.Name : fields["App name"]
    })
    expect(new Set(names)).toEqual(new Set(["TimeCalendar"]))
  })
})

describe.each(states)("$folder review-notes.md", ({ folder, withAccount }) => {
  const notes = read(`${folder}review-notes.md`)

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
    for (const url of urls.map((found) => found.replace(/[.,]$/, "")))
      if (url !== ACCOUNT_DELETION_URL || accountTextsArePublic())
        expectServedByWeb(url)
  })

  it("speaks of the account, and of its deletion, only in the texts with an account", () => {
    expect(notes.includes("Settings → Account and sync")).toBe(withAccount)
    expect(notes.includes(ACCOUNT_DELETION_URL)).toBe(withAccount)
    expect(notes.includes("The app has no account")).toBe(!withAccount)
  })
})

const manifestTypeOfLabel: Record<string, string> = {
  "Identifiers → Device ID": "NSPrivacyCollectedDataTypeDeviceID",
  "Diagnostics → Crash Data": "NSPrivacyCollectedDataTypeCrashData",
  "Diagnostics → Performance Data": "NSPrivacyCollectedDataTypePerformanceData",
  "Usage Data → Product Interaction":
    "NSPrivacyCollectedDataTypeProductInteraction",
  "Identifiers → User ID": "NSPrivacyCollectedDataTypeUserID",
  "User Content → Other User Content":
    "NSPrivacyCollectedDataTypeOtherUserContent",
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

describe.each(states)("$folder app-privacy.md", ({ folder, withAccount }) => {
  const answers = fieldsOf(`${folder}app-privacy.md`)
  const manifest = iosPrivacyManifests(withAccount)

  it("answers only with data types a privacy manifest knows", () => {
    expect(
      Object.keys(answers).filter(
        (heading) => !(heading in manifestTypeOfLabel),
      ),
    ).toEqual([])
  })

  it("matches the privacy manifest, type by type and purpose by purpose", () => {
    expect(manifest.NSPrivacyTracking).toBe(false)
    const declared = Object.fromEntries(
      manifest.NSPrivacyCollectedDataTypes.map((entry) => [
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
        {
          linked: /^Linked: Yes$/m.test(body),
          tracking: false,
          purposes: purposesOf(body),
        },
      ]),
    )

    expect(answered).toEqual(declared)
  })

  it("says for each type whether it is linked, once an account exists", () => {
    for (const [heading, body] of Object.entries(answers))
      expect({
        heading,
        answers: body.match(/^Linked: (Yes|No)$/gm)?.length ?? 0,
      }).toEqual({ heading, answers: withAccount ? 1 : 0 })
  })
})

describe("the production build", () => {
  const config = productionConfig()

  it("carries the privacy manifest of the texts that are public", () => {
    expect(config.ios?.privacyManifests).toEqual(
      iosPrivacyManifests(accountTextsArePublic()),
    )
  })

  // Crash reports are declared "not linked", in both states.
  it("never gives Crashlytics a user identifier", () => {
    const callers = filesUnder(join(mobileDirectory, "src"))
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) => /\bsetUserId\b/.test(readFileSync(file, "utf8")))
      .map((file) => relative(mobileDirectory, file))
    expect(callers).toEqual([])
  })

  it("keeps the build's export compliance answer", () => {
    expect(config.ios?.config?.usesNonExemptEncryption).toBe(false)
  })

  it("disables Firebase Messaging auto-init and excludes Firebase Analytics / AD_ID", () => {
    const firebase = JSON.parse(
      readFileSync(join(mobileDirectory, "firebase.json"), "utf8"),
    ) as { "react-native"?: Record<string, unknown> }
    expect(firebase["react-native"]?.messaging_auto_init_enabled).toBe(false)
    expect(
      firebase["react-native"]?.messaging_ios_auto_register_for_remote_messages,
    ).toBe(false)
    expect(config.android?.blockedPermissions).toContain(
      "com.google.android.gms.permission.AD_ID",
    )
    const pkg = JSON.parse(
      readFileSync(join(mobileDirectory, "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> }
    expect(
      pkg.dependencies?.["@react-native-firebase/analytics"],
    ).toBeUndefined()
  })
})

const dataSafetyTypes = {
  withoutAccount: [
    "Personal info → Email address",
    "Messages → Other in-app messages",
    "App info and performance → Crash logs",
    "App info and performance → Diagnostics",
    "Device or other IDs → Device or other IDs",
  ],
  withAccount: [
    "Personal info → Email address",
    "Personal info → User IDs",
    "Messages → Other in-app messages",
    "Calendar → Calendar events",
    "App activity → Other user-generated content",
    "App info and performance → Crash logs",
    "App info and performance → Diagnostics",
    "Device or other IDs → Device or other IDs",
  ],
}

describe.each(states)("$folder data-safety.md", ({ folder, withAccount }) => {
  const safety = read(`${folder}data-safety.md`)

  it("omits dropped Firebase Analytics declarations and stays aligned with app-privacy.md", () => {
    expect(safety).not.toMatch(/firebase analytics/i)
    expect(safety).not.toMatch(/### App activity → App interactions/)
    expect(safety).not.toMatch(/app instance identifier/i)
    expect(safety).not.toMatch(/performance measurements/i)
    const dataTypesSection =
      safety.split("## Data types")[1]?.split("## Not collected")[0] ?? ""
    const headings = [...dataTypesSection.matchAll(/^### (.+)$/gm)].map(
      ([, heading]) => heading?.trim(),
    )
    expect(headings).toEqual(
      dataSafetyTypes[withAccount ? "withAccount" : "withoutAccount"],
    )
    const deviceIdsSection =
      dataTypesSection.split(
        "### Device or other IDs → Device or other IDs",
      )[1] ?? ""
    expect(deviceIdsSection).toContain("Required")
    expect(deviceIdsSection).toContain("Crashlytics")
  })
  it("gives the deletion page of the account, and nothing about one without it", () => {
    expect(safety.includes(ACCOUNT_DELETION_URL)).toBe(withAccount)
    expect(safety.includes("The app has no account")).toBe(!withAccount)
  })

  it("declares as optional what only an account holds", () => {
    const sections = fieldsOf(`${folder}data-safety.md`)["Data types"] ?? ""
    for (const type of [
      "Personal info → User IDs",
      "Calendar → Calendar events",
      "App activity → Other user-generated content",
    ]) {
      const [, body = ""] = sections.split(`### ${type}\n`)
      expect({ type, optional: /^[^#]*Optional: /.test(body) }).toEqual({
        type,
        optional: withAccount,
      })
    }
  })
})

describe("the app's own privacy link", () => {
  it("opens localized privacy policy pages that web/ serves", () => {
    const about = readFileSync(
      join(mobileDirectory, "src/features/about/ui/about-screen.tsx"),
      "utf8",
    )
    const block = about.match(/const PRIVACY_URLS = \{([\s\S]*?)\}/)?.[1] ?? ""
    const frUrl = block.match(/fr:\s*"([^"]+)"/)?.[1]
    const enUrl = block.match(/en:\s*"([^"]+)"/)?.[1]
    expect(frUrl).toBe(PRIVACY_URL.fr)
    expect(enUrl).toBe(PRIVACY_URL.en)
    expectServedByWeb(frUrl ?? "")
    expectServedByWeb(enUrl ?? "")
  })
})

describe("the support pages", () => {
  const supportDirectory = join(webDirectory, "src", "modules", "support")
  const component = (name: string) =>
    readFileSync(join(supportDirectory, "components", `${name}.tsx`), "utf8")
  const catalog = (locale: string) =>
    JSON.parse(
      readFileSync(
        join(webDirectory, "src", "locales", locale, "support.json"),
        "utf8",
      ),
    ) as {
      sections: { contact: { id: string } }
      contact: { body: string; privacy: string }
    }

  it("renders the feedback block on every locale's page", () => {
    expect(component("SupportContentUI")).toContain(
      "<FeedbackUI lang={lang} />",
    )
  })

  it("gives the contact, the issue tracker and the page's privacy policy", () => {
    const source = component("FeedbackUI")
    expect(source).toContain("<ContactEmailUI />")
    expect(source).toContain("GITHUB_ISSUES_URL")
    expect(source).toContain("PRIVACY_POLICY_PATHS[lang]")
    expect(source).toContain('section="contact"')
  })

  for (const locale of ["fr", "en"] as const)
    it(`anchors the ${locale} contact section and links its privacy policy`, () => {
      const { sections, contact } = catalog(locale)
      expect(sections.contact.id).toBe("contact")
      expect(contact.body).toContain("<contact/>")
      expect(contact.privacy).toMatch(/<privacy>.+<\/privacy>/)
    })

  it("links the public issue tracker", () => {
    const constants = readFileSync(
      join(supportDirectory, "constants.ts"),
      "utf8",
    )
    expect(constants).toContain(`"${GITHUB_ISSUES}"`)
  })
})

// PNG header: width, height, bit depth and colour type (2 = RGB, no alpha).
function pngHeader(path: string) {
  const bytes = readFileSync(join(storeDirectory, path))
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24],
    colorType: bytes[25],
  }
}
const OPAQUE_RGB = { bitDepth: 8, colorType: 2 }

describe("graphics", () => {
  it("draws the Play icon at 512 × 512, opaque", () => {
    expect(pngHeader("graphics/play-icon-512.png")).toEqual({
      width: 512,
      height: 512,
      ...OPAQUE_RGB,
    })
  })

  it("draws the Play feature graphic at 1024 × 500, opaque", () => {
    expect(pngHeader("graphics/feature-graphic.png")).toEqual({
      width: 1024,
      height: 500,
      ...OPAQUE_RGB,
    })
  })
})

// Screenshots activate once captured: with no raw capture for a device these
// checks have nothing to check. As soon as `screenshots/raw/<device>/<en|fr>/`
// holds a capture, both languages must hold the same shots, within the
// console's count, framed by scripts/render-store-graphics.mjs at its sizes.
const screenshotSets = [
  {
    device: "iphone",
    framed: (folder: string) => `app-store/${folder}/iphone-6.9`,
    count: { min: 1, max: 10 },
    size: { width: 1320, height: 2868 },
  },
  {
    device: "ipad",
    framed: (folder: string) => `app-store/${folder}/ipad-13`,
    count: { min: 1, max: 10 },
    size: { width: 2064, height: 2752 },
  },
  {
    device: "android",
    framed: (folder: string) => `google-play/${folder}/phone`,
    count: { min: 2, max: 8 },
    size: null,
  },
] as const

const pngsIn = (path: string) => {
  const directory = join(storeDirectory, "screenshots", path)
  return existsSync(directory)
    ? readdirSync(directory)
        .filter((file) => file.endsWith(".png"))
        .sort()
    : []
}

describe("screenshots", () => {
  for (const { device, framed, count, size } of screenshotSets)
    describe(device, () => {
      const captures = Object.fromEntries(
        languages.map(({ locale }) => [
          locale,
          pngsIn(`raw/${device}/${locale}`),
        ]),
      )
      const captured = Object.values(captures).some((names) => names.length > 0)

      it("captures the same shots, named NN-name, in both languages and within the console's count", () => {
        if (!captured) return
        expect(captures.fr).toEqual(captures.en)
        for (const name of captures.en ?? [])
          expect(name).toMatch(/^\d{2}-[a-z0-9-]+\.png$/)
        expect(captures.en?.length).toBeGreaterThanOrEqual(count.min)
        expect(captures.en?.length).toBeLessThanOrEqual(count.max)
      })

      it("frames every capture, and only those, at the console's size", () => {
        for (const { locale, folder } of languages) {
          const names = pngsIn(framed(folder))
          expect({ folder, names }).toEqual({
            folder,
            names: captures[locale],
          })
          for (const name of names) {
            const { width, height, ...format } = pngHeader(
              `screenshots/${framed(folder)}/${name}`,
            )
            expect({ name, ...format }).toEqual({ name, ...OPAQUE_RGB })
            if (size) {
              expect({ name, width, height }).toEqual({ name, ...size })
            } else {
              // Google Play: each side 320–3840 px, long side at most twice the short.
              const short = Math.min(width, height)
              const long = Math.max(width, height)
              expect({ name, short: short >= 320, long: long <= 3840 }).toEqual(
                { name, short: true, long: true },
              )
              expect({ name, ratio: long <= 2 * short }).toEqual({
                name,
                ratio: true,
              })
            }
          }
        }
      })
    })
})

describe("README.md", () => {
  const readme = read("README.md")
  const listed = [...readme.matchAll(/^\| `([^`]+)`/gm)].map(([, path]) => path)
  // Screenshots are checked by the "screenshots" suite and described by
  // folder in the README, not one row per image.
  const files = filesUnder(storeDirectory)
    .map((path) => relative(storeDirectory, path))
    .filter((file) => file !== "README.md" && !file.startsWith("screenshots/"))

  it("lists exactly the files of the folder", () => {
    expect([...listed].sort()).toEqual([...files].sort())
  })

  it("says which set applies", () => {
    expect(readme).toContain("ACCOUNT_TEXTS_DATE")
    expect(readme).toContain("## With the optional account")
  })

  it("links both privacy policy pages and both support pages", () => {
    expect(readme).toContain(PRIVACY_URL.en)
    expect(readme).toContain(PRIVACY_URL.fr)
    expect(readme).toContain(SUPPORT_URL.en)
    expect(readme).toContain(SUPPORT_URL.fr)
  })
})
