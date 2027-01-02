import { randomUUID } from "node:crypto"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { SyncService } from "modules/sync/engine/sync.service"
import type {
  SyncAnswer,
  SyncRequest,
} from "modules/sync/models/sync-message.model"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import { readModel, type StoredCalendar } from "test-utils/sync/sync-examples"
import { personOf, readState, writeState } from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

jest.setTimeout(120_000)

const ACCOUNTS = 35
const REQUESTS = 15
/** Support deletes a calendar of the account at each of these turns. */
const SUPPORT_TURNS = [4, 6, 8, 10]

const HOUR = 3_600_000
const START = Date.parse("2026-10-04T08:00:00Z")

/** Mulberry32: the same seed always gives the same requests. */
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
}

/**
 * What one student can add. The first eight show the same classes, and each of
 * the others differs from them in one way.
 */
const createCalendars = (): StoredCalendar[] => {
  const [school, otherSchool] = [randomUUID(), randomUUID()]
  const settings = { auth: { username: "example", password: "example" } }
  return [
    ...Array.from({ length: 8 }, () => ["l3-info", school, null]),
    ["l3-info", otherSchool, null],
    ["l3-info", null, null],
    ["l3-info", school, settings],
    ["anglais-b2", null, null],
  ].map(([address, schoolId, customData]) => ({
    address: address as string,
    customData: customData as StoredCalendar["customData"],
    calendar: {
      id: randomUUID(),
      token: randomUUID(),
      name: "The name somebody gave",
      schoolName: "Université de Rennes",
      schoolId: schoolId as string | null,
      lastUpdatedAt: "2026-10-04T06:00:00.000Z",
      createdAt: "2026-09-02T08:00:00.000Z",
    },
  }))
}

type Change = SyncRequest["changes"][number]

const RULE = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}

/** Few items and few values, so that devices often meet on the same field. */
class Student {
  private readonly sent: Change[] = []
  private readonly random: () => number
  private lastId = 0

  constructor(
    seed: number,
    private readonly links: string[],
  ) {
    this.random = randomFrom(seed)
  }

  private below(limit: number) {
    return Math.floor(this.random() * limit)
  }

  private one<T>(...values: T[]): T {
    return values[this.below(values.length)]
  }

  private often(chance: number) {
    return this.random() < chance
  }

  private some(object: Record<string, () => unknown>, chance: number) {
    return Object.fromEntries(
      Object.entries(object)
        .filter(() => this.often(chance))
        .map(([name, value]) => [name, value()]),
    )
  }

  private fieldsOf(kind: string): Record<string, () => unknown> {
    const title = () => this.one("Dentiste", "Piscine", "cafe\u0301 \0", "")
    const color = () => this.one("#2F6FED", "#ff0000", "red")
    const mark = () => this.one("yes", "no", null, "maybe")
    // A part of a newer version is refused, with its field, and never dropped.
    const date = () => ({
      event: this.one("e1", "e2", "e9"),
      day: this.one("2026-10-20", "2026-10-27", "2026-10-27", "2026-02-30"),
      ...(this.often(0.1) && { hour: 8 }),
    })
    switch (kind) {
      case "personalEvent":
        return {
          title,
          color,
          time: () => ({
            startsAt: this.one("2026-10-20T13:00:00Z", "2026-10-21T08:00:00Z"),
            endsAt: "2026-10-21T10:00:00Z",
          }),
          location: () => this.one("Lyon", null, "x".repeat(501)),
          description: () => this.one<unknown>("note", null, 12),
          exam: mark,
          repeat: () =>
            this.one<unknown>(
              null,
              RULE,
              { ...RULE, from: "2026-10-21", shift: 1 },
              { ...RULE, unit: "month", until: "2027-06-30" },
              { ...RULE, zone: this.one("US/Eastern", "+02:00") },
              { ...RULE, except: [] },
            ),
          partOf: () => this.one<unknown>(null, date()),
        }
      case "dateMark":
        return { date, hidden: () => this.one<unknown>(true, false, null) }
      case "calendar":
        return {
          name: () => this.one("Mon L3", "Anglais", "x".repeat(501)),
          visible: () => this.one<unknown>(true, true, false, "yes"),
          color: () => this.one("#2F6FED", null, "red"),
        }
      case "task":
        return {
          owner: () =>
            this.one<object>(
              { personalEvent: this.one("e1", "e2", "e3") },
              {
                classId: "CM-ALG-3",
              },
            ),
          text: () => this.one("Lire", "Relire", "x".repeat(2001)),
          done: () => this.one<unknown>(true, false, "yes"),
          position: () => this.one("V", "a0", "é"),
        }
      case "classMark":
        return {
          class: () => ({
            uid: "u1",
            title: this.one("Algèbre", "Analyse"),
            titleKey: "algebre",
            start: "2026-10-20T13:00:00Z",
            end: null,
            location: null,
            calendarId: "c1",
            hadTwin: false,
          }),
          hidden: () => this.one<unknown>(true, false, null),
          exam: mark,
        }
      default:
        return {
          rawTitle: title,
          title: () => this.one("Maths", null),
          color,
          emoji: () => this.one("📐", null),
          note: () => this.one("salle 3", null, "x".repeat(10_001)),
          hidden: () => this.one<unknown>(true, null),
          newer: () => 1,
        }
    }
  }

  private newChange(version: number, sentAt: number): Change {
    const kind = this.one(
      "personalEvent",
      "personalEvent",
      "task",
      "task",
      "subject",
      "classMark",
      "dateMark",
      "dateMark",
      "calendar",
      "calendar",
      "calendar",
      "grade",
    )
    const items = kind === "calendar" ? 12 : 3
    const record = `${kind === "personalEvent" ? "e" : kind[0]}${1 + this.below(items)}`
    const earlier = this.sent.filter(
      (change) => change.kind === kind && change.record === record,
    )
    const change = {
      id: `change-${++this.lastId}`,
      kind,
      record,
      at: this.often(0.15)
        ? null
        : new Date(sentAt - this.below(30) * HOUR + HOUR).toISOString(),
      seen: this.below(version + 1),
      ...(earlier.length > 0 &&
        this.often(0.3) && { replaces: [this.one(...earlier).id] }),
    }
    if (this.often(0.1))
      return {
        ...change,
        delete: true,
        ...(this.often(0.5) && { withEvent: true }),
        ...(this.often(0.6) && {
          tasks: ["t1", "t2", "t3"].filter(() => this.often(0.6)),
        }),
      }
    const all = this.fieldsOf(kind)
    // Whole items often enough: a creation needs its fields.
    const set = this.some(all, this.one(0.3, 1, 1))
    return {
      ...change,
      ...(kind === "calendar" &&
        this.often(0.95) && { link: this.one(...this.links, "unknown") }),
      set: Object.keys(set).length > 0 ? set : { color: "" },
    }
  }

  request(
    { id, epoch, version }: { id: string; epoch: string; version: number },
    now: number,
    missing: readonly string[],
    held: readonly string[],
  ): SyncRequest {
    // A clock may be wrong: only the time between the two texts counts.
    const sentAt = now + this.one(0, 0, -5 * HOUR, 48 * HOUR)
    const changes = Array.from({ length: this.below(6) }, () =>
      this.sent.length > 0 && this.often(0.2)
        ? this.one(...this.sent)
        : this.newChange(version, sentAt),
    )
    // The student sees that a calendar is gone, and imports a link again.
    if (missing.length > 0 && this.often(0.8))
      changes.push(
        Object.assign(this.newChange(version, sentAt), {
          kind: "calendar",
          record: this.one(...missing),
          delete: undefined,
          // Often one that the account has already.
          link: this.often(0.5)
            ? this.one(...held, "unknown")
            : this.one(...this.links, "unknown"),
          set: { visible: true, ...this.some(this.fieldsOf("calendar"), 0.3) },
        }),
      )
    this.sent.push(...changes)
    return {
      account: id,
      epoch: this.often(0.03) ? randomUUID() : epoch,
      position: this.one(version, 0, this.below(version + 1)),
      sentAt: new Date(sentAt).toISOString(),
      format: 1,
      changes,
    }
  }
}

describe("random students", () => {
  let service: SyncService
  let dataSource: DataSource
  const { answerOf } = readModel()

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    service = module.get(SyncService)
    dataSource = module.get(DataSource)
  })

  /** Its first calendar, deleted for good or only marked. */
  const loseCalendar = async (accountId: string, now: Date, turn: number) => {
    const { records } = await readState(dataSource, accountId, now)
    const calendar = records.find((record) => record.calendar)?.calendar
    if (!calendar) return
    if (turn % 4 === 0) await dataSource.manager.delete(Calendar, calendar)
    else await dataSource.manager.softDelete(Calendar, calendar)
  }

  it("get the answers of the model of client-core", async () => {
    const counts: Record<string, number> = {}
    for (let seed = 1; seed <= ACCOUNTS; seed++) {
      const calendars = createCalendars()
      const student = new Student(
        seed,
        calendars.map(({ calendar }) => calendar.token),
      )
      const id = randomUUID()
      const person = personOf(`student-${seed}`)
      await writeState(
        dataSource,
        {
          now: new Date(START).toISOString(),
          account: { id, epoch: randomUUID(), version: 0, restores: [] },
          calendars,
          records: [],
          accepted: [],
        },
        person.subject,
      )
      for (let turn = 1; turn <= REQUESTS; turn++) {
        const now = new Date(START + turn * 7 * HOUR)
        if (SUPPORT_TURNS.includes(turn)) await loseCalendar(id, now, turn)
        const before = await readState(dataSource, id, now)
        const missing = before.records.filter(
          ({ calendar }) => calendar === null,
        )
        const request = student.request(
          before.account,
          now.getTime(),
          missing.map(({ record }) => record),
          before.calendars
            .filter(({ calendar }) =>
              before.records.some((record) => record.calendar === calendar.id),
            )
            .map(({ calendar }) => calendar.token),
        )
        const answer = JSON.parse(
          JSON.stringify(await service.sync(person, request, now)),
        ) as SyncAnswer

        // The seed and the turn name the request that failed.
        expect({ seed, turn, answer }).toEqual({
          seed,
          turn,
          answer: answerOf(before, request),
        })
        const goneCalendars = answer.records.filter(
          (record) => "calendar" in record && record.calendar === null,
        )
        const isAlive = (id: string) =>
          answer.records.some(
            (record) =>
              record.record === id && "calendar" in record && record.calendar,
          )
        const isMergedNow = (id: string) =>
          answer.records.some(
            (record) => record.record === id && "mergedInto" in record,
          )
        for (const name of [
          ...missing.flatMap(({ record }) =>
            isAlive(record)
              ? "added again"
              : isMergedNow(record)
                ? "added again, merged"
                : [],
          ),
          ...answer.results.map(({ status }) => status),
          ...goneCalendars.map(() => "calendar gone"),
          ...answer.records.flatMap((record) => {
            if (!("fields" in record)) return []
            const { repeat, partOf, date } = record.fields
            return [
              ...(repeat ? ["series"] : []),
              ...(partOf ? ["part of a series"] : []),
              ...(date ? ["mark"] : []),
            ]
          }),
        ])
          counts[name] = (counts[name] ?? 0) + 1
      }
    }
    // Every rule was met: a test that only refuses proves nothing.
    expect(counts.ok).toBeGreaterThan(100)
    expect(counts.older).toBeGreaterThan(10)
    expect(counts.gone).toBeGreaterThan(10)
    expect(counts.refused).toBeGreaterThan(10)
    expect(counts.merged).toBeGreaterThan(10)
    expect(counts["calendar gone"]).toBeGreaterThan(0)
    expect(counts["added again"]).toBeGreaterThan(5)
    expect(counts["added again, merged"]).toBeGreaterThan(5)
    expect(counts.series).toBeGreaterThan(50)
    expect(counts["part of a series"]).toBeGreaterThan(50)
    expect(counts.mark).toBeGreaterThan(50)
  })
})
