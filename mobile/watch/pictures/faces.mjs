// The shapes of the watch face that ci-mobile-watch.yml takes pictures of: the table of moments of
// the product, then what is hard to fit. It writes and prints as scenes.mjs does, for
// FacePicture.swift.
//
//   node faces.mjs <folder>
import fs from "node:fs"
import path from "node:path"

const folder = path.resolve(process.argv[2])
const examples = path.join(import.meta.dirname, "../contract/examples")

const ENGLISH = {
  Algorithmique: "Algorithms",
  Analyse: "Calculus",
  "TP de réseaux": "Networking lab",
  "Salle 206, Bât. Nautibus": "Room 206, Nautibus Building",
  "Partiel de physique": "Physics midterm",
  Anglais: "French conversation",
}

function usualDay(locale) {
  const file = path.join(examples, "day-of-classes.json")
  const example = JSON.parse(fs.readFileSync(file, "utf8"))
  const translate = (text) => (locale === "en" ? (ENGLISH[text] ?? text) : text)
  return {
    ...example.document,
    locale,
    events: example.document.events.map((event) => ({
      ...event,
      title: translate(event.title),
      location: translate(event.location),
    })),
  }
}

const LONG = {
  fr: {
    name: "Mathématiques pour l’informatique - TD groupe 4",
    room: "Amphi 2, Bâtiment Portalis, Campus Sud",
    exam: "Rattrapage de droit constitutionnel",
  },
  en: {
    name: "Mathematics for computer science - Tutorial group 4",
    room: "Hall 2, Portalis Building, South Campus",
    exam: "Constitutional law resit examination",
  },
}

function scenesOf(locale) {
  const day = usualDay(locale)
  const write = (name, value) => {
    const file = path.join(folder, `face-${locale}-${name}.json`)
    fs.writeFileSync(file, JSON.stringify(value))
    return file
  }
  const usual = write("usual", day)
  const long = LONG[locale]
  const first = day.events.find(({ uid }) => uid === "algo")
  /** Only the first class, with these changes. */
  const only = (name, changes, more = {}) =>
    write(name, { ...day, events: [{ ...first, ...changes }], ...more })
  const late = { refreshedAt: "2026-12-10T06:30:00+01:00" }
  const january = {
    startsAt: "2027-01-04T08:00:00+01:00",
    endsAt: "2027-01-04T10:00:00+01:00",
  }

  const at = (moment, document = usual, more = {}) => ({
    FACE_AT: moment,
    FACE_DOCUMENT: document,
    ...more,
  })
  const before = "2026-12-14T07:30:00+01:00"
  const evening = "2026-12-13T18:00:00+01:00"
  const inStyle = (style, names) =>
    names.map((name) => [
      `${style.replace(" ", "-")}-face-${name}`,
      { ...moments[name], FACE_STYLE: style },
    ])

  const moments = {
    "01-before": at(before),
    "02-began-9-min-ago": at("2026-12-14T08:09:00+01:00"),
    "03-began-11-min-ago": at("2026-12-14T08:11:00+01:00"),
    "04-free-period-two-together": at("2026-12-14T12:15:00+01:00"),
    "05-no-room": at("2026-12-14T14:10:00+01:00"),
    "06-last-class": at("2026-12-14T16:25:00+01:00"),
    "07-evening-no-name": at("2026-12-14T17:30:00+01:00"),
    "08-nothing-left": at("2026-12-15T10:00:00+01:00"),
    "09-data-ended": at("2026-12-28T00:00:00+01:00"),
    "10-nothing-received": at(before, "nothing"),
    "11-locked": at(before, "nothing", { FACE_LOCKED: "1" }),
    "20-long-name": at(before, only("long-name", { title: long.name })),
    "21-long-room": at(before, only("long-room", { location: long.room })),
    "22-all-long": at(
      before,
      only("all-long", { title: long.name, location: long.room }),
    ),
    "23-exam": at(
      before,
      only("exam", { title: long.exam, location: "Amphi A", isExam: true }),
    ),
    "24-last-with-room": at(
      "2026-12-14T08:30:00+01:00",
      only("last", { location: "Amphi A" }),
    ),
    "25-old": at(before, only("old", {}, late)),
    "26-old-tomorrow": at(evening, only("old-tomorrow", {}, late)),
    "27-holiday": at(
      "2026-12-20T11:00:00+01:00",
      only("holiday", january, { through: "2027-01-06T00:00:00+01:00" }),
    ),
    "28-old-nothing-left": at(
      "2026-12-15T10:00:00+01:00",
      write("old-nothing-left", { ...day, events: [], ...late }),
    ),
  }
  const styled = [
    "01-before",
    "04-free-period-two-together",
    "23-exam",
    "26-old-tomorrow",
  ]
  return [
    ...Object.entries(moments).map(([name, scene]) => [
      `usual-face-${name}`,
      scene,
    ]),
    // The words of a language change nothing to the colours.
    ...(locale === "fr"
      ? [
          ...inStyle("one color", [
            ...Object.keys(moments).filter((name) => name < "20"),
            "23-exam",
            "26-old-tomorrow",
          ]),
          ...inStyle("dimmed", styled),
          ...inStyle("hidden", styled),
        ]
      : []),
  ]
}

// The second one has the 12-hour clock.
const REGIONS = { fr: "fr_FR", en: "en_US" }

for (const locale of ["fr", "en"])
  for (const [name, scene] of scenesOf(locale))
    console.log(
      [
        `${locale}-${name}`,
        REGIONS[locale],
        ...Object.entries(scene).map(([key, value]) => `${key}=${value}`),
      ].join("\t"),
    )
