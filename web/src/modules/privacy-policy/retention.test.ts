import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { describe, expect, it } from "vitest"
import { LONG_SESSION, SHORT_SESSION } from "@/lib/session/sessionStore.server"
import deletionEn from "@/locales/en/accountDeletion.json"
import en from "@/locales/en/privacyPolicy.json"
import supportEn from "@/locales/en/support.json"
import deletionFr from "@/locales/fr/accountDeletion.json"
import fr from "@/locales/fr/privacyPolicy.json"
import supportFr from "@/locales/fr/support.json"

// Every period of the privacy policy, against what decides it: a constant of
// the server when it exists, and the decision (D10, D04, D07 or D08) in all
// cases. A period whose ticket is not merged waits for its constant, and the
// date of the texts cannot be set while one waits.
// docs/projects/cloud-sync/published-texts.md explains each source.

const repository = join(import.meta.dirname, "../../../..")
const read = (path: string) => readFileSync(join(repository, path), "utf8")

const serverConstants = read("server/src/config/constants.ts")
const phoneConstants = read("mobile/src/db/sync-operations.ts")
const browserConstants = read("web/src/modules/sync/session/keptAccount.ts")
const sharedConstants = read("client-core/src/sync/engine/offers.ts")
const pushConstants = read(
  "server/src/modules/notifier/jobs/send-push.constants.ts",
)
const DECISIONS = "docs/projects/cloud-sync/decisions"

const UNITS = {
  hour: { hours: 1, fr: ["heure", "heures"], en: ["hour", "hours"] },
  day: { hours: 24, fr: ["jour", "jours"], en: ["day", "days"] },
  month: { hours: null, fr: ["mois", "mois"], en: ["month", "months"] },
  year: { hours: 365 * 24, fr: ["an", "ans"], en: ["year", "years"] },
} as const

type Unit = keyof typeof UNITS
type Item = keyof typeof fr.retention.items

type Source =
  /** Compared today with a constant of `server/src/config/constants.ts`. */
  | { constant: string }
  /** Compared today with a duration of the code, in milliseconds. */
  | { milliseconds: number; decision?: string; written?: string }
  /** Compared today with a constant of `mobile/src/db/sync-operations.ts`. */
  | { phoneConstant: string; decision: string; written: string }
  /**
   * The constant does not exist yet: this ticket brings it. When it is merged,
   * replace `waitsFor` by `constant`.
   */
  | { waitsFor: string; decision: string; written: string }
  /** Decided outside this repository: nothing here can be compared. */
  | { outside: string; decision?: string; written?: string }

type Period = {
  items: Item[]
  /** The words around the period: each one must be on the right promise. */
  says: { fr: string; en: string }
  amount: number
  unit: Unit
  source: Source
}

const D04 = `${DECISIONS}/D04-joining-and-leaving.md`
const D07 = `${DECISIONS}/D07-identity.md`
const D08 = `${DECISIONS}/D08-web-session-and-storage.md`
const D10 = `${DECISIONS}/D10-privacy-deletion-retention.md`

/** How long the queue keeps a notification that could not be sent. */
const FAILED_PUSH =
  Number(
    pushConstants.match(/removeOnFail: \{ age: (\d+) \* 60 \* 60 \}/)?.[1],
  ) * 3_600_000

const calendars: Item[] = ["identifiers", "identifiersWithAccount"]

const PERIODS: Period[] = [
  {
    items: calendars,
    says: {
      fr: "Notre copie est supprimée automatiquement après {period} sans utilisation",
      en: "Our copy is deleted automatically after {period} without use",
    },
    amount: 1,
    unit: "year",
    source: { constant: "RETENTION_INACTIVE_CALENDARS_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "Les journaux de changements sont supprimés après {period}.",
      en: "Change logs are deleted after {period}.",
    },
    amount: 1,
    unit: "year",
    source: { constant: "RETENTION_CALENDAR_LOGS_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "Les diagnostics d’échec d’import, avec le lien du calendrier, et les jetons de notification inactifs sont supprimés après {period} ;",
      en: "Import failure diagnostics, with the calendar link, and inactive notification tokens are deleted after {period};",
    },
    amount: 90,
    unit: "day",
    source: { constant: "RETENTION_CALENDAR_FAILURES_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "Les diagnostics d’échec d’import, avec le lien du calendrier, et les jetons de notification inactifs sont supprimés après {period} ;",
      en: "Import failure diagnostics, with the calendar link, and inactive notification tokens are deleted after {period};",
    },
    amount: 90,
    unit: "day",
    source: { constant: "RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "Les rapports de migration vers la version 4 sont supprimés après {period}.",
      en: "Version 4 migration reports are deleted after {period}.",
    },
    amount: 180,
    unit: "day",
    source: { constant: "RETENTION_MIGRATION_REPORTS_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "L’empreinte d’un jeton désactivé est gardée {period}.",
      en: "The hash of a token you turned off is kept for {period}.",
    },
    amount: 1,
    unit: "day",
    source: { constant: "RETENTION_REVOKED_FCM_TOKENS_DAYS" },
  },
  {
    items: calendars,
    says: {
      fr: "Une notification qui n’a pas pu être envoyée est gardée avec son jeton pendant {period}",
      en: "A notification that could not be sent is kept with its token for {period}",
    },
    amount: 24,
    unit: "hour",
    source: { milliseconds: FAILED_PUSH },
  },
  {
    items: ["crashReports"],
    says: {
      fr: "Rapports de plantage : {period}",
      en: "Crash reports: {period}",
    },
    amount: 90,
    unit: "day",
    source: { outside: "Firebase Crashlytics" },
  },
  {
    items: ["logs"],
    says: {
      fr: "Journaux des serveurs : {period}.",
      en: "Server logs: {period}.",
    },
    amount: 15,
    unit: "day",
    source: {
      outside: "platform repository",
      decision: D10,
      written: "| Logs | 15 days",
    },
  },
  {
    items: ["account"],
    says: {
      fr: "ou {period} après sa dernière utilisation",
      en: "or {period} after its last use",
    },
    amount: 24,
    unit: "month",
    source: { constant: "RETENTION_UNUSED_ACCOUNT_MONTHS" },
  },
  {
    items: ["account"],
    says: {
      fr: "nous vous écrivons au moins {period} avant",
      en: "we write to you at least {period} before",
    },
    amount: 30,
    unit: "day",
    source: { constant: "RETENTION_UNUSED_ACCOUNT_WARNING_DAYS" },
  },
  {
    items: ["deletedItems"],
    says: {
      fr: "Texte d’un élément supprimé : {period}",
      en: "Text of a deleted item: {period}",
    },
    amount: 30,
    unit: "day",
    source: { constant: "RETENTION_DELETED_ITEM_TEXTS_DAYS" },
  },
  {
    items: ["acceptedChanges"],
    says: {
      fr: "Liste technique des modifications reçues, sans leur texte : {period}.",
      en: "Technical list of the changes received, without their text: {period}.",
    },
    amount: 180,
    unit: "day",
    source: { constant: "RETENTION_ACCEPTED_CHANGES_DAYS" },
  },
  {
    items: ["backups"],
    says: {
      fr: "Copies de sauvegarde chiffrées : {period}.",
      en: "Encrypted backup copies: {period}.",
    },
    amount: 30,
    unit: "day",
    source: {
      outside: "platform repository (T37)",
      decision: D10,
      written: "| Encrypted backups | 30 days",
    },
  },
  {
    items: ["deletionProof"],
    says: {
      fr: "rangée à part des copies de sauvegarde : {period}.",
      en: "stored apart from the backup copies: {period}.",
    },
    amount: 40,
    unit: "day",
    source: {
      outside: "platform repository (T37)",
      decision: D10,
      written: "in the backup storage | 40 days",
    },
  },
  {
    items: ["closedAccount"],
    says: {
      fr: "Identifiant aléatoire d’un compte supprimé, et date : {period}",
      en: "Random identifier of a deleted account, and the date: {period}",
    },
    amount: 400,
    unit: "day",
    source: { constant: "RETENTION_CLOSED_ACCOUNT_DAYS" },
  },
  {
    items: ["closedAccount"],
    says: {
      fr: "L’identifiant de connexion en est retiré {period} après",
      en: "The sign-in identifier is removed from it {period} after",
    },
    amount: 1,
    unit: "day",
    source: { constant: "RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS" },
  },
  {
    items: ["unusedSignIn"],
    says: {
      fr: "Connexion qui n’a jamais servi à créer un compte : {period}.",
      en: "Sign-in never used to create an account: {period}.",
    },
    amount: 30,
    unit: "day",
    source: { constant: "RETENTION_UNUSED_LOGINS_DAYS" },
  },
  {
    items: ["setAside"],
    says: {
      fr: "quand vous rejoignez un compte : {period}, sur cet appareil",
      en: "when you join an account: {period}, on this device",
    },
    amount: 30,
    unit: "day",
    source: {
      phoneConstant: "SET_ASIDE_DAYS",
      decision: D04,
      written: "device's data on that device, for 30 days",
    },
  },
  {
    items: ["sessions"],
    says: {
      fr: "Connexion ouverte sur un téléphone ou une tablette : {period}",
      en: "Open sign-in on a phone or tablet: {period}",
    },
    amount: 400,
    unit: "day",
    source: {
      outside: "platform repository (T39)",
      decision: D07,
      written: "Ends after **400 days**",
    },
  },
  {
    items: ["sessions"],
    says: {
      fr: "Dans un navigateur : {period} sans utilisation si vous cochez « Rester connecté sur cet ordinateur »",
      en: "In a browser: {period} without use if you tick “Stay signed in on this computer”",
    },
    amount: 30,
    unit: "day",
    source: {
      milliseconds: LONG_SESSION,
      decision: D08,
      written: "| Session | 30 days without use",
    },
  },
  {
    items: ["sessions"],
    says: { fr: "sinon {period} au plus", en: "otherwise {period} at most" },
    amount: 12,
    unit: "hour",
    source: {
      milliseconds: SHORT_SESSION,
      decision: D08,
      written: "**12 hours at most, enforced by the server**",
    },
  },
]

const catalogs = { fr, en }
const supportPages = { fr: supportFr, en: supportEn }
const deletionPages = { fr: deletionFr, en: deletionEn }

const phrase = ({ amount, unit }: Period, lang: "fr" | "en") =>
  `${amount} ${UNITS[unit][lang][amount === 1 ? 0 : 1]}`

/** Every "30 jours" or "30 days" a text says. */
const periodsIn = (text: string, lang: "fr" | "en") => {
  const units = Object.values(UNITS).flatMap((unit) => [...unit[lang]])
  const pattern = new RegExp(`\\d+ (?:${units.join("|")})(?!\\p{L})`, "gu")
  return [...text.matchAll(pattern)].map(([found]) => found)
}

type Texts = { [key: string]: string | Texts }

/** The periods of each text that says one, by key. */
const periodsOf = (
  texts: Texts,
  lang: "fr" | "en",
  prefix = "",
): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(texts).flatMap(([key, text]) => {
      if (typeof text !== "string")
        return Object.entries(periodsOf(text, lang, `${prefix}${key}.`))
      const periods = periodsIn(text, lang)
      return periods.length > 0 ? [[`${prefix}${key}`, periods]] : []
    }),
  )

/** The first period of an item that is written in this unit. */
const periodOf = (item: Item, unit: Unit) => {
  const found = PERIODS.find(
    (period) => period.items.includes(item) && period.unit === unit,
  )
  if (!found) throw new Error(`No period of ${item} in ${unit}s`)
  return found
}
const TIMETABLE = periodOf("identifiers", "year")
const BACKUPS = periodOf("backups", "day")
const SET_ASIDE = periodOf("setAside", "day")
const DELETED_ITEM = periodOf("deletedItems", "day")
const DELETION_PROOF = periodOf("deletionProof", "day")
const CLOSED_ACCOUNT = periodOf("closedAccount", "day")
const UNUSED_SIGN_IN = periodOf("unusedSignIn", "day")
const SHORT_BROWSER_SESSION = periodOf("sessions", "hour")

/** In the unit of the constant: a month has no fixed number of days. */
const inUnitOf = (constant: string, { amount, unit }: Period) => {
  const { hours } = UNITS[unit]
  if (constant.endsWith("_MONTHS")) return unit === "month" ? amount : null
  return hours === null ? null : (amount * hours) / 24
}

/** The default of `export const NAME = parsePositiveInt(env.NAME, 365)`. */
const serverConstant = (name: string) => {
  const value = serverConstants.match(
    new RegExp(
      `export const ${name} = parsePositiveInt\\(\\s*env\\.${name},\\s*(\\d+),?\\s*\\)`,
    ),
  )?.[1]
  return value === undefined ? undefined : Number(value)
}

/** The value of `const NAME = 30`. */
const plainConstant = (source: string, name: string) =>
  Number(source.match(new RegExp(`^const ${name} = (\\d+)$`, "m"))?.[1])

const title = (period: Period) =>
  `${period.items.join(" and ")}: ${phrase(period, "en")}`

const compared = PERIODS.flatMap((period) =>
  "constant" in period.source
    ? [{ period, constant: period.source.constant }]
    : [],
)
const comparedWithCode = PERIODS.flatMap((period) =>
  "milliseconds" in period.source ? [{ period, source: period.source }] : [],
)
const comparedWithPhone = PERIODS.flatMap((period) =>
  "phoneConstant" in period.source ? [{ period, source: period.source }] : [],
)
/** Only the decision to compare with: the two lists above check theirs. */
const decided = PERIODS.flatMap((period) =>
  "decision" in period.source &&
  period.source.decision &&
  !("milliseconds" in period.source) &&
  !("phoneConstant" in period.source)
    ? [{ period, source: period.source }]
    : [],
)
const waiting = PERIODS.flatMap((period) =>
  "waitsFor" in period.source
    ? [`${title(period)}, waits for ${period.source.waitsFor}`]
    : [],
)

const expectDecision = (source: { decision?: string; written?: string }) => {
  if (!source.decision) return
  expect(read(source.decision).replace(/\s+/g, " ")).toContain(source.written)
}

describe("the retention periods of the privacy policy", () => {
  it.each(compared.map((entry) => [entry.constant, entry] as const))(
    "equal the server's %s",
    (name, { period }) => {
      expect(serverConstant(name)).toBe(inUnitOf(name, period))
    },
  )

  it.each(
    comparedWithCode.map((entry) => [title(entry.period), entry] as const),
  )(
    "equal the duration in the code and the decision, %s",
    (_, { period, source }) => {
      expect(source.milliseconds / 3_600_000).toBe(
        period.amount * (UNITS[period.unit].hours ?? 0),
      )
      expectDecision(source)
    },
  )

  it.each(
    comparedWithPhone.map(
      (entry) => [entry.source.phoneConstant, entry] as const,
    ),
  )("equal the phone's %s and the decision", (name, { period, source }) => {
    expect({ days: plainConstant(phoneConstants, name) }).toEqual({
      days: period.unit === "day" ? period.amount : undefined,
    })
    expectDecision(source)
  })

  it.each(decided.map((entry) => [title(entry.period), entry] as const))(
    "equal the decision, %s",
    (_, { source }) => expectDecision(source),
  )

  it.each(["fr", "en"] as const)(
    "are the ones the %s text says, no more and no less",
    (lang) => {
      for (const [item, text] of Object.entries(
        catalogs[lang].retention.items,
      )) {
        const expected = PERIODS.filter((period) =>
          period.items.includes(item as Item),
        ).map((period) => phrase(period, lang))
        expect(
          { item, periods: [...new Set(periodsIn(text, lang))].sort() },
          "add a period of the text to PERIODS, with its source",
        ).toEqual({ item, periods: [...new Set(expected)].sort() })
      }
    },
  )

  it.each(
    PERIODS.flatMap((period) =>
      period.items.flatMap((item) =>
        (["fr", "en"] as const).map(
          (lang) =>
            [
              `${lang}, ${item}: ${period.says[lang]}`,
              period,
              item,
              lang,
            ] as const,
        ),
      ),
    ),
  )("are on the right promise, %s", (_, period, item, lang) => {
    expect(catalogs[lang].retention.items[item]).toContain(
      period.says[lang].replace("{period}", phrase(period, lang)),
    )
  })

  it("are the same for data set aside in a browser, and in the code both share", () => {
    for (const days of [
      plainConstant(browserConstants, "ASIDE_DAYS"),
      plainConstant(sharedConstants, "DAYS_OFFERED"),
    ])
      expect(days).toBe(SET_ASIDE.amount)
  })

  it("cover every retention constant of the server", () => {
    // Each new one is compared here from its first day.
    const declared = [
      ...serverConstants.matchAll(/^export const (RETENTION_\w+)/gm),
    ].map(([, name]) => name)
    expect(
      new Set(declared),
      "replace `waitsFor` by `constant` in PERIODS",
    ).toEqual(new Set(compared.map(({ constant }) => constant)))
  })

  it.each(["fr", "en"] as const)(
    "are the same in every other %s text that says one",
    (lang) => {
      const phrasesOf = (periods: Period[]) =>
        periods.map((period) => phrase(period, lang))
      for (const { name, texts, expected } of [
        {
          name: "policy",
          texts: catalogs[lang].account,
          expected: { "deletion.body": [BACKUPS, TIMETABLE] },
        },
        {
          name: "support page",
          texts: supportPages[lang],
          expected: {
            "lostNotes.items.setAside": [SET_ASIDE],
            "lostNotes.items.deleted": [DELETED_ITEM],
            "deletion.effect": [BACKUPS, TIMETABLE],
          },
        },
        {
          name: "deletion page",
          texts: deletionPages[lang],
          expected: {
            "account.none": [UNUSED_SIGN_IN],
            "effect.items.backups": [BACKUPS],
            "effect.items.timetable": [TIMETABLE],
            "effect.items.proof": [DELETION_PROOF, CLOSED_ACCOUNT],
            "action.session": [SHORT_BROWSER_SESSION],
            "dialog.body": [BACKUPS],
          },
        },
      ])
        expect({ name, periods: periodsOf(texts, lang) }).toEqual({
          name,
          periods: Object.fromEntries(
            Object.entries<Period[]>(expected).map(([key, periods]) => [
              key,
              phrasesOf(periods),
            ]),
          ),
        })
    },
  )

  it.each(["data-safety.md", "with-account/data-safety.md"])(
    "are the same in %s of the stores",
    (file) => {
      expect(phrase(TIMETABLE, "en")).toBe("1 year")
      expect(read(`mobile/store/${file}`)).toContain(
        "deleted after a year without use",
      )
    },
  )
})

describe("the date that makes the texts about the account public", () => {
  it("stays empty while a period waits for its constant or the deletion page is missing", () => {
    const missing = [
      ...waiting,
      ...(["account-deletion.tsx", "account-deletion/index.tsx"].some((file) =>
        existsSync(join(repository, "web/src/app", file)),
      )
        ? []
        : ["the page /account-deletion, waits for T34"]),
    ]
    expect(accountTextsArePublic() ? missing : []).toEqual([])
  })
})
