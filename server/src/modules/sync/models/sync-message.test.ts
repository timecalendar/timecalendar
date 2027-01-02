import { createOpenApiDocument } from "@lyrolab/nest-shared/openapi"
import { openApiOptions } from "config/swagger"
import { SYNC_KINDS } from "modules/sync/kinds/sync-kinds.model"
import { SyncModule } from "modules/sync/sync.module"
import createTestApp from "test-utils/create-test-app"
import { createSchemaChecker } from "test-utils/openapi/create-schema-checker"

const ACCOUNT = "0d52a1f3-0000-4000-8000-000000000001"
const EPOCH = "6f1c0000-0000-4000-8000-000000000002"

// The example of docs/projects/cloud-sync/design.md, with whole ids.
const REQUEST = {
  account: ACCOUNT,
  epoch: EPOCH,
  position: 4210,
  sentAt: "2026-10-04T09:12:31Z",
  format: 1,
  changes: [
    {
      id: "b7",
      kind: "personalEvent",
      record: "e1",
      at: "2026-10-04T08:55:02Z",
      seen: 4198,
      replaces: ["a2"],
      set: { title: "Dentiste" },
    },
    {
      id: "b8",
      kind: "personalEvent",
      record: "e1",
      at: "2026-10-04T08:55:02Z",
      seen: 4198,
      set: { location: null },
    },
    {
      id: "c9",
      kind: "task",
      record: "t4",
      at: "2026-10-04T08:56:40Z",
      seen: 4205,
      delete: true,
    },
    {
      id: "ca",
      kind: "task",
      record: "t5",
      at: "2026-10-04T08:57:10Z",
      seen: 4205,
      delete: true,
      withEvent: true,
    },
    {
      id: "cb",
      kind: "personalEvent",
      record: "e2",
      at: "2026-10-04T08:57:20Z",
      seen: 4205,
      delete: true,
      tasks: ["t5"],
    },
  ],
}

const ANSWER = {
  epoch: EPOCH,
  restart: false,
  restores: null,
  results: [
    { id: "b7", status: "ok", version: 4212 },
    { id: "b8", status: "older", version: 4213 },
    { id: "c9", status: "gone", version: 4214 },
    { id: "d1", status: "merged", into: "c1" },
    {
      id: "d2",
      status: "refused",
      refused: [{ field: "note", reason: "too_long" }],
    },
    {
      id: "d3",
      status: "refused",
      refused: [{ field: null, reason: "account_full" }],
    },
  ],
  records: [
    {
      kind: "subject",
      record: "algebre",
      version: 4211,
      fields: { color: "#2F6FED" },
    },
    {
      kind: "personalEvent",
      record: "e1",
      version: 4213,
      fields: { title: "Dentiste", location: null },
    },
    {
      kind: "task",
      record: "t4",
      version: 4214,
      deleted: true,
      discarded: {
        text: "Rendre le TP avant midi",
        done: false,
        position: "V",
      },
      discardedVersions: { text: 4213, done: 4100, position: 4100 },
    },
    {
      kind: "calendar",
      record: "c2",
      version: 4215,
      deleted: true,
      mergedInto: "c1",
    },
    {
      kind: "calendar",
      record: "c3",
      version: 4216,
      fields: { name: "Cours", visible: true },
      calendar: null,
    },
  ],
  position: 4216,
  more: false,
  count: 865,
}

const answerWithCalendar = (calendar: unknown) => ({
  ...ANSWER,
  records: [
    {
      kind: "calendar",
      record: "c4",
      version: 4216,
      fields: { name: "Cours" },
      calendar,
    },
  ],
})

const RESTART = {
  epoch: EPOCH,
  restart: true,
  restores: [{ epoch: ACCOUNT, position: 4100 }],
  results: [],
  records: [],
  position: 0,
  more: false,
  count: null,
}

const CLASS = {
  uid: "class-1",
  title: "Algèbre TD",
  titleKey: "algebre td",
  start: "2026-12-15T08:00:00Z",
  end: null,
  location: null,
  calendarId: null,
  hadTwin: false,
}

describe("the messages of POST /v1/sync", () => {
  let check: ReturnType<typeof createSchemaChecker>

  beforeAll(async () => {
    const app = await createTestApp({ imports: [SyncModule] })
    check = createSchemaChecker(createOpenApiDocument(app, openApiOptions))
  })

  const changed = (change: object) => ({
    ...REQUEST,
    changes: [{ ...REQUEST.changes[0], ...change }],
  })

  it.each([
    ["the request of the design", REQUEST],
    ["a first download", { ...REQUEST, epoch: null, position: 0, changes: [] }],
    ["a repair", changed({ at: null })],
    [
      "a new calendar",
      changed({
        kind: "calendar",
        link: "token",
        set: { name: "Cours", visible: true },
      }),
    ],
    [
      "a kind, a field and a value of a newer app",
      {
        ...changed({ kind: "grade", set: { value: { of: 20 } }, mood: 1 }),
        app: "newer",
      },
    ],
  ])("accept %s", (_name, request) => {
    expect(check("SyncRequest", request)).toEqual([])
  })

  it.each([
    ["without its account", { ...REQUEST, account: undefined }],
    ["with a change without a time", changed({ at: undefined })],
    ["with a change that does nothing", changed({ set: undefined })],
    ["with a change that sets and deletes", changed({ delete: true })],
    [
      "with a deletion that says no",
      changed({ set: undefined, delete: false }),
    ],
  ])("have no request %s", (_name, request) => {
    // As JSON carries it: an undefined field is absent.
    expect(
      check("SyncRequest", JSON.parse(JSON.stringify(request))),
    ).not.toEqual([])
  })

  it.each([
    ["the answer of the design", ANSWER],
    ["the answer after a restore", RESTART],
    ["a page with others behind it", { ...ANSWER, more: true, count: null }],
  ])("accept %s", (_name, answer) => {
    expect(check("SyncAnswer", answer)).toEqual([])
  })

  it.each([
    ["without a list of restores, even null", { restores: undefined }],
    [
      "with a record neither live nor deleted",
      {
        records: [{ kind: "task", record: "t4", version: 1 }],
      },
    ],
    ["with an unknown status", { results: [{ id: "b7", status: "maybe" }] }],
    ["with a calendar that is a text", answerWithCalendar("token")],
  ])("have no answer %s", (_name, change) => {
    expect(
      check("SyncAnswer", JSON.parse(JSON.stringify({ ...ANSWER, ...change }))),
    ).not.toEqual([])
  })
})

describe("the fields of each kind", () => {
  let check: ReturnType<typeof createSchemaChecker>

  beforeAll(async () => {
    const app = await createTestApp({ imports: [SyncModule] })
    check = createSchemaChecker(createOpenApiDocument(app, openApiOptions))
  })

  const whole = {
    calendar: { name: "Cours", visible: true, color: null },
    subject: {
      rawTitle: "Algèbre TD",
      title: null,
      color: "#2F6FED",
      emoji: "📐",
      note: null,
      exam: "no",
      hidden: null,
    },
    classMark: { class: CLASS, hidden: true, exam: null },
    personalEvent: {
      title: "Dentiste",
      color: "#2F6FED",
      time: {
        startsAt: "2026-12-15T08:00:00Z",
        endsAt: "2026-12-15T09:00:00Z",
      },
      location: null,
      description: null,
      exam: "yes",
      repeat: {
        from: "2026-12-15",
        shift: 0,
        every: 2,
        unit: "week",
        weekdays: [2, 4],
        until: "2027-06-30",
        zone: "Europe/Paris",
      },
      partOf: { event: "e1", day: "2026-12-15" },
    },
    task: {
      owner: { class: CLASS },
      text: "Rendre le TP",
      done: false,
      position: "a0",
    },
    dateMark: { date: { event: "e1", day: "2026-12-22" }, hidden: true },
  }

  it("are described for every kind", () => {
    expect(Object.keys(whole)).toEqual(SYNC_KINDS.map(({ kind }) => kind))
    expect(check("SyncFieldsByKind", whole)).toEqual([])
    expect(
      check("SyncFieldsByKind", { task: { owner: { personalEvent: "e1" } } }),
    ).toEqual([])
    expect(
      check("SyncFieldsByKind", {
        personalEvent: { exam: null, repeat: null, partOf: null },
      }),
    ).toEqual([])
  })

  it.each([
    { calendar: { name: null } },
    { subject: { color: "blue" } },
    { subject: { exam: true } },
    { personalEvent: { exam: "maybe" } },
    { classMark: { class: { uid: "class-1" } } },
    { personalEvent: { time: { startsAt: "2026-12-15T08:00:00Z" } } },
    { task: { owner: {} } },
    { task: { position: "a-0" } },
    { personalEvent: { repeat: { from: "2026-12-15" } } },
    { personalEvent: { partOf: { event: "e1" } } },
    { dateMark: { date: null } },
    { dateMark: { hidden: null } },
  ])("refuse %j", (fields) => {
    expect(check("SyncFieldsByKind", fields)).not.toEqual([])
  })
})
