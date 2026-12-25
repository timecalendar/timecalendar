import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  assistantOfGuides,
  guidesAfter,
  type GuidePicture,
  guidesOfSchool,
  guideVariants,
  IMPORT_FAILURE_REASONS,
  IMPORT_RECOVERY_TEXTS,
  type ImportFailureReason,
  canSendAtOnce,
  LINK_GUIDES,
  type LinkGuide,
  pictureSize,
  isLoginCode,
  isSameLink,
  planRecovery,
  readImportFailure,
  sharedGuideName,
  shortenPasted,
} from "../src/import-recovery"

const failure = (
  reason: ImportFailureReason,
  software: string | null = null,
) => ({
  reason,
  software,
  linkPage: "https://ade.example.fr/portal/",
})
const PASTED = "https://ade.example.fr/portal/?encryptedUrl=invented"

describe("readImportFailure", () => {
  it("reads a reason this version does not know as unknown", () => {
    expect(
      readImportFailure({
        importFailure: { reason: "later", software: "later", linkPage: null },
      }),
    ).toEqual({ reason: "unknown", software: "later", linkPage: null })
  })

  it("never opens anything else than a web page", () => {
    expect(
      readImportFailure({
        importFailure: { reason: "unknown", linkPage: "javascript:alert(1)" },
      }),
    ).toEqual({ reason: "unknown", software: null, linkPage: null })
  })

  it("leaves an answer about something else alone", () => {
    expect(readImportFailure({ statusCode: 429 })).toBeNull()
    expect(readImportFailure(undefined)).toBeNull()
  })
})

describe("planRecovery", () => {
  const guides = (
    reason: ImportFailureReason,
    software: string | null,
    options: { assistant?: string } = {},
  ) => planRecovery(failure(reason, software), options).guides

  it("opens the steps of the screen that the link shows", () => {
    expect(guides("ade_page_new", "ade_new")).toEqual(["ade_share"])
    expect(guides("ade_page_old", "ade_old")).toEqual(["ade_export"])
    expect(guides("celcat_page", "celcat")).toEqual(["celcat_mail"])
  })

  it("asks which of the two screens of ADE when nothing tells", () => {
    const ade = ["ade_share", "ade_export"]
    expect(guides("link_refused", null, { assistant: "ade" })).toEqual(ade)
    expect(guides("ade_link_too_early", "ade")).toEqual(ade)
  })

  it("keeps the screen the student chose when the link only tells the software", () => {
    const early = (assistant: string) =>
      guides("ade_link_too_early", "ade", { assistant })
    expect(early("ade-share")).toEqual(["ade_share"])
    expect(early("celcat-mail")).toEqual(["ade_share", "ade_export"])
    expect(
      guides("ade_page_old", "ade_old", { assistant: "ade-share" }),
    ).toEqual(["ade_export"])
  })

  it("has the steps of both screens of Celcat", () => {
    const login = (assistant: string) =>
      guides("login_page", null, { assistant })
    expect(login("celcat")).toEqual(["celcat_mail", "celcat_list"])
    expect(login("celcat-list")).toEqual(["celcat_list"])
    expect(login("celcat-mail")).toEqual(["celcat_mail"])
  })

  it("trusts the link before the picked school", () => {
    expect(guides("celcat_page", "celcat", { assistant: "ade" })).toEqual([
      "celcat_mail",
    ])
  })

  it("names the steps a student reads like the assistant of a school", () => {
    for (const { slug, guide } of [
      ...guideVariants("ade"),
      ...guideVariants("celcat"),
    ])
      expect(assistantOfGuides([guide])).toBe(slug)
    expect(assistantOfGuides(guidesOfSchool("ade").guides)).toBe("ade")
    expect(assistantOfGuides(LINK_GUIDES)).toBeUndefined()
    expect(sharedGuideName("celcat-list")).toBe("celcat")
    // Old addresses of the website open the steps of `ade` itself.
    expect(sharedGuideName("ade")).toBe("ade")
    expect(sharedGuideName("hplanning")).toBeNull()
  })

  it("keeps the steps a student reads until a link tells another screen", () => {
    const after = (shown: readonly LinkGuide[], software: string | null) =>
      guidesAfter(
        shown,
        { reason: "no_classes", software, linkPage: null },
        "ade-share",
      )
    expect(after(["ade_export"], "ade")).toEqual(["ade_export"])
    expect(after(["ade_export"], null)).toEqual(["ade_export"])
    expect(after(["ade_export"], "ade_new")).toEqual(["ade_share"])
    expect(after(["ade_export"], "celcat")).toEqual(["celcat_mail"])
    // Asked again which screen it is, with no answer yet.
    expect(after(LINK_GUIDES, null)).toEqual(LINK_GUIDES)
    // No guide was shown yet, like for a slow school.
    expect(after([], null)).toEqual(["ade_share"])
  })

  it("asks among all screens when nothing is known", () => {
    expect(guides("unknown", "later")).toEqual(LINK_GUIDES)
  })

  it("asks no new link when only the school has a problem", () => {
    const next = (reason: ImportFailureReason) =>
      planRecovery(failure(reason)).next
    expect(next("school_not_answering")).toBe("try_again")
    expect(next("school_closed")).toBe("try_again")
    expect(next("school_only")).toBe("no_link")
    expect(next("no_classes")).toBe("new_link")
  })

  it("never speaks of a link to a student who picked groups", () => {
    const plan = (reason: ImportFailureReason) =>
      planRecovery(failure(reason), { fromGroups: true })
    for (const reason of ["no_classes", "link_refused"] as const)
      expect(plan(reason)).toMatchObject({
        next: "other_groups",
        words: "empty_groups",
      })
    expect(plan("school_closed").next).toBe("try_again")
  })
})

describe("the comparison with the right link", () => {
  it("is for what is not a calendar link", () => {
    const isAnotherThing = (reason: ImportFailureReason) =>
      planRecovery(failure(reason)).isAnotherThing
    expect(isAnotherThing("ade_page_old")).toBe(true)
    expect(isAnotherThing("not_a_link")).toBe(true)
    expect(isAnotherThing("cut_link")).toBe(false)
  })
})

describe("isLoginCode", () => {
  it.each([
    '{"avecPageConnexion":true,"jeton":"invented"}',
    "https://example.fr/?q=%7B%22jeton%22%3A%22invented%22%7D",
    "moodlemobile://https://moodle.example.fr?qrlogin=invented",
    "otpauth://totp/Example?secret=invented",
    "FIDO:/13086400838107303667",
  ])("knows a code that opens an account: %s", (code) => {
    expect(isLoginCode(code)).toBe(true)
  })

  it.each([PASTED, "https://moodle.example.fr/export.ics", "Salle 12"])(
    "lets another text through: %s",
    (text) => expect(isLoginCode(text)).toBe(false),
  )
})

describe("canSendAtOnce", () => {
  it.each([
    PASTED,
    "webcal://ade.example.fr/feed.ics",
    "http:ade.example.fr/feed.ics",
    "ttps://ade.example.fr/feed",
    "https://10.0.0.1/feed.ics",
    "ade.example.fr/feed?data=invented",
    "Mon agenda : ade.example.fr:8443/feed",
    "FIDO:/13086400838107303667",
  ])("sends what looks like a link or a login code: %s", (text) =>
    expect(canSendAtOnce(text)).toBe(true),
  )

  it.each([
    "",
    "On se voit à 18h ?",
    "Secret/2026.",
    "moi@example.fr",
    "Je ne peux pas venir ://",
    "https: on se voit à 18h ?",
    "/Volumes/jean.dupont/Documents/private.pdf",
    "file:///Volumes/jean.dupont/private.pdf",
  ])("keeps a private text on the device: %s", (text) =>
    expect(canSendAtOnce(text)).toBe(false),
  )
})

describe("isSameLink", () => {
  it("knows the failed link under another way to write it", () => {
    const link = "https://ade.example.fr/feed?data=invented"
    expect(isSameLink(link, ` ${link}\n`)).toBe(true)
    expect(isSameLink(link, link.replace("https", "webcal"))).toBe(true)
    expect(isSameLink(link, `${link}2`)).toBe(false)
  })
})

describe("shortenPasted", () => {
  it("shows no parameter, since they can open a timetable", () => {
    expect(shortenPasted(PASTED)).toBe("ade.example.fr/portal/…")
    expect(shortenPasted("  mon\nemploi du temps ")).toBe("mon emploi du temps")
    expect(shortenPasted("a".repeat(90))).toHaveLength(45)
  })

  it.each([
    ["ade.example.fr/feed?data=invented", "ade.example.fr/feed…"],
    ["ade.example.fr/feed#invented", "ade.example.fr/feed…"],
    [
      "Mon lien : https://ade.example.fr/feed?a=1",
      "Mon lien : ade.example.fr/feed…",
    ],
    ["data=invented&resources=12", "data…"],
    ["ade.example.fr/feed?data=inv ented", "ade.example.fr/feed…"],
    ["ade.example.fr/feed\n?data=inv\nented", "ade.example.fr/feed…"],
  ])("keeps them out of what is not quite a link: %s", (pasted, shown) => {
    expect(shortenPasted(pasted)).toBe(shown)
  })
})

describe("texts and pictures", () => {
  const { fr, en } = IMPORT_RECOVERY_TEXTS

  it("has words for every reason in both languages", () => {
    for (const reason of IMPORT_FAILURE_REASONS) {
      const { words } = planRecovery(failure(reason))
      expect(fr.reasons[words].title).not.toBe("")
      expect(en.reasons[words].title).not.toBe("")
    }
  })

  it("has as many steps in both languages", () => {
    for (const guide of LINK_GUIDES)
      expect(en.guides[guide].steps).toHaveLength(fr.guides[guide].steps.length)
  })

  it.each(Object.keys(fr.pictures) as GuidePicture[])(
    "has the picture %s for both schemes, with its size",
    (picture) => {
      const { width, height } = pictureSize(picture)
      for (const file of [picture, `${picture}-dark`]) {
        const png = readFileSync(
          fileURLToPath(new URL(`../pictures/${file}.png`, import.meta.url)),
        )
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
          width * 1.5,
          height * 1.5,
        ])
      }
    },
  )

  it("tells the guides that share a name apart by their screen", () => {
    expect(guideVariants("ade-export")).toBe(guideVariants("ade"))
    expect(guideVariants("celcat")).toHaveLength(2)
    expect(guideVariants("hplanning")).toEqual([])
    for (const { slug, guide } of [
      ...guideVariants("ade"),
      ...guideVariants("celcat"),
    ])
      expect(guidesOfSchool(slug).guides).toEqual([guide])
  })

  it("never tells a student the version of their software", () => {
    for (const { guides } of [fr, en])
      for (const { screen } of Object.values(guides))
        expect(screen).not.toMatch(/\b(?:ADE|nouveau|ancien|new|old)\b/iu)
  })
})
