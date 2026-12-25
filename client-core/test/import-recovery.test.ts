import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  type GuidePicture,
  IMPORT_FAILURE_REASONS,
  IMPORT_RECOVERY_TEXTS,
  type ImportFailureReason,
  LINK_GUIDES,
  pictureSize,
  planRecovery,
  readImportFailure,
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
    options: { pasted?: string; assistant?: string } = {},
  ) =>
    planRecovery(failure(reason, software), { pasted: PASTED, ...options })
      .guides

  it("opens the steps of the screen that the link shows", () => {
    expect(guides("ade_page_new", "ade_new")).toEqual(["ade_share"])
    expect(guides("ade_page_old", "ade_old")).toEqual(["ade_export"])
    expect(guides("celcat_page", "celcat")).toEqual(["celcat_mail"])
  })

  it("asks which of the two screens of ADE when nothing tells", () => {
    const ade = ["ade_share", "ade_export"]
    expect(guides("link_refused", null, { assistant: "ade" })).toEqual(ade)
    expect(guides("nothing_selected", null)).toEqual(ade)
    const short =
      "https://ade.example.fr/jsp/custom/modules/plannings/.shu?invented"
    expect(guides("ade_link_too_early", "ade_old", { pasted: short })).toEqual(
      ade,
    )
  })

  it("trusts the link before the picked school", () => {
    expect(guides("celcat_page", "celcat", { assistant: "ade" })).toEqual([
      "celcat_mail",
    ])
  })

  it("asks among all screens when nothing is known", () => {
    expect(guides("unknown", "later")).toEqual(LINK_GUIDES)
  })

  it("asks no new link when only the school has a problem", () => {
    const next = (reason: ImportFailureReason) =>
      planRecovery(failure(reason), { pasted: PASTED }).next
    expect(next("school_not_answering")).toBe("try_again")
    expect(next("school_closed")).toBe("try_again")
    expect(next("school_only")).toBe("no_link")
    expect(next("no_classes")).toBe("new_link")
  })
})

describe("the comparison with the right link", () => {
  it("is for what is not a calendar link", () => {
    const isAnotherThing = (reason: ImportFailureReason) =>
      planRecovery(failure(reason), { pasted: PASTED }).isAnotherThing
    expect(isAnotherThing("ade_page_old")).toBe(true)
    expect(isAnotherThing("not_a_link")).toBe(true)
    expect(isAnotherThing("cut_link")).toBe(false)
  })
})

describe("shortenPasted", () => {
  it("shows no parameter, since they can open a timetable", () => {
    expect(shortenPasted(PASTED)).toBe("ade.example.fr/portal/…")
    expect(shortenPasted("  mon\nemploi du temps ")).toBe("mon emploi du temps")
    expect(shortenPasted("a".repeat(90))).toHaveLength(45)
  })
})

describe("texts and pictures", () => {
  const { fr, en } = IMPORT_RECOVERY_TEXTS

  it("has words for every reason in both languages", () => {
    for (const reason of IMPORT_FAILURE_REASONS) {
      const { words } = planRecovery(failure(reason), { pasted: PASTED })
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

  it("never tells a student the version of their software", () => {
    for (const { guides } of [fr, en])
      for (const { screen } of Object.values(guides))
        expect(screen).not.toMatch(/\b(?:ADE|nouveau|ancien|new|old)\b/iu)
  })
})
