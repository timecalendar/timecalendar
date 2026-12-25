/** @jest-environment ./jest/node-environment.js */
import type { StudentEdit } from "@/db"
import { readUserCalendars } from "@/features/calendar-sources/data/user-calendars"

import {
  CLASS_TASK,
  EVENT,
  importCalendar,
  MATHS_MARK,
  oneOfEachKind,
  SUBJECT,
  TASK,
} from "./phones"
import {
  addCalendarAgain,
  after,
  createReport,
  EVERYWHERE,
  importOwnCalendar,
  type Items,
  NOWHERE,
  startStudent,
  type Student,
} from "./rehearsal"
import {
  forgetCopies,
  giveNewEpochsLate,
  requireOwnDatabase,
  restore,
  takeCopy,
} from "./server-copy"

// The three rehearsals of a restore (T40, D11). README.md says how to start them.

const LIMIT_MS = 180_000

const POOL = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f61"
const JUDO = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f62"
const OLD = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f63"
const PERMIT = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f64"
const PERMIT_TASK = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f65"
const ORAL = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f66"
const INTERNSHIP = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f67"

const newEvent = (
  record: string,
  title: string,
  more: Record<string, string> = {},
): StudentEdit => ({
  do: "create",
  kind: "personalEvent",
  record,
  fields: {
    title,
    color: "#112233",
    time: {
      startsAt: "2027-01-13T08:00:00Z",
      endsAt: "2027-01-13T09:00:00Z",
    },
    ...more,
  },
})
const newTask = (
  record: string,
  text: string,
  personalEvent: string,
): StudentEdit => ({
  do: "create",
  kind: "task",
  record,
  fields: { owner: { personalEvent }, text },
})
const change = (
  kind: StudentEdit["kind"],
  record: string,
  fields: Record<string, string | boolean | null>,
) => ({ do: "change", kind, record, fields }) as StudentEdit
const event = (record: string, fields: Record<string, string | null>) =>
  change("personalEvent", record, fields)
const remove = (record: string): StudentEdit => ({
  do: "delete",
  kind: "personalEvent",
  record,
})

/** One item of each kind, and two more events. */
const FILL: readonly StudentEdit[] = [
  ...oneOfEachKind,
  event(EVENT, { location: "Porte 4" }),
  newEvent(POOL, "Piscine"),
  newEvent(JUDO, "Judo"),
]
const fill = (type: Student["type"]) => type(...FILL)
const FILLED = after({}, ...FILL)

/** D02: every device that held the item offers it. */
const OFFERED = "offered back on A, offered back on B"
const COMES_BACK =
  "COMES BACK. D02 and D11: the copy does not know its deletion"

beforeAll(() => {
  requireOwnDatabase()
})
afterAll(forgetCopies)

it(
  "ahead: a restore with two phones ahead of the server",
  async () => {
    const report = createReport(
      "1. A restore with two phones ahead of the server",
    )
    report.step("A and B hold the same account. A deletes [Ancien]")
    let course = ""
    const student = await startStudent(report, async (type) => {
      await importCalendar("Licence")
      course = readUserCalendars()[0]!.subscriptionId!
      type(...FILL, newEvent(OLD, "Ancien"))
    })
    const { type, open, openOffline } = student
    await open("A", () => type(remove(OLD)))
    report.step("COPY of the database")
    const copy = takeCopy()

    report.step("A, then B, change every kind of item")
    const address = `sport-${Date.now()}`
    let sport = ""
    await open("A", async () => {
      type(
        change("subject", SUBJECT, { note: "Note de A" }),
        change("classMark", MATHS_MARK, { exam: "forced" }),
        event(EVENT, { title: "Dentiste de A", location: null }),
        change("task", TASK, { text: "Carte de A", done: true }),
        newEvent(PERMIT, "Permis"),
        newTask(PERMIT_TASK, "Photos d'identité", PERMIT),
        remove(JUDO),
      )
      sport = await importOwnCalendar("Mon sport", "Sport", address)
    })
    const oldLink = student.onServer().links[sport]
    report.check(
      "the server has the calendar [Mon sport]",
      "true",
      `${oldLink !== undefined}`,
    )
    await open("B", () =>
      type(
        change("task", TASK, { text: "Carte de B" }),
        newEvent(ORAL, "Oral", { description: "Sujet 4" }),
      ),
    )
    report.step("In airplane mode, both type more, and B deletes [Piscine]")
    await openOffline("A", () =>
      type(
        event(EVENT, { description: "Apporter la radio" }),
        event(POOL, { description: "Prendre le bonnet" }),
      ),
    )
    await openOffline("B", () =>
      type(
        change("task", CLASS_TASK, { text: "Exercices 3 et 4" }),
        remove(POOL),
      ),
    )

    report.step("RESTORE of the copy, then the command")
    await restore(report, copy, "with the command")
    report.step(
      "A comes back, then B, then both again. The restored server never knew [Mon sport]",
    )
    for (const phone of ["A", "B", "A", "B"] as const)
      await open(phone, undefined, ["Mon sport (calendar_not_found)"])

    report.step("The student adds the calendar [Mon sport] again on A")
    let newLink = ""
    await open("A", async () => {
      newLink = await addCalendarAgain(sport, address)
    })
    for (const phone of ["B", "A"] as const) await open(phone)

    const look = await student.look()
    report.checkItems(look, {
      ...after(
        FILLED,
        change("subject", SUBJECT, { note: "Note de A" }),
        change("classMark", MATHS_MARK, { exam: "forced" }),
        event(EVENT, {
          title: "Dentiste de A",
          location: null,
          description: "Apporter la radio",
        }),
        change("task", TASK, { text: "Carte de A", done: true }),
        change("task", CLASS_TASK, { text: "Exercices 3 et 4" }),
        newEvent(PERMIT, "Permis"),
        newTask(PERMIT_TASK, "Photos d'identité", PERMIT),
        newEvent(ORAL, "Oral", { description: "Sujet 4" }),
        remove(POOL),
      ),
      [`calendar/${course}`]: { name: "Licence", visible: true },
      [`calendar/${sport}`]: { name: "Mon sport", visible: true },
    })
    report.check(
      "the link of [Mon sport]",
      "a new one on A, on B, on the server",
      `${newLink === oldLink ? "the old" : "a new"} one ${
        (["A", "B", "server"] as const)
          .filter((side) => look.links[side][sport] === newLink)
          .map((side) => (side === "server" ? "on the server" : `on ${side}`))
          .join(", ") || NOWHERE
      }`,
    )
    report.checkTexts(look, {
      Dentiste: [NOWHERE, "typed over on A"],
      "Salle B12": [NOWHERE, "typed over on A"],
      "Porte 4": [NOWHERE, "cleared on A"],
      "Prendre la carte": [NOWHERE, "typed over on A"],
      "Exercice 3": [NOWHERE, "typed over on B"],
      Ancien: [NOWHERE, "deleted before the copy"],
      Judo: [EVERYWHERE, COMES_BACK],
      Piscine: [OFFERED, "deleted on B, which had not seen a text of it"],
      "Prendre le bonnet": [OFFERED, "the same"],
      "Carte de B": [
        NOWHERE,
        "LOST. D02 loss 3: A held an older value of this field and came back first",
      ],
    })
    report.end()
  },
  LIMIT_MS,
)

it.each(["newer", "same"] as const)(
  "twice: a phone that missed two restores, the second from the %s copy",
  async (second) => {
    const isNewer = second === "newer"
    const report = createReport(
      `2. A phone that missed two restores, the second from ${isNewer ? "a newer copy" : "the same copy"}`,
    )
    report.step("A and B hold the same account. COPY 1 of the database")
    const student = await startStudent(report, fill)
    const { type, open, openOffline } = student
    let copy = takeCopy()
    report.step("Both change items")
    await open("A", () =>
      type(
        change("task", TASK, { text: "Carte de A" }),
        newEvent(PERMIT, "Permis"),
      ),
    )
    await open("B", () =>
      type(
        change("subject", SUBJECT, { note: "Note de B" }),
        event(EVENT, { title: "Dentiste de B" }),
        newEvent(ORAL, "Oral"),
      ),
    )
    await open("A")
    report.step(
      "B types [Exercice 5], which A never receives, then more in airplane mode, and stays closed",
    )
    await open("B", () =>
      type(change("task", CLASS_TASK, { text: "Exercice 5" })),
    )
    await openOffline("B", () =>
      type(
        event(EVENT, { description: "Apporter la radio" }),
        event(POOL, { description: "Prendre le bonnet" }),
        event(ORAL, { location: "Salle C3" }),
      ),
    )

    report.step("RESTORE 1, from copy 1, with the command")
    await restore(report, copy, "with the command")
    report.step(
      "A comes back, renames [Dentiste], deletes [Piscine] and [Judo]",
    )
    await open("A")
    await open("A", () =>
      type(
        event(EVENT, { title: "Dentiste, 9 h" }),
        remove(POOL),
        remove(JUDO),
      ),
    )
    if (isNewer) {
      report.step("COPY 2 of the database")
      copy = takeCopy()
    }
    report.step("A types more")
    await open("A", () =>
      type(
        change("subject", SUBJECT, { note: "Note de A" }),
        newEvent(INTERNSHIP, "Stage"),
      ),
    )
    report.step(`RESTORE 2, from copy ${isNewer ? 2 : 1}, with the command`)
    await restore(report, copy, "with the command")
    report.step("A comes back, then B, which missed both, then both again")
    for (const phone of ["A", "B", "A", "B"] as const) await open(phone)

    const look = await student.look()
    report.checkItems(
      look,
      after(
        FILLED,
        change("subject", SUBJECT, { note: "Note de A" }),
        event(EVENT, {
          title: "Dentiste, 9 h",
          description: "Apporter la radio",
        }),
        change("task", TASK, { text: "Carte de A" }),
        change("task", CLASS_TASK, { text: "Exercice 5" }),
        newEvent(PERMIT, "Permis"),
        newEvent(ORAL, "Oral", { location: "Salle C3" }),
        newEvent(INTERNSHIP, "Stage"),
        ...(isNewer
          ? [remove(POOL), remove(JUDO)]
          : [event(POOL, { description: "Prendre le bonnet" })]),
      ),
    )
    report.checkTexts(look, {
      Dentiste: [NOWHERE, "typed over on B"],
      "Dentiste de B": [NOWHERE, "typed over on A, which had seen it"],
      "Salle B12": [NOWHERE, "typed over on B"],
      "Note de B": [NOWHERE, "typed over on A, which had seen it"],
      "Prendre la carte": [NOWHERE, "typed over on A"],
      "Exercice 3": [NOWHERE, "typed over on B"],
      "Exercice 5": [EVERYWHERE, "only B could give it back"],
      ...(isNewer
        ? {
            Judo: [
              "offered back on B",
              "one line too many: after a restore, B cannot tell that A had seen this text",
            ],
            Piscine: [
              "offered back on B",
              "deleted on A, with a text it had not seen",
            ],
            "Prendre le bonnet": ["offered back on B", "the same"],
          }
        : {
            Judo: [EVERYWHERE, COMES_BACK],
            Piscine: [EVERYWHERE, COMES_BACK],
          }),
    })
    report.end()
  },
  LIMIT_MS,
)

it(
  "forgotten: a restore where the command was forgotten",
  async () => {
    const report = createReport("3. A restore where the command was forgotten")
    report.step("Léa, Tom, Zoé, Ana and Max have two phones each")
    const lea = await startStudent(report, fill)
    const tom = await startStudent(report, fill)
    const zoe = await startStudent(report, fill)
    const ana = await startStudent(report, fill)
    const max = await startStudent(report, fill)
    report.step("COPY of the database")
    const copy = takeCopy()
    report.step(
      "Phone A of each types two texts. Léa adds [Oral] on phone B, and Max adds [Permis] on phone A",
    )
    const TYPED_ON_A = [
      event(EVENT, { title: "Dentiste de A" }),
      change("subject", SUBJECT, { note: "Note de A" }),
    ]
    for (const student of [lea, tom, zoe, ana, max])
      await student.open("A", () => student.type(...TYPED_ON_A))
    await lea.open("B", () => lea.type(newEvent(ORAL, "Oral")))
    await max.open("A", () => max.type(newEvent(PERMIT, "Permis")))

    report.step("RESTORE of the copy. NOBODY runs the command")
    await restore(report, copy, "command forgotten")

    const overwritten = {
      Dentiste: [NOWHERE, "typed over on A"],
      "Salle B12": [NOWHERE, "typed over on A"],
    } as const

    report.step(
      "LÉA: both phones are ahead, and nobody wrote since the restore",
    )
    for (const phone of ["A", "B", "A"] as const) await lea.open(phone)
    const ofLea = await lea.look()
    report.checkItems(
      ofLea,
      after(FILLED, ...TYPED_ON_A, newEvent(ORAL, "Oral")),
    )
    report.checkTexts(ofLea, overwritten)

    report.step("TOM: phone B, not ahead, writes first. Phone A is still ahead")
    await tom.open("B", () =>
      tom.type(event(EVENT, { title: "Dentiste de B, après" })),
    )
    for (const phone of ["A", "B"] as const) await tom.open(phone)
    const ofTom = await tom.look()
    report.checkItems(ofTom, after(FILLED, ...TYPED_ON_A))
    report.checkTexts(ofTom, {
      ...overwritten,
      "Dentiste de B, après": [
        NOWHERE,
        "LOST. D11 and D02 loss 3: without the command, a value written since the restore can be replaced",
      ],
    })

    const CAUGHT_UP = "D02 loss 14"
    const TYPED_ON_B = [
      event(JUDO, { location: "Dojo" }),
      change("task", CLASS_TASK, { text: "Exercices 3 et 4" }),
      change("task", TASK, { text: "Carte de B" }),
      event(EVENT, { location: "Porte 5" }),
      event(EVENT, { description: "Apporter la radio" }),
    ]
    /** One edit after the other, so that the counter moves. */
    const writeMoreOnB = ({ open, type }: Student) =>
      open("B", () => {
        for (const edit of TYPED_ON_B) type(edit)
      })
    const inAccount = after(FILLED, ...TYPED_ON_B)
    /** Phone A does not know that the server went back: it keeps some items and misses others. */
    const onA = after(
      inAccount,
      change("subject", SUBJECT, { note: "Note de A" }),
      change("task", CLASS_TASK, { text: "Exercice 3" }),
      remove(JUDO),
      newEvent(JUDO, "Judo"),
    )
    const typedOver = {
      Dentiste: [EVERYWHERE, "the title of the copy is back, on phone A too"],
      "Prendre la carte": [NOWHERE, "typed over on B"],
      "Porte 4": [NOWHERE, "typed over on B"],
      "Dentiste de A": [
        NOWHERE,
        `LOST, and not offered back: phone A took the item of the server. ${CAUGHT_UP}`,
      ],
    } as const
    const apart = {
      ...typedOver,
      "Salle B12": ["on B, on the server", "phone A shows [Note de A]"],
      "Note de A": ["on A", `ONLY ON PHONE A. ${CAUGHT_UP}`],
      "Exercice 3": ["on A", "phone A missed what B typed over it"],
      "Exercices 3 et 4": ["on B, on the server", `MISSING ON A. ${CAUGHT_UP}`],
    } as const
    const compared = {
      ...typedOver,
      "Salle B12": [EVERYWHERE, "the note of the copy is back"],
      "Exercice 3": [NOWHERE, "typed over on B"],
      "Note de A": [NOWHERE, `LOST, and not offered back. ${CAUGHT_UP}`],
    } as const

    report.step(
      "ZOÉ: phone B writes more than phone A had sent, so the server caught up",
    )
    await writeMoreOnB(zoe)
    for (const phone of ["A", "B", "A"] as const) await zoe.open(phone)
    const ofZoe = await zoe.look()
    report.check(
      "what phone A says",
      "upToDate",
      ofZoe.status.A,
      `NOT TRUE, and the student sees no message. ${CAUGHT_UP}`,
    )
    report.checkItems(ofZoe, inAccount, onA)
    report.checkTexts(ofZoe, {
      ...apart,
      Dojo: ["on B, on the server", `MISSING ON A. ${CAUGHT_UP}`],
    })

    report.step(
      "ANA: the same, and phone A deletes [Judo] without having received [Dojo]",
    )
    await writeMoreOnB(ana)
    await ana.open("A")
    report.check(
      "[Dojo] before the deletion",
      "on B, on the server",
      (await ana.look()).find("Dojo"),
    )
    await ana.open("A", () => ana.type(remove(JUDO)))
    for (const phone of ["B", "A"] as const) await ana.open(phone)
    const ofAna = await ana.look()
    const withoutJudo = (items: Items) => after(items, remove(JUDO))
    report.checkItems(ofAna, withoutJudo(inAccount), withoutJudo(onA))
    report.checkTexts(ofAna, {
      ...apart,
      Judo: [NOWHERE, "deleted on A, which had seen it"],
      Dojo: [NOWHERE, `LOST, and not offered back. ${CAUGHT_UP}`],
    })

    report.step(
      "MAX: the same as Zoé, but phone A holds one more item than the server, so it compares",
    )
    await writeMoreOnB(max)
    for (const phone of ["A", "B", "A"] as const) await max.open(phone)
    const ofMax = await max.look()
    report.checkItems(ofMax, after(inAccount, newEvent(PERMIT, "Permis")))
    report.checkTexts(ofMax, compared)

    report.step("The command is run LATE")
    giveNewEpochsLate(report)
    report.step("ZOÉ opens both phones again")
    for (const phone of ["A", "B", "A"] as const) await zoe.open(phone)
    const late = await zoe.look()
    report.checkItems(late, inAccount)
    report.checkTexts(late, compared)
    report.end()
  },
  LIMIT_MS,
)
