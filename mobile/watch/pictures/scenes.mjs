// The screens that ci-mobile-watch.yml takes pictures of: fixed documents and fixed hours, with
// made-up classes. Writes the documents in a folder, then prints one line for each picture:
// its name, the region of the watch, then the variables that app/Screens/Picture.swift reads.
// The first line has none: it is the real app, that has received nothing.
//
//   node scenes.mjs <folder>
import fs from "node:fs"
import path from "node:path"

const folder = path.resolve(process.argv[2])

const COLORS = {
  indigo: "#3F51B5",
  teal: "#009688",
  orange: "#FF9800",
  pink: "#E91E63",
  brown: "#795548",
  navy: "#283593",
  green: "#2E7D32",
  slate: "#607D8B",
}

const TEXTS = {
  fr: {
    algo: ["Algorithmique", "B204"],
    maths: [
      "Mathématiques pour l’informatique - TD groupe 4",
      "Salle 206, Bât. Nautibus",
    ],
    exam: ["Partiel de physique", "Amphi Ampère"],
    lab: ["TP de réseaux", "Salle machines 3"],
    english: ["Anglais", null],
    unnamed: [null, "B101"],
    law: ["Droit constitutionnel", "Amphi 2, Bâtiment Portalis, Campus Sud"],
    statistics: ["Statistiques", "C112"],
    january: ["Rentrée du semestre", "Amphi A"],
    vacation: "Vacances de Noël",
    welcome: "Journée d’intégration",
    openDay: "Journée portes ouvertes",
    openDayPlace: "Cour d’honneur",
    teachers: ["Mme Exemple", "M. Modèle"],
  },
  en: {
    algo: ["Algorithms", "B204"],
    maths: [
      "Mathematics for computer science - Tutorial group 4",
      "Room 206, Nautibus Building",
    ],
    exam: ["Physics midterm", "Ampère Hall"],
    lab: ["Networking lab", "Computer room 3"],
    english: ["French conversation", null],
    unnamed: [null, "B101"],
    law: ["Constitutional law", "Hall 2, Portalis Building, South Campus"],
    statistics: ["Statistics", "C112"],
    january: ["Start of term", "Hall A"],
    vacation: "Winter break",
    welcome: "Welcome day",
    openDay: "University open day",
    openDayPlace: "Main courtyard",
    teachers: ["Ms Example", "Mr Model"],
  },
}

const at = (day, hour) => `2026-12-${day}T${hour}:00+01:00`

function makeDocument(locale, changes = {}) {
  const texts = TEXTS[locale]
  const event = (uid, name, day, from, to, color, more = {}) => ({
    uid,
    title: texts[name][0],
    location: texts[name][1],
    startsAt: at(day, from),
    endsAt: at(day, to),
    color: COLORS[color],
    isExam: false,
    teachers: [],
    tasksLeft: 0,
    ...more,
  })
  const allDay = (uid, title, firstDay, dayAfterLast, color) => ({
    uid,
    title,
    location: null,
    firstDay,
    dayAfterLast,
    color: COLORS[color],
    isExam: false,
    teachers: [],
    tasksLeft: 0,
  })
  return {
    version: 1,
    revision: 1,
    locale,
    timeZone: "Europe/Paris",
    state: "ready",
    through: "2026-12-28T00:00:00+01:00",
    refreshedAt: at(14, "06:30"),
    events: [
      event("algo", "algo", 14, "08:00", "10:00", "indigo"),
      event("maths", "maths", 14, "10:15", "12:15", "teal", {
        teachers: texts.teachers,
        tasksLeft: 2,
      }),
      event("exam", "exam", 14, "14:00", "16:00", "pink", { isExam: true }),
      event("lab", "lab", 14, "14:00", "15:30", "orange"),
      event("english", "english", 14, "16:15", "17:30", "brown"),
      event("unnamed", "unnamed", 15, "09:00", "10:00", "navy"),
      event("law", "law", 15, "10:15", "12:15", "green"),
      event("statistics", "statistics", 16, "08:00", "10:00", "slate"),
      event("friday", "algo", 18, "14:00", "16:00", "indigo"),
      event("monday", "statistics", 21, "08:00", "10:00", "slate"),
    ],
    allDay: [
      {
        ...allDay(
          "open-day",
          texts.openDay,
          "2026-12-15",
          "2026-12-16",
          "orange",
        ),
        location: texts.openDayPlace,
      },
    ],
    ...changes,
  }
}

function scenesOf(locale) {
  const texts = TEXTS[locale]
  const base = makeDocument(locale)
  const write = (name, value) => {
    const file = path.join(folder, `${locale}-${name}.json`)
    fs.writeFileSync(file, JSON.stringify(value))
    return file
  }
  const usual = write("usual", base)
  const allDay = (uid, title, firstDay, dayAfterLast, location = null) => ({
    ...base.allDay[0],
    uid,
    title,
    location,
    firstDay,
    dayAfterLast,
  })
  const weekend = write("weekend", {
    ...base,
    refreshedAt: at(19, "06:30"),
    allDay: [
      allDay("welcome", texts.welcome, "2026-12-19", "2026-12-20"),
      allDay(
        "open-day",
        texts.openDay,
        "2026-12-20",
        "2026-12-21",
        texts.openDayPlace,
      ),
    ],
  })
  const [title, location] = texts.january
  const holiday = write("holiday", {
    ...base,
    through: "2027-01-06T00:00:00+01:00",
    refreshedAt: at(24, "06:30"),
    events: [
      {
        ...base.events[0],
        title,
        location,
        startsAt: "2027-01-04T08:00:00+01:00",
        endsAt: "2027-01-04T10:00:00+01:00",
      },
    ],
    allDay: [allDay("vacation", texts.vacation, "2026-12-19", "2027-01-04")],
  })
  const wrongHours = write("wrong-hours", {
    ...base,
    events: base.events.map((event) =>
      event.uid === "lab" ? { ...event, endsAt: at(14, "13:00") } : event,
    ),
  })
  const change = (name, changes) =>
    write(name, {
      ...base,
      events: base.events.map((event) => ({ ...event, ...changes[event.uid] })),
    })
  const together = change("together", { exam: { isExam: false } })
  const crowded = change("crowded", {
    algo: { startsAt: at(14, "13:30"), endsAt: at(14, "15:00") },
    maths: { startsAt: at(14, "14:10"), endsAt: at(14, "15:15") },
  })
  // Three classes in progress are the last ones of the day.
  const lastOnes = change("last-ones", {
    maths: { startsAt: at(14, "14:30"), endsAt: at(14, "17:30") },
    english: { startsAt: at(15, "08:00"), endsAt: at(15, "08:45") },
  })
  const fresh = write("fresh", { ...base, refreshedAt: at(22, "06:30") })
  const newer = write("newer", { version: 2 })

  const scene = (moment, more = {}, documents = usual) => ({
    PICTURE_AT: moment,
    PICTURE_DOCUMENTS: documents,
    ...more,
  })
  // Tomorrow has two events, and both end before they begin.
  const dayToCheck = change("day-to-check", {
    unnamed: { endsAt: at(15, "08:00") },
    law: { endsAt: at(15, "08:00") },
  })
  return {
    "01-before": scene(at(14, "07:30")),
    "02-during": scene(at(14, "09:00")),
    "03-exam-next": scene(at(14, "11:30")),
    "04-free-afternoon": scene(at(14, "12:30")),
    "05-two-in-progress": scene(at(14, "14:30")),
    "06-no-room": scene(at(14, "15:40")),
    "07-evening": scene(at(14, "18:00")),
    "08-long-room": scene(at(15, "09:30")),
    "09-weekend": scene(at(19, "11:00"), {}, weekend),
    "10-holiday": scene(at(24, "11:00"), {}, holiday),
    "11-old-data": scene(at(18, "11:00")),
    "12-old-during": scene(at(18, "14:30")),
    "13-update-needed": scene(at(14, "09:00"), {}, `${usual}:${newer}`),
    "14-wrong-hours": scene(at(14, "12:30"), {}, wrongHours),
    "15-no-class": scene(at(22, "09:00"), {}, fresh),
    "16-nothing-received": scene(at(14, "09:00"), {}, ""),
    "17-locked": scene(at(14, "09:00"), { PICTURE_LOCKED: "1" }, ""),
    "18-no-class-old": scene(at(22, "09:00")),
    "19-two-together": scene(at(14, "13:00"), {}, together),
    "20-details": scene(at(14, "09:00"), { PICTURE_OPEN: "maths" }),
    "21-details-exam": scene(at(14, "11:30"), { PICTURE_OPEN: "exam" }),
    "22-old-data-sentence": scene(at(18, "11:00"), { PICTURE_OPEN: "notice" }),
    "23-all-day": scene(at(19, "11:00"), { PICTURE_OPEN: "all day" }, weekend),
    "24-hours-to-check": scene(
      at(14, "12:30"),
      { PICTURE_OPEN: "notice" },
      wrongHours,
    ),
    // The list: what was open is not in the document any more.
    "25-all-day-gone": scene(at(14, "09:00"), { PICTURE_OPEN: "all day" }),
    "26-four-in-progress": scene(at(14, "14:30"), {}, crowded),
    // The warning at the top names the day that has no line.
    "27-day-to-check": scene(at(14, "17:00"), {}, dayToCheck),
    "28-not-read": scene(at(14, "09:00"), { PICTURE_NOT_READ: "1" }, ""),
    "29-last-in-progress": scene(at(14, "14:45"), {}, lastOnes),
    "30-scrolled": scene(at(14, "09:00"), { PICTURE_TOP: "event exam" }),
    "31-scrolled-tomorrow": scene(at(14, "09:00"), {
      PICTURE_TOP: "event unnamed",
    }),
    "32-end": scene(at(14, "09:00"), { PICTURE_TOP: "event monday" }),
    // The second class puts the first one behind the pinned "Tomorrow" header.
    "33-pinned-tomorrow": scene(at(14, "09:00"), { PICTURE_TOP: "event law" }),
    "40-dimmed": scene(at(14, "09:00"), { PICTURE_DIMMED: "1" }),
    "41-private": scene(at(14, "09:00"), { PICTURE_PRIVATE: "1" }),
  }
}

// The second one has the 12-hour clock.
const REGIONS = { fr: "fr_FR", en: "en_US" }

console.log("fr-usual-00-start\tfr_FR")
for (const locale of ["fr", "en"])
  for (const [size, more] of [
    ["usual", {}],
    ["largest", { PICTURE_LARGEST_TEXT: "1" }],
  ])
    for (const [name, scene] of Object.entries(scenesOf(locale)))
      console.log(
        [
          `${locale}-${size}-${name}`,
          REGIONS[locale],
          ...Object.entries({ ...scene, ...more }).map(
            ([key, value]) => `${key}=${value}`,
          ),
        ].join("\t"),
      )
