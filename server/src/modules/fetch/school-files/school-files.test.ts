import { readFileSync, writeFileSync } from "fs"
import { join } from "path"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import strategies from "modules/fetch/schools/schools"
import { FetchService } from "modules/fetch/services/fetch.service"
import { isAsked } from "test-utils/is-asked"
import { changedClasses, SavedClass } from "./changed-classes"

/** One file per system, and an address of the school whose rules read it. */
const FILES = [
  { file: "ade-esiee", system: "ADE", host: "planif.esiee.fr" },
  { file: "ade-angers", system: "ADE", host: "edt.univ-angers.fr" },
  {
    file: "hyperplanning-le-havre",
    system: "Hyperplanning",
    host: "hplanning.univ-lehavre.fr",
  },
  { file: "celcat", system: "CELCAT", host: "example.org" },
  { file: "generic", system: "Generic", host: "example.org" },
]

const savedClass = (event: FetcherCalendarEvent): SavedClass => ({
  id: event.uid,
  title: event.title,
  start: event.start.toISOString(),
  end: event.end.toISOString(),
  place: event.location,
})

const readSchoolFile = async (file: string, host: string) => {
  jest
    .spyOn(IcalFetcher.prototype, "fetch")
    .mockResolvedValue(
      parseIcal(readFileSync(join(__dirname, `${file}.ics`), "utf-8")),
    )
  const events = await new FetchService(strategies).fetchEvents(
    { url: `https://${host}/classes.ics` },
    null,
  )
  return events.map(savedClass)
}

describe("classes read from the files of schools", () => {
  afterEach(() => jest.restoreAllMocks())

  it.each(FILES)(
    "$system: the classes of $file.ics did not change",
    async ({ file, host }) => {
      const classes = await readSchoolFile(file, host)
      const expectedFile = join(__dirname, `${file}.expected.json`)

      if (isAsked(process.env.UPDATE_SCHOOL_FILES))
        writeFileSync(expectedFile, `${JSON.stringify(classes, null, 2)}\n`)

      const expected = JSON.parse(
        readFileSync(expectedFile, "utf-8"),
      ) as SavedClass[]
      const changes = changedClasses(expected, classes)
      if (changes.length > 0)
        throw new Error(
          [
            `Classes of ${file}.ics that changed: ${changes.length}`,
            ...changes,
            "Tasks, exam marks and hidden classes follow these values. See server/src/modules/fetch/school-files/README.md.",
          ].join("\n"),
        )
    },
  )
})
