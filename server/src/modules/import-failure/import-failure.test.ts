import { BadRequestException } from "@nestjs/common"
import { AxiosError } from "axios"
import {
  CalendarFetchClassification,
  CalendarFetchFailure,
} from "modules/fetch/models/calendar-fetch-failure"
import {
  ImportFailedException,
  readImportFailure,
} from "modules/import-failure/import-failure"
import { ImportFailureReason } from "modules/import-failure/import-failure.model"

const LINK = "https://edt.example.fr/a.ics"

const answered = (
  status: number,
  classification: CalendarFetchClassification,
) =>
  new CalendarFetchFailure(
    classification,
    new AxiosError("text", "ERR", undefined, undefined, {
      status,
      statusText: "",
      headers: {},
      config: { headers: {} as never },
      data: "",
    }),
  )

const reasonOf = (
  classification: CalendarFetchClassification,
  url = LINK,
  error: Error = new Error(),
) => readImportFailure(url, classification, error).reason

describe("readImportFailure", () => {
  it.each<[CalendarFetchClassification, string]>([
    ["timeout", "school_not_answering"],
    ["connection_reset", "school_not_answering"],
    ["connection_refused", "school_closed"],
    ["service_unavailable", "school_closed"],
    ["no_events", "no_classes"],
    ["invalid_ical", "not_a_calendar"],
    ["http_client", "link_refused"],
    ["authentication", "link_refused"],
    ["dns_permanent", "unknown_site"],
    ["refused", "unknown_site"],
    ["unknown", "unknown"],
  ])("reads %s as %s", (classification, reason) => {
    expect(reasonOf(classification)).toBe(reason)
  })

  it("reads an error of the server of the school as no answer", () => {
    expect(reasonOf("unknown", LINK, answered(500, "unknown"))).toBe(
      "school_not_answering",
    )
  })

  it("knows the schools that answer 403 when they are closed", () => {
    const error = answered(403, "authentication")
    expect(
      reasonOf("authentication", "https://edt.inp-toulouse.fr/a.ics", error),
    ).toBe("school_closed")
    expect(reasonOf("authentication", LINK, error)).toBe("link_refused")
  })

  it("says that only the school can repair it, but not on a slow day", () => {
    const link =
      "https://edt-ics.universite-paris-saclay.fr/ical/a/schedule.ics"
    expect(reasonOf("no_events", link)).toBe("school_only")
    expect(reasonOf("timeout", link)).toBe("school_not_answering")
  })

  it("sees two links without a space once they failed", () => {
    expect(
      reasonOf("no_events", `${LINK}https://ade.example.fr/other.ics`),
    ).toBe("two_links")
  })

  it("knows the example of our guide once it failed", () => {
    const link =
      "https://planif.esiee.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=1&projectId=6"
    expect(reasonOf("no_events", link)).toBe("guide_example")
    expect(reasonOf("unknown", link, answered(500, "unknown"))).toBe(
      "school_not_answering",
    )
    expect(reasonOf("timeout", link)).toBe("school_not_answering")
  })
})

describe("ImportFailedException", () => {
  it("keeps the status and the fields that installed apps read", () => {
    const cause = new BadRequestException("Unsupported calendar URL")
    const importFailure = {
      reason: ImportFailureReason.Empty,
      software: null,
      linkPage: null,
    }
    const error = new ImportFailedException(cause, importFailure)
    expect(error.getStatus()).toBe(400)
    expect(error.message).toBe(cause.message)
    expect(error.getResponse()).toEqual({
      ...(cause.getResponse() as object),
      importFailure,
    })
  })
})
