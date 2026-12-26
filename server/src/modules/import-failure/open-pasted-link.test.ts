import { AxiosError, type AxiosResponse } from "axios"
import { NoCalendarEventsError } from "modules/fetch/models/calendar-fetch-failure"
import { openPastedLink } from "modules/import-failure/open-pasted-link"

const EXPORT =
  "https://ade.example.fr/jsp/custom/modules/plannings/anonymous_cal.jsp"
const TOKEN = "0123456789abcdef".repeat(4)

/** A school whose links in `working` return classes. Others fail with `failure`. */
const schoolWith = (
  working: string[],
  failure:
    | "no_events"
    | "timeout"
    | "dns_permanent"
    | "invalid_ical" = "invalid_ical",
) =>
  jest.fn(async (link: string) =>
    working.includes(link)
      ? { ok: true as const, events: ["class"] }
      : {
          ok: false as const,
          classification: failure,
          error: new NoCalendarEventsError(),
        },
  )

describe("openPastedLink", () => {
  it("keeps a link that works, even one we would write differently", async () => {
    const link = `${EXPORT}?projectld=1&resources=2`
    const open = schoolWith([link])
    await expect(openPastedLink(link, open)).resolves.toEqual({
      opened: { ok: true, events: ["class"] },
      link,
      importFailure: null,
    })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      "the end of the token",
      `${EXPORT}?data=${TOKEN}`,
      `${EXPORT}?data=${TOKEN},1`,
    ],
    [
      "a letter read wrong by the camera",
      `${EXPORT}?resources=2&projectld=1&calType=ical`,
      `${EXPORT}?resources=2&projectId=1&calType=ical`,
    ],
    [
      "a missing https",
      `ade.example.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?data=${TOKEN},1`,
      `${EXPORT}?data=${TOKEN},1`,
    ],
    [
      "a message around the link",
      `Mon lien : ${EXPORT}?data=${TOKEN},1 merci`,
      `${EXPORT}?data=${TOKEN},1`,
    ],
  ])("repairs %s", async (_, pasted, link) => {
    await expect(
      openPastedLink(pasted, schoolWith([link])),
    ).resolves.toMatchObject({ opened: { ok: true }, link })
  })

  it("reads the group in the page of a school we know", async () => {
    const open = schoolWith(["https://edt.univ-nantes.fr/invented/g123456.ics"])
    await expect(
      openPastedLink("https://edt.univ-nantes.fr/invented/g123456.html", open),
    ).resolves.toMatchObject({
      opened: { ok: true },
      link: "https://edt.univ-nantes.fr/invented/g123456.ics",
    })
  })

  it("never corrects a link because the school is slow", async () => {
    const open = schoolWith([`${EXPORT}?data=${TOKEN},1`], "timeout")
    await expect(
      openPastedLink(`${EXPORT}?data=${TOKEN}`, open),
    ).resolves.toMatchObject({
      opened: { ok: false },
      importFailure: { reason: "school_not_answering" },
    })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it.each([
    "https://edt.univ-nantes.fr/invented/g12.html",
    "https://calendar.google.com/calendar/embed?src=invented%40x.fr",
  ])("changes nothing when the site has an error: %s", async (pasted) => {
    const open = jest.fn(async () => ({
      ok: false as const,
      classification: "unknown" as const,
      error: new AxiosError("500", undefined, undefined, undefined, {
        status: 500,
      } as AxiosResponse),
    }))
    await expect(openPastedLink(pasted, open)).resolves.toMatchObject({
      importFailure: { reason: "school_not_answering" },
    })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it("tells what the corrected link gave when it has no class", async () => {
    await expect(
      openPastedLink(`${EXPORT}?data=${TOKEN}`, schoolWith([], "no_events")),
    ).resolves.toMatchObject({
      opened: { ok: false },
      importFailure: { reason: "no_classes", software: "ade" },
    })
  })

  it("asks no school about a page, even with words around it", async () => {
    const open = schoolWith([])
    await expect(
      openPastedLink("https://ade.example.fr/direct/index.jsp", open),
    ).resolves.toMatchObject({ importFailure: { reason: "ade_page_old" } })
    await expect(
      openPastedLink('"https://ade.example.fr/direct/index.jsp"', open),
    ).resolves.toMatchObject({ importFailure: { reason: "ade_page_old" } })
    expect(open).not.toHaveBeenCalledWith(
      "https://ade.example.fr/direct/index.jsp",
    )
  })

  it.each(["", '"'])(
    "still says it is a page when the link we made from it fails (marks: %s)",
    async (mark) => {
      const page =
        "https://emploidutemps.univ-reunion.fr/direct/index.jsp?resources=1&projectId=2"
      await expect(
        openPastedLink(mark + page + mark, schoolWith([], "no_events")),
      ).resolves.toMatchObject({
        importFailure: { reason: "ade_page_old", linkPage: page },
      })
    },
  )
})
