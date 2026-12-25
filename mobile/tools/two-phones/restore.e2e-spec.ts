/** @jest-environment ./jest/node-environment.js */
import type { StudentEdit } from "@/db"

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
  createReport,
  EVERYWHERE,
  type Look,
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

/** One item of each kind, and three events. */
const fill = (type: Student["type"]) =>
  type(
    ...oneOfEachKind,
    event(EVENT, { location: "Porte 4" }),
    newEvent(POOL, "Piscine"),
    newEvent(JUDO, "Judo"),
  )

/** D02: every device that held the item offers it. */
const OFFERED = "offered back on A, offered back on B"

const isThere = (look: Look, record: string) =>
  (["A", "B", "server"] as const)
    .filter((side) => `personalEvent/${record}` in look.records[side])
    .map((side) => (side === "server" ? "on the server" : `on ${side}`))
    .join(", ") || NOWHERE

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
    const student = await startStudent(async (type) => {
      await importCalendar("Licence")
      fill(type)
      type(newEvent(OLD, "Ancien"))
    })
    const { type, open, openOffline } = student
    await open("A", () => type(remove(OLD)))
    report.step("A and B hold the same account. A deletes [Ancien]")
    const copy = takeCopy()
    report.step("COPY of the database")

    const SPORT = `sport-${Date.now()}`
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
      await importCalendar("Sport", SPORT)
    })
    await open("B", () =>
      type(
        change("task", TASK, { text: "Carte de B" }),
        newEvent(ORAL, "Oral", { description: "Sujet 4" }),
      ),
    )
    report.step(
      "A, then B, change every kind of item, and the server has it all",
    )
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
    report.step("In airplane mode, both type more, and B deletes [Piscine]")

    const said = await restore(copy, "with the command")
    report.step(
      `RESTORE of the copy, then the command: ${said?.split("\n")[0]}`,
    )
    for (const phone of ["A", "B", "A", "B"] as const) await open(phone)
    report.step("A comes back, then B, then both again")

    const NO_CALENDAR = "Sport (calendar_not_found)"
    const before = await student.look()
    const calendar =
      "the restored server never knew this calendar, as its README says"
    report.check(
      "refused on A",
      NO_CALENDAR,
      before.refused.A.join(", "),
      calendar,
    )
    report.check(
      "refused on B",
      NO_CALENDAR,
      before.refused.B.join(", "),
      calendar,
    )
    await open("A", () => addCalendarAgain("Sport", SPORT))
    for (const phone of ["B", "A"] as const) await open(phone)
    report.step("The student adds the calendar [Sport] again on A")

    const look = await student.look()
    report.checkSame(look)
    report.check(
      "refused on A and B",
      "",
      [...look.refused.A, ...look.refused.B].join(", "),
    )
    report.checkTexts(look, {
      Dentiste: [NOWHERE, "typed over on A"],
      "Salle B12": [NOWHERE, "typed over on A"],
      "Porte 4": [NOWHERE, "cleared on A"],
      "Prendre la carte": [NOWHERE, "typed over on A"],
      "Exercice 3": [NOWHERE, "typed over on B"],
      Ancien: [NOWHERE, "deleted by the student"],
      Piscine: [OFFERED, "deleted on B, which had not seen a text of it"],
      "Prendre le bonnet": [OFFERED, "the same"],
      "Carte de B": [
        NOWHERE,
        "LOST. D02 loss 3: A held an older value of this field and came back first",
      ],
    })
    report.check(
      "[Ancien], deleted before the copy",
      NOWHERE,
      isThere(look, OLD),
    )
    report.check(
      "[Piscine], whose deletion had not left B",
      NOWHERE,
      isThere(look, POOL),
    )
    report.check(
      "[Judo], deleted after the copy",
      EVERYWHERE,
      isThere(look, JUDO),
      "COMES BACK. D02 and D11: the copy does not know this deletion",
    )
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
    const student = await startStudent(fill)
    const { type, open, openOffline } = student
    let copy = takeCopy()
    report.step("A and B hold the same account. COPY 1 of the database")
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
    await openOffline("B", () =>
      type(
        event(EVENT, { description: "Apporter la radio" }),
        event(POOL, { description: "Prendre le bonnet" }),
        event(ORAL, { location: "Salle C3" }),
      ),
    )
    report.step(
      "Both change items, then B types in airplane mode and stays closed",
    )

    await restore(copy, "with the command")
    report.step("RESTORE 1, from copy 1, with the command")
    await open("A")
    await open("A", () =>
      type(
        event(EVENT, { title: "Dentiste, 9 h" }),
        remove(POOL),
        remove(JUDO),
      ),
    )
    report.step(
      "A comes back, renames [Dentiste], deletes [Piscine] and [Judo]",
    )
    if (isNewer) {
      copy = takeCopy()
      report.step("COPY 2 of the database")
    }
    await open("A", () =>
      type(
        change("subject", SUBJECT, { note: "Note de A" }),
        newEvent(INTERNSHIP, "Stage"),
      ),
    )
    await restore(copy, "with the command")
    report.step(
      `A types more. RESTORE 2, from copy ${isNewer ? 2 : 1}, with the command`,
    )
    for (const phone of ["A", "B", "A", "B"] as const) await open(phone)
    report.step("A comes back, then B, which missed both, then both again")

    const look = await student.look()
    report.checkSame(look)
    report.check(
      "refused on A and B",
      "",
      [...look.refused.A, ...look.refused.B].join(", "),
    )
    report.checkTexts(look, {
      Dentiste: [NOWHERE, "typed over on B"],
      "Dentiste de B": [NOWHERE, "typed over on A, which had seen it"],
      "Salle B12": [NOWHERE, "typed over on B"],
      "Note de B": [NOWHERE, "typed over on A, which had seen it"],
      "Prendre la carte": [NOWHERE, "typed over on A"],
      ...(isNewer && {
        Judo: [
          "offered back on B",
          "one line too many: after a restore, B cannot tell that A had seen this text",
        ],
        Piscine: [
          "offered back on B",
          "deleted on A, with a text it had not seen",
        ],
        "Prendre le bonnet": ["offered back on B", "the same"],
      }),
    })
    const lost = "COMES BACK. D02 and D11: the copy does not know this deletion"
    report.check(
      "[Judo], deleted between the two restores",
      isNewer ? NOWHERE : EVERYWHERE,
      isThere(look, JUDO),
      isNewer ? "copy 2 knows the deletion, and B had not heard of it" : lost,
    )
    report.check(
      "[Piscine], deleted between the two restores",
      isNewer ? NOWHERE : EVERYWHERE,
      isThere(look, POOL),
      isNewer ? "the same" : lost,
    )
    report.end()
  },
  LIMIT_MS,
)

it(
  "forgotten: a restore where the command was forgotten",
  async () => {
    const report = createReport("3. A restore where the command was forgotten")
    const lea = await startStudent(fill)
    const tom = await startStudent(fill)
    const zoe = await startStudent(fill)
    const max = await startStudent(fill)
    const copy = takeCopy()
    report.step(
      "Léa, Tom, Zoé and Max have two phones each. COPY of the database",
    )
    const typeOnA = ({ type }: Student) =>
      type(
        event(EVENT, { title: "Dentiste de A" }),
        change("subject", SUBJECT, { note: "Note de A" }),
      )
    for (const student of [lea, tom, zoe, max])
      await student.open("A", () => typeOnA(student))
    await lea.open("B", () => lea.type(newEvent(ORAL, "Oral")))
    await max.open("A", () => max.type(newEvent(PERMIT, "Permis")))
    report.step(
      "Phone A of each types two texts. Léa adds [Oral] on phone B, and Max adds [Permis] on phone A",
    )

    await restore(copy, "command forgotten")
    report.step("RESTORE of the copy. NOBODY runs the command")

    const overwritten = {
      Dentiste: [NOWHERE, "typed over on A"],
      "Salle B12": [NOWHERE, "typed over on A"],
    } as const

    report.step(
      "LÉA: both phones are ahead, and nobody wrote since the restore",
    )
    for (const phone of ["A", "B", "A"] as const) await lea.open(phone)
    const ofLea = await lea.look()
    report.checkSame(ofLea)
    report.checkTexts(ofLea, overwritten)

    report.step("TOM: phone B, not ahead, writes first. Phone A is still ahead")
    await tom.open("B", () =>
      tom.type(event(EVENT, { title: "Dentiste de B, après" })),
    )
    for (const phone of ["A", "B"] as const) await tom.open(phone)
    const ofTom = await tom.look()
    report.checkSame(ofTom)
    report.checkTexts(ofTom, {
      ...overwritten,
      "Dentiste de B, après": [
        NOWHERE,
        "LOST. D11 and D02 loss 3: without the command, a value written since the restore can be replaced",
      ],
    })

    const CAUGHT_UP = "D11: the check helps only until the counter catches up"
    const writeMoreOnB = ({ open, type }: Student) =>
      open("B", () => {
        type(event(JUDO, { location: "Dojo" }))
        type(change("task", CLASS_TASK, { text: "Exercices 3 et 4" }))
        type(change("task", TASK, { text: "Carte de B" }))
        type(event(EVENT, { location: "Porte 5" }))
        type(event(EVENT, { description: "Apporter la radio" }))
      })
    const onServer = {
      Dentiste: [EVERYWHERE, "the title of the copy is back, on phone A too"],
      "Prendre la carte": [NOWHERE, "typed over on B"],
      "Porte 4": [NOWHERE, "typed over on B"],
      "Dentiste de A": [
        NOWHERE,
        `LOST, and not offered back: phone A took the item of the server. ${CAUGHT_UP}`,
      ],
    } as const
    const compared = {
      ...onServer,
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
      "the student sees no message",
    )
    report.check(
      "differs between phone A and the server",
      "personalEvent, subject, task",
      ofZoe.differences.A,
      `NOT THE SAME, until somebody runs the command. ${CAUGHT_UP}`,
    )
    report.checkTexts(ofZoe, {
      ...onServer,
      "Salle B12": ["on B, on the server", "phone A shows [Note de A]"],
      "Note de A": ["on A", `ONLY ON PHONE A. ${CAUGHT_UP}`],
      "Exercice 3": ["on A", "phone A missed what B typed over it"],
      "Exercices 3 et 4": ["on B, on the server", `MISSING ON A. ${CAUGHT_UP}`],
      Dojo: ["on B, on the server", `MISSING ON A. ${CAUGHT_UP}`],
    })

    report.step(
      "MAX: the same, but phone A holds one more item than the server, so it compares",
    )
    await writeMoreOnB(max)
    for (const phone of ["A", "B", "A"] as const) await max.open(phone)
    const ofMax = await max.look()
    report.checkSame(ofMax)
    report.checkTexts(ofMax, compared)

    const said = giveNewEpochsLate()
    report.step(`The command is run LATE: ${said.split("\n")[0]}`)
    for (const phone of ["A", "B", "A"] as const) await zoe.open(phone)
    const late = await zoe.look()
    report.step("ZOÉ opens both phones again")
    report.checkSame(late)
    report.checkTexts(late, compared)
    report.end()
  },
  LIMIT_MS,
)
