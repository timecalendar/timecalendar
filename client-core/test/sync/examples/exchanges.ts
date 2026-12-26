import {
  ACCOUNT,
  ALGEBRA,
  ALGEBRA_CLASS,
  AT,
  CALENDAR,
  CALENDARS,
  CLASS_ID,
  CLASS_TASK,
  classCopy,
  classMarkId,
  DENTIST,
  EPOCH,
  EVENT,
  EVENT_TASK,
  field,
  FORMER_EPOCH,
  id,
  INFO,
  INFO_AGAIN,
  INFO_OTHER_SCHOOL,
  INFO_OTHER_SETTINGS,
  LATER,
  LONG_TITLE,
  MEANWHILE,
  NEXT_EPOCH,
  NOW,
  OLD_MARK,
  OLDEST_EPOCH,
  OTHER_CALENDAR,
  page,
  REPORT,
  request,
  server,
  stored,
  storedCalendar,
  subjectId,
  SYNC,
  TIME,
  VITALE,
  writtenAt,
} from "./data"
import { SERIES } from "./series"
import type { AcceptedChange, Exchange } from "./types"

/** The event restored from EVENT, and two of its tasks. */
const RESTORED = id("e", 2)
const RESTORED_TASK = id("a", 11)
const OTHER_RESTORED_TASK = id("a", 12)
/** For a task that moves. */
const OTHER_TASK = id("a", 13)
const OTHER_EVENT = id("e", 3)
const UNKNOWN_EVENT = id("e", 4)
/** Its student deleted the event to which it had just gone. */
const goneWithEvent = (n: number, record: string, at: string | null) =>
  ({
    id: id("c", n),
    kind: "task",
    record,
    at,
    seen: 38,
    delete: true,
    withEvent: true,
  }) as const
const RESTORE_TIME = "1970-01-01T00:00:00Z"
const restoredTask = (text: string, position: string) => ({
  owner: { personalEvent: RESTORED },
  text,
  done: false,
  position,
})

const algebra = subjectId(ALGEBRA)
const ALGEBRA_MARK = classMarkId(ALGEBRA_CLASS)
const longClass = classCopy(LONG_TITLE)

/** A change that wrote the title of the event. */
const titleAccepted: AcceptedChange = {
  result: { id: id("c", 1), status: "ok", version: 41 },
  written: { kind: "personalEvent", record: EVENT, versions: { title: 41 } },
}
/** A change that wrote the text of its task. */
const taskAccepted: AcceptedChange = {
  result: { id: id("c", 1), status: "ok", version: 41 },
  written: { kind: "task", record: EVENT_TASK, versions: { text: 41 } },
}

/** The creation of a calendar the account had: only its colour was written. */
const mergeAccepted: AcceptedChange = {
  result: {
    id: id("c", 1),
    status: "merged",
    into: CALENDAR,
    older: ["name", "visible"],
  },
  written: { kind: "calendar", record: CALENDAR, versions: { color: 42 } },
}
const mergedMarker = {
  kind: "calendar",
  record: OTHER_CALENDAR,
  version: 43,
  deleted: true,
  mergedInto: CALENDAR,
} as const
const keptCalendar = {
  kind: "calendar",
  record: CALENDAR,
  version: 42,
  fields: { name: "Mon L3", visible: true, color: "#0F766E" },
  calendar: INFO,
} as const
const storedKeptCalendar = {
  ...stored(
    "calendar",
    CALENDAR,
    30,
    { name: "Mon L3", visible: true },
    { color: field("#0F766E", 42, AT) },
  ),
  calendar: INFO.id,
}

/** The server no longer has its calendar, and the student had hidden it. */
const missingCalendar = {
  kind: "calendar",
  record: CALENDAR,
  version: 30,
  fields: {
    name: field("Mon L3", 30),
    visible: field(false, 30),
    color: field("#0F766E", 30),
  },
  calendar: null,
}
/** The student imports its link again: the app also shows the calendar. */
const addedAgain = {
  id: id("c", 1),
  kind: "calendar",
  record: CALENDAR,
  at: AT,
  seen: 41,
  link: INFO.token,
  set: { visible: true },
} as const
const removedCalendar = {
  kind: "calendar",
  record: CALENDAR,
  version: 41,
  deleted: true,
} as const

/** The messages shown in design.md, "One sync". */
const design: Exchange = {
  ...SYNC,
  name: "two edits and a deletion",
  about:
    "The student changed the title and the place of an event, and deleted a task whose text another device had changed. A colour chosen elsewhere comes back.",
  before: server(4211, [
    stored("personalEvent", EVENT, 4102, DENTIST),
    stored("task", EVENT_TASK, 4100, VITALE, {
      text: field(VITALE.text, 4207, AT),
    }),
    stored(
      "subject",
      algebra,
      4090,
      { rawTitle: ALGEBRA },
      {
        color: field("#2F6FED", 4211, AT),
      },
    ),
  ]),
  request: request(4210, [
    {
      id: id("c", 2),
      kind: "personalEvent",
      record: EVENT,
      at: "2026-10-04T08:55:02Z",
      seen: 4198,
      replaces: [id("c", 1)],
      set: { title: "Dentiste, contrôle" },
    },
    {
      id: id("c", 3),
      kind: "personalEvent",
      record: EVENT,
      at: "2026-10-04T08:55:02Z",
      seen: 4198,
      set: { location: null },
    },
    {
      id: id("c", 4),
      kind: "task",
      record: EVENT_TASK,
      at: "2026-10-04T08:56:40Z",
      seen: 4205,
      delete: true,
    },
  ]),
  answer: {
    ...page,
    results: [
      { id: id("c", 2), status: "ok", version: 4212 },
      { id: id("c", 3), status: "ok", version: 4213 },
      { id: id("c", 4), status: "ok", version: 4214 },
    ],
    records: [
      {
        kind: "subject",
        record: algebra,
        version: 4211,
        fields: { rawTitle: ALGEBRA, color: "#2F6FED" },
      },
      {
        kind: "personalEvent",
        record: EVENT,
        version: 4213,
        fields: { ...DENTIST, title: "Dentiste, contrôle", location: null },
      },
      {
        kind: "task",
        record: EVENT_TASK,
        version: 4214,
        deleted: true,
        discarded: VITALE,
        discardedVersions: writtenAt(4100, VITALE, { text: 4207 }),
      },
    ],
    position: 4214,
    count: 2,
  },
}

const reading: Exchange[] = [
  {
    ...SYNC,
    name: "first download",
    about:
      "A device that never synced asks for everything. One record of each kind, a calendar the server no longer has, and a deletion.",
    before: server(
      9,
      [
        storedCalendar(
          CALENDAR,
          1,
          { name: "Mon L3", visible: true, color: "#0F766E" },
          INFO.id,
        ),
        storedCalendar(
          OTHER_CALENDAR,
          2,
          { name: "Ancien semestre", visible: false },
          null,
        ),
        stored("subject", algebra, 3, {
          rawTitle: ALGEBRA,
          title: "Algèbre",
          color: "#2F6FED",
          emoji: "📐",
          note: "Prendre la calculatrice",
          exam: "yes",
          hidden: false,
        }),
        stored("classMark", ALGEBRA_MARK, 4, {
          class: ALGEBRA_CLASS,
          hidden: true,
          exam: "no",
        }),
        stored("classMark", OLD_MARK, 5, { hidden: true }),
        stored("personalEvent", EVENT, 6, {
          ...DENTIST,
          description: "Deuxième étage",
          exam: "yes",
        }),
        stored("task", EVENT_TASK, 7, VITALE),
        stored("task", CLASS_TASK, 8, REPORT),
        { kind: "task", record: id("a", 9), version: 9, deleted: true },
      ],
      { calendars: CALENDARS },
    ),
    request: request(0, [], { epoch: null }),
    answer: {
      ...page,
      restores: [],
      results: [],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 1,
          fields: { name: "Mon L3", visible: true, color: "#0F766E" },
          calendar: INFO,
        },
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 2,
          fields: { name: "Ancien semestre", visible: false },
          calendar: null,
        },
        {
          kind: "subject",
          record: algebra,
          version: 3,
          fields: {
            rawTitle: ALGEBRA,
            title: "Algèbre",
            color: "#2F6FED",
            emoji: "📐",
            note: "Prendre la calculatrice",
            exam: "yes",
            hidden: false,
          },
        },
        {
          kind: "classMark",
          record: ALGEBRA_MARK,
          version: 4,
          fields: { class: ALGEBRA_CLASS, hidden: true, exam: "no" },
        },
        {
          kind: "classMark",
          record: OLD_MARK,
          version: 5,
          fields: { hidden: true },
        },
        {
          kind: "personalEvent",
          record: EVENT,
          version: 6,
          fields: { ...DENTIST, description: "Deuxième étage", exam: "yes" },
        },
        { kind: "task", record: EVENT_TASK, version: 7, fields: VITALE },
        { kind: "task", record: CLASS_TASK, version: 8, fields: REPORT },
        { kind: "task", record: id("a", 9), version: 9, deleted: true },
      ],
      position: 9,
      count: 8,
    },
  },
  {
    ...SYNC,
    name: "nothing to send and nothing new",
    about: "The most frequent answer.",
    before: server(12, [stored("personalEvent", EVENT, 12, DENTIST)]),
    request: request(12),
    answer: { ...page, results: [], records: [], position: 12, count: 1 },
  },
  {
    ...SYNC,
    name: "first page with the list of restores",
    about:
      "The server was restored twice. A download from position 0 says so, and the device keeps the list.",
    before: server(8, [stored("personalEvent", EVENT, 6, DENTIST)], {
      account: {
        id: ACCOUNT,
        epoch: EPOCH,
        version: 8,
        restores: [
          { epoch: OLDEST_EPOCH, position: 5 },
          { epoch: FORMER_EPOCH, position: 7 },
        ],
      },
    }),
    request: request(0),
    answer: {
      ...page,
      restores: [
        { epoch: OLDEST_EPOCH, position: 5 },
        { epoch: FORMER_EPOCH, position: 7 },
      ],
      results: [],
      records: [
        { kind: "personalEvent", record: EVENT, version: 6, fields: DENTIST },
      ],
      position: 8,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "restart after a restore",
    about:
      "The device still has the former epoch. Its edit is not applied: it keeps it, downloads everything and compares.",
    before: server(40, [stored("personalEvent", EVENT, 6, DENTIST)], {
      account: {
        id: ACCOUNT,
        epoch: EPOCH,
        version: 40,
        restores: [{ epoch: FORMER_EPOCH, position: 40 }],
      },
    }),
    request: request(
      52,
      [
        {
          id: id("c", 1),
          kind: "personalEvent",
          record: EVENT,
          at: AT,
          seen: 52,
          set: { title: "Dentiste, contrôle" },
        },
      ],
      { epoch: FORMER_EPOCH },
    ),
    answer: {
      epoch: EPOCH,
      restart: true,
      restores: [{ epoch: FORMER_EPOCH, position: 40 }],
      results: [],
      records: [],
      position: 0,
      more: false,
      count: null,
    },
  },
  {
    ...SYNC,
    name: "restart with a position ahead of the counter",
    about:
      "The epoch is right but the device knows more than the server: a restore nobody declared. The server starts a new epoch.",
    before: server(40, [stored("personalEvent", EVENT, 6, DENTIST)], {
      nextEpoch: NEXT_EPOCH,
    }),
    request: request(52),
    answer: {
      epoch: NEXT_EPOCH,
      restart: true,
      restores: [{ epoch: EPOCH, position: 40 }],
      results: [],
      records: [],
      position: 0,
      more: false,
      count: null,
    },
  },
]

const creations: Exchange[] = [
  {
    ...SYNC,
    name: "creation of each kind",
    about:
      "One change carries the whole item. A calendar brings its token, and a mark from before is known by its id only.",
    before: server(20, [], { calendars: CALENDARS }),
    request: request(20, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: CALENDAR,
        at: AT,
        seen: 20,
        link: INFO.token,
        set: { name: "Mon L3", visible: true },
      },
      {
        id: id("c", 2),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 20,
        set: { rawTitle: ALGEBRA, color: "#2F6FED" },
      },
      {
        id: id("c", 3),
        kind: "classMark",
        record: ALGEBRA_MARK,
        at: AT,
        seen: 20,
        set: { class: ALGEBRA_CLASS, exam: "yes" },
      },
      {
        id: id("c", 4),
        kind: "classMark",
        record: OLD_MARK,
        at: null,
        seen: 0,
        set: { hidden: true },
      },
      {
        id: id("c", 5),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 20,
        set: DENTIST,
      },
      {
        id: id("c", 6),
        kind: "task",
        record: EVENT_TASK,
        at: AT,
        seen: 20,
        set: VITALE,
      },
      {
        id: id("c", 7),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 20,
        set: REPORT,
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 21 },
        { id: id("c", 2), status: "ok", version: 22 },
        { id: id("c", 3), status: "ok", version: 23 },
        { id: id("c", 4), status: "ok", version: 24 },
        { id: id("c", 5), status: "ok", version: 25 },
        { id: id("c", 6), status: "ok", version: 26 },
        { id: id("c", 7), status: "ok", version: 27 },
      ],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 21,
          fields: { name: "Mon L3", visible: true },
          calendar: INFO,
        },
        {
          kind: "subject",
          record: algebra,
          version: 22,
          fields: { rawTitle: ALGEBRA, color: "#2F6FED" },
        },
        {
          kind: "classMark",
          record: ALGEBRA_MARK,
          version: 23,
          fields: { class: ALGEBRA_CLASS, exam: "yes" },
        },
        {
          kind: "classMark",
          record: OLD_MARK,
          version: 24,
          fields: { hidden: true },
        },
        { kind: "personalEvent", record: EVENT, version: 25, fields: DENTIST },
        { kind: "task", record: EVENT_TASK, version: 26, fields: VITALE },
        { kind: "task", record: CLASS_TASK, version: 27, fields: REPORT },
      ],
      position: 27,
      count: 7,
    },
  },
  {
    ...SYNC,
    name: "a long school title",
    about:
      "A title of 1,258 characters. The key of the subject is longer than 512 bytes, so its record id is a fingerprint. The mark of a class with this title keeps its usual id. Both keep the title whole.",
    before: server(30, []),
    request: request(30, [
      {
        id: id("c", 1),
        kind: "subject",
        record: subjectId(LONG_TITLE),
        at: AT,
        seen: 30,
        set: { rawTitle: LONG_TITLE, title: "Séminaire" },
      },
      {
        id: id("c", 2),
        kind: "classMark",
        record: classMarkId(longClass),
        at: AT,
        seen: 30,
        set: { class: longClass, hidden: true },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 31 },
        { id: id("c", 2), status: "ok", version: 32 },
      ],
      records: [
        {
          kind: "subject",
          record: subjectId(LONG_TITLE),
          version: 31,
          fields: { rawTitle: LONG_TITLE, title: "Séminaire" },
        },
        {
          kind: "classMark",
          record: classMarkId(longClass),
          version: 32,
          fields: { class: longClass, hidden: true },
        },
      ],
      position: 32,
      count: 2,
    },
  },
  {
    ...SYNC,
    name: "creation accepted without two optional fields",
    about:
      "The emoji is too long and the colour is not one. The subject is created with the rest, and the device keeps both fields with their reason.",
    before: server(30, []),
    request: request(30, [
      {
        id: id("c", 1),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 30,
        set: {
          rawTitle: ALGEBRA,
          color: "bleu",
          emoji: "📐".repeat(33),
          note: "Prendre la calculatrice",
        },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "ok",
          version: 31,
          refused: [
            { field: "color", reason: "invalid" },
            { field: "emoji", reason: "too_long" },
          ],
        },
      ],
      records: [
        {
          kind: "subject",
          record: algebra,
          version: 31,
          fields: { rawTitle: ALGEBRA, note: "Prendre la calculatrice" },
        },
      ],
      position: 31,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a creation that writes nothing",
    about:
      "Another device wrote every good field later, and the emoji is too long. The answer is `older`, and it still names the refused field.",
    before: server(33, [
      stored(
        "subject",
        algebra,
        33,
        { rawTitle: ALGEBRA, color: "#C2410C" },
        {},
        LATER,
      ),
    ]),
    request: request(30, [
      {
        id: id("c", 1),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 30,
        set: { rawTitle: ALGEBRA, color: "#2F6FED", emoji: "📐".repeat(33) },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "older",
          version: 33,
          refused: [{ field: "emoji", reason: "too_long" }],
        },
      ],
      records: [
        {
          kind: "subject",
          record: algebra,
          version: 33,
          fields: { rawTitle: ALGEBRA, color: "#C2410C" },
        },
      ],
      position: 33,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "creation of an item the account already has",
    about:
      "Two devices wrote on the same subject. Each field is decided alone: the colour typed later elsewhere stays and is named in the result, the note is added.",
    before: server(33, [
      stored(
        "subject",
        algebra,
        32,
        { rawTitle: ALGEBRA },
        {
          color: field("#C2410C", 33, LATER),
        },
      ),
    ]),
    request: request(30, [
      {
        id: id("c", 1),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 30,
        set: {
          rawTitle: ALGEBRA,
          color: "#2F6FED",
          note: "Prendre la calculatrice",
        },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 34, older: ["color"] },
      ],
      records: [
        {
          kind: "subject",
          record: algebra,
          version: 34,
          fields: {
            rawTitle: ALGEBRA,
            color: "#C2410C",
            note: "Prendre la calculatrice",
          },
        },
      ],
      position: 34,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "an edit after a creation whose field lost",
    about:
      "The creation wrote the note but not the colour. It does not count as seen for the colour, so the edit that follows loses to the colour typed later elsewhere.",
    before: server(33, [
      stored(
        "subject",
        algebra,
        32,
        { rawTitle: ALGEBRA },
        { color: field("#C2410C", 33, LATER) },
      ),
    ]),
    request: request(30, [
      {
        id: id("c", 1),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 30,
        set: {
          rawTitle: ALGEBRA,
          color: "#0F766E",
          note: "Prendre la calculatrice",
        },
      },
      {
        id: id("c", 2),
        kind: "subject",
        record: algebra,
        at: MEANWHILE,
        seen: 30,
        set: { color: "#0F766E" },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 34, older: ["color"] },
        { id: id("c", 2), status: "older", version: 33 },
      ],
      records: [
        {
          kind: "subject",
          record: algebra,
          version: 34,
          fields: {
            rawTitle: ALGEBRA,
            color: "#C2410C",
            note: "Prendre la calculatrice",
          },
        },
      ],
      position: 34,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a task whose class is gone and has no copy",
    about:
      "It was written before copies existed: only the id of its class is known. A second one is attached to a class, and its whole owner is replaced. An id is trimmed before it is stored, and an empty one is refused.",
    before: server(41, [
      stored("task", CLASS_TASK, 41, {
        ...REPORT,
        owner: { classId: CLASS_ID },
      }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "task",
        record: id("a", 3),
        at: null,
        seen: 0,
        set: {
          owner: { classId: ` ${CLASS_ID} ` },
          text: "Lire le chapitre 2",
          done: false,
          position: "k",
        },
      },
      {
        id: id("c", 2),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 41,
        set: { owner: { class: ALGEBRA_CLASS } },
      },
      {
        id: id("c", 3),
        kind: "task",
        record: id("a", 3),
        at: AT,
        seen: 41,
        set: { owner: { classId: "" } },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42 },
        { id: id("c", 2), status: "ok", version: 43 },
        {
          id: id("c", 3),
          status: "refused",
          refused: [{ field: "owner", reason: "invalid" }],
        },
      ],
      records: [
        {
          kind: "task",
          record: id("a", 3),
          version: 42,
          fields: {
            owner: { classId: CLASS_ID },
            text: "Lire le chapitre 2",
            done: false,
            position: "k",
          },
        },
        { kind: "task", record: CLASS_TASK, version: 43, fields: REPORT },
      ],
      position: 43,
      count: 2,
    },
  },
]

const conflicts: Exchange[] = [
  {
    ...SYNC,
    name: "repeated change",
    about:
      "The answer was lost, so the device sends the change again. It receives the first result, and the item as it is now.",
    before: server(
      42,
      [
        stored("personalEvent", EVENT, 30, DENTIST, {
          title: field("Dentiste, contrôle", 41, AT),
        }),
      ],
      { accepted: [titleAccepted] },
    ),
    request: request(42, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 41 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 41,
          fields: { ...DENTIST, title: "Dentiste, contrôle" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "an edit that replaces one whose answer was lost",
    about:
      "The first edit was accepted but the device does not know it, and its clock went back meanwhile. The replaced edit counts as seen, so the new text wins.",
    before: server(
      41,
      [
        stored("personalEvent", EVENT, 30, DENTIST, {
          title: field("Dentiste, contrôle", 41, LATER),
        }),
      ],
      { accepted: [titleAccepted] },
    ),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        replaces: [id("c", 1)],
        set: { title: "Dentiste à 15 h" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "ok", version: 42 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, title: "Dentiste à 15 h" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "an edit that replaces one that wrote nothing",
    about:
      "The first edit was answered `older`: the title typed later elsewhere stayed. It wrote nothing, so replacing it does not mean that this title was seen.",
    before: server(
      41,
      [
        stored("personalEvent", EVENT, 30, DENTIST, {
          title: field("Orthodontiste", 41, LATER),
        }),
      ],
      {
        accepted: [
          {
            result: { id: id("c", 1), status: "older", version: 41 },
            written: null,
          },
        ],
      },
    ),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: MEANWHILE,
        seen: 40,
        replaces: [id("c", 1)],
        set: { title: "Dentiste à 15 h" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "older", version: 41 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 41,
          fields: { ...DENTIST, title: "Orthodontiste" },
        },
      ],
      position: 41,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a copied phone sends an edit already replaced",
    about:
      "The first phone replaced this edit before sending it, and another device typed the title since. The id is known only because it was replaced: the answer is never `ok`.",
    before: server(
      42,
      [
        stored("personalEvent", EVENT, 30, DENTIST, {
          title: field("Orthodontiste", 42, LATER),
        }),
      ],
      {
        accepted: [
          {
            ...titleAccepted,
            result: { id: id("c", 2), status: "ok", version: 41 },
          },
          {
            result: { id: id("c", 1), status: "older", version: 41 },
            written: null,
          },
        ],
      },
    ),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "older", version: 41 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, title: "Orthodontiste" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "an edit after a creation whose answer was lost",
    about:
      "The clock went back between the two, and an edit never names a waiting creation. But the creation comes first in the same request: what it wrote counts as seen even when it is repeated, so the new title wins.",
    before: server(
      41,
      [stored("personalEvent", EVENT, 41, DENTIST, {}, LATER)],
      {
        accepted: [
          {
            result: { id: id("c", 1), status: "ok", version: 41 },
            written: {
              kind: "personalEvent",
              record: EVENT,
              versions: { title: 41, color: 41, time: 41, location: 41 },
            },
          },
        ],
      },
    ),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        set: { ...DENTIST, title: "Dentiste à 15 h" },
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        set: { title: "Dentiste à 15 h" },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 41 },
        { id: id("c", 2), status: "ok", version: 42 },
      ],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, title: "Dentiste à 15 h" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "older",
    about:
      "Another device typed this title later, and this device had not seen it. The title of the account stays and is shown at once.",
    before: server(41, [
      stored("personalEvent", EVENT, 30, DENTIST, {
        title: field("Orthodontiste", 41, LATER),
      }),
    ]),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "older", version: 41 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 41,
          fields: { ...DENTIST, title: "Orthodontiste" },
        },
      ],
      position: 41,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a clock that is wrong but steady",
    about:
      "The clock of the device is a year late. Only the age of the edit counts, one minute, so it wins over the title typed seven minutes ago.",
    before: server(41, [
      stored("personalEvent", EVENT, 30, DENTIST, {
        title: field("Orthodontiste", 41, LATER),
      }),
    ]),
    request: request(
      40,
      [
        {
          id: id("c", 1),
          kind: "personalEvent",
          record: EVENT,
          at: "2025-10-04T09:11:31Z",
          seen: 40,
          set: { title: "Dentiste, contrôle" },
        },
      ],
      { sentAt: "2025-10-04T09:12:31Z" },
    ),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, title: "Dentiste, contrôle" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "repairs only fill",
    about:
      "Nobody typed these changes, so they have no time. A field that is missing, or that this device had seen, is written. A field written since stays.",
    before: server(41, [
      stored("personalEvent", EVENT, 30, DENTIST, {
        title: field("Orthodontiste", 41, LATER),
      }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: null,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: null,
        seen: 40,
        set: { color: "#C2410C" },
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: EVENT,
        at: null,
        seen: 0,
        set: { description: "Deuxième étage" },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "older", version: 41 },
        { id: id("c", 2), status: "ok", version: 42 },
        { id: id("c", 3), status: "ok", version: 43 },
      ],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          fields: {
            ...DENTIST,
            title: "Orthodontiste",
            color: "#C2410C",
            description: "Deuxième étage",
          },
        },
      ],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a cleared field and a field never set",
    about:
      "The note was emptied: null is a value and is sent to every device. The emoji was never set: it is absent.",
    before: server(41, [
      stored("subject", algebra, 41, {
        rawTitle: ALGEBRA,
        note: "Prendre la calculatrice",
      }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "subject",
        record: algebra,
        at: AT,
        seen: 41,
        set: { note: null },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "subject",
          record: algebra,
          version: 42,
          fields: { rawTitle: ALGEBRA, note: null },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a text cleaned by the server",
    about:
      "The accent was in two characters. It takes its usual form before it is stored, and the device receives that form.",
    before: server(41, [stored("personalEvent", EVENT, 41, DENTIST)]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { title: "De\u0301tartrage" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, title: "D\u00e9tartrage" },
        },
      ],
      position: 42,
      count: 1,
    },
  },
]

const deletions: Exchange[] = [
  {
    ...SYNC,
    name: "gone",
    about:
      "The event was deleted on another device. The text typed here is offered back by this device, which still holds it.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
    ]),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "gone", version: 41 }],
      records: [
        { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
      ],
      position: 41,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "gone, for an edit already replaced too",
    about:
      "A phone was copied with an edit that waits. The copy typed another title and named that edit, and the event was deleted on another device. Both edits are `gone`, so each phone offers its own text back.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
    ]),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        replaces: [id("c", 1)],
        set: { title: "Dentiste à 15 h" },
      },
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 2), status: "gone", version: 41 },
        { id: id("c", 1), status: "gone", version: 41 },
      ],
      records: [
        { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
      ],
      position: 41,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "a deletion that throws no text away",
    about:
      "This device had seen the last text of the task. It also deletes an item that the server never knew, and one that is already deleted.",
    before: server(41, [
      stored("task", CLASS_TASK, 30, REPORT),
      { kind: "task", record: id("a", 8), version: 35, deleted: true },
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 30,
        delete: true,
      },
      {
        id: id("c", 2),
        kind: "task",
        record: id("a", 7),
        at: AT,
        seen: 41,
        delete: true,
      },
      {
        id: id("c", 3),
        kind: "task",
        record: id("a", 8),
        at: AT,
        seen: 30,
        delete: true,
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42 },
        { id: id("c", 2), status: "ok", version: 43 },
        { id: id("c", 3), status: "ok", version: 35 },
      ],
      records: [
        { kind: "task", record: CLASS_TASK, version: 42, deleted: true },
        { kind: "task", record: id("a", 7), version: 43, deleted: true },
      ],
      position: 43,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event deleted with a task it did not know",
    about:
      "Another device had added a task to the event. The server deletes it with the event. Both come back whole to every device, so that the event can be restored with its task.",
    before: server(41, [
      stored("personalEvent", EVENT, 30, DENTIST),
      stored("task", EVENT_TASK, 41, VITALE),
    ]),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 40,
        delete: true,
        tasks: [],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          deleted: true,
          discarded: DENTIST,
          discardedVersions: writtenAt(30, DENTIST),
        },
        {
          kind: "task",
          record: EVENT_TASK,
          version: 43,
          deleted: true,
          discarded: VITALE,
          discardedVersions: writtenAt(41, VITALE),
        },
      ],
      position: 43,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event deleted with a text typed here",
    about:
      "The answer to the edit of the task was lost. The deletion replaces that edit, so its text counts as seen: nothing is offered back.",
    before: server(
      41,
      [
        stored("personalEvent", EVENT, 30, DENTIST),
        stored("task", EVENT_TASK, 30, VITALE, {
          text: field("Apporter la carte et l'ordonnance", 41, AT),
        }),
      ],
      { accepted: [taskAccepted] },
    ),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        replaces: [id("c", 1)],
        delete: true,
        tasks: [EVENT_TASK],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "ok", version: 42 }],
      records: [
        { kind: "personalEvent", record: EVENT, version: 42, deleted: true },
        { kind: "task", record: EVENT_TASK, version: 43, deleted: true },
      ],
      position: 43,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event deleted while its title changed elsewhere",
    about:
      "The same lost answer, but the title of the event was changed elsewhere just before. The edit of the task has a higher version, and here both items have the same id: it still says nothing about the title. One unseen text is enough, and both carry their content.",
    before: server(
      42,
      [
        stored("personalEvent", EVENT, 30, DENTIST, {
          title: field("Orthodontiste", 41, MEANWHILE),
        }),
        stored("task", EVENT, 30, VITALE, {
          text: field("Apporter la carte et l'ordonnance", 42, AT),
        }),
      ],
      {
        accepted: [
          {
            result: { id: id("c", 1), status: "ok", version: 42 },
            written: { kind: "task", record: EVENT, versions: { text: 42 } },
          },
        ],
      },
    ),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        replaces: [id("c", 1)],
        delete: true,
        tasks: [EVENT],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "ok", version: 43 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          deleted: true,
          discarded: { ...DENTIST, title: "Orthodontiste" },
          discardedVersions: writtenAt(30, DENTIST, { title: 41 }),
        },
        {
          kind: "task",
          record: EVENT,
          version: 44,
          deleted: true,
          discarded: { ...VITALE, text: "Apporter la carte et l'ordonnance" },
          discardedVersions: writtenAt(30, VITALE, { text: 42 }),
        },
      ],
      position: 44,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event deleted while one of its two tasks changed elsewhere",
    about:
      "The edit of the first task has a higher version than the text of the second, which this device had not seen. Seeing one text says nothing about the other: the event and both tasks carry their content.",
    before: server(
      42,
      [
        stored("personalEvent", EVENT, 30, DENTIST),
        stored("task", EVENT_TASK, 30, VITALE, {
          text: field("Apporter la carte et l'ordonnance", 42, AT),
        }),
        stored(
          "task",
          id("a", 3),
          30,
          { ...VITALE, position: "k" },
          { text: field("Prendre rendez-vous", 41, MEANWHILE) },
        ),
      ],
      {
        accepted: [
          {
            result: { id: id("c", 1), status: "ok", version: 42 },
            written: {
              kind: "task",
              record: EVENT_TASK,
              versions: { text: 42 },
            },
          },
        ],
      },
    ),
    request: request(40, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 40,
        replaces: [id("c", 1)],
        delete: true,
        tasks: [EVENT_TASK, id("a", 3)],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "ok", version: 43 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          deleted: true,
          discarded: DENTIST,
          discardedVersions: writtenAt(30, DENTIST),
        },
        {
          kind: "task",
          record: EVENT_TASK,
          version: 44,
          deleted: true,
          discarded: { ...VITALE, text: "Apporter la carte et l'ordonnance" },
          discardedVersions: writtenAt(30, VITALE, { text: 42 }),
        },
        {
          kind: "task",
          record: id("a", 3),
          version: 45,
          deleted: true,
          discarded: { ...VITALE, text: "Prendre rendez-vous", position: "k" },
          discardedVersions: writtenAt(30, VITALE, { text: 41 }),
        },
      ],
      position: 45,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event deleted while one of its tasks was not on the screen",
    about:
      "This device had read everything, but it did not show the second task on the event: it had moved it elsewhere, and that move was lost. The deletion names the first task only, so the second one counts as not seen, whatever `seen` says. The event and both tasks carry their content.",
    before: server(41, [
      stored("personalEvent", EVENT, 30, DENTIST),
      stored("task", EVENT_TASK, 31, VITALE),
      stored("task", id("a", 3), 41, { ...VITALE, position: "k" }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 41,
        delete: true,
        tasks: [EVENT_TASK],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          deleted: true,
          discarded: DENTIST,
          discardedVersions: writtenAt(30, DENTIST),
        },
        {
          kind: "task",
          record: EVENT_TASK,
          version: 43,
          deleted: true,
          discarded: VITALE,
          discardedVersions: writtenAt(31, VITALE),
        },
        {
          kind: "task",
          record: id("a", 3),
          version: 44,
          deleted: true,
          discarded: { ...VITALE, position: "k" },
          discardedVersions: writtenAt(41, VITALE),
        },
      ],
      position: 44,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "an event restored on a second device",
    about:
      "Another device restored it first with the task it knew, then changed the title. Both compute the same ids. This restore only fills: the new title stays, and the second task joins the event.",
    before: server(44, [
      stored(
        "personalEvent",
        RESTORED,
        42,
        DENTIST,
        { title: field("Orthodontiste", 44, AT) },
        RESTORE_TIME,
      ),
      stored(
        "task",
        RESTORED_TASK,
        43,
        restoredTask(VITALE.text, "V"),
        {},
        RESTORE_TIME,
      ),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: RESTORED,
        at: null,
        seen: 0,
        set: DENTIST,
      },
      {
        id: id("c", 2),
        kind: "task",
        record: RESTORED_TASK,
        at: null,
        seen: 0,
        set: restoredTask(VITALE.text, "V"),
      },
      {
        id: id("c", 3),
        kind: "task",
        record: OTHER_RESTORED_TASK,
        at: null,
        seen: 0,
        set: restoredTask("Prendre rendez-vous", "k"),
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "older", version: 44 },
        { id: id("c", 2), status: "older", version: 43 },
        { id: id("c", 3), status: "ok", version: 45 },
      ],
      records: [
        {
          kind: "task",
          record: RESTORED_TASK,
          version: 43,
          fields: restoredTask(VITALE.text, "V"),
        },
        {
          kind: "personalEvent",
          record: RESTORED,
          version: 44,
          fields: { ...DENTIST, title: "Orthodontiste" },
        },
        {
          kind: "task",
          record: OTHER_RESTORED_TASK,
          version: 45,
          fields: restoredTask("Prendre rendez-vous", "k"),
        },
      ],
      position: 45,
      count: 3,
    },
  },
  {
    ...SYNC,
    name: "a task added to a deleted event",
    about:
      "The task never entered the account. It receives a deletion marker, and this device offers its text back.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "task",
        record: EVENT_TASK,
        at: AT,
        seen: 40,
        set: VITALE,
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "gone", version: 42 }],
      records: [
        { kind: "task", record: EVENT_TASK, version: 42, deleted: true },
      ],
      position: 42,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "a task moved to a deleted event",
    about:
      "The deletion had not seen the task, so the task is deleted too. Its marker carries all of it, with this move, and every device that held it offers it back.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
      stored("task", CLASS_TASK, 30, REPORT),
    ]),
    request: request(40, [
      {
        id: id("c", 1),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 40,
        set: { owner: VITALE.owner },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "gone", version: 42 }],
      records: [
        { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
        {
          kind: "task",
          record: CLASS_TASK,
          version: 42,
          deleted: true,
          discarded: { ...REPORT, owner: VITALE.owner },
          discardedVersions: writtenAt(30, REPORT, { owner: 42 }),
        },
      ],
      position: 42,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "a move to a deleted event that says more",
    about:
      "The marker carries what wins and nothing else: neither a text that another device typed later, nor one that is too long. That one is not in the answer: the device still holds it.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
      stored("task", CLASS_TASK, 30, REPORT, {
        text: field("Rendre le TP avant 11 h", 40, LATER),
      }),
      stored("task", OTHER_TASK, 31, REPORT),
    ]),
    request: request(39, [
      {
        id: id("c", 1),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 39,
        set: { owner: VITALE.owner, text: "Rendre le TP", done: true },
      },
      {
        id: id("c", 2),
        kind: "task",
        record: OTHER_TASK,
        at: AT,
        seen: 39,
        set: { owner: VITALE.owner, text: "a".repeat(2001) },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "gone", version: 42 },
        { id: id("c", 2), status: "gone", version: 43 },
      ],
      records: [
        { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
        {
          kind: "task",
          record: CLASS_TASK,
          version: 42,
          deleted: true,
          discarded: {
            ...REPORT,
            owner: VITALE.owner,
            text: "Rendre le TP avant 11 h",
            done: true,
          },
          discardedVersions: writtenAt(30, REPORT, {
            text: 40,
            owner: 42,
            done: 42,
          }),
        },
        {
          kind: "task",
          record: OTHER_TASK,
          version: 43,
          deleted: true,
          discarded: { ...REPORT, owner: VITALE.owner },
          discardedVersions: writtenAt(31, REPORT, { owner: 43 }),
        },
      ],
      position: 43,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "tasks deleted with the event that they had just gone to",
    about:
      "This device moved four tasks to an event and deleted it, before the account heard of the moves. Another device moved the first one to a class later, and the second one at the same time. The account has the third one where it was before. The move of the last one was given back, without a time. The first and the last one stay.",
    before: server(41, [
      stored("personalEvent", EVENT, 29, DENTIST),
      stored("task", CLASS_TASK, 30, REPORT, {
        owner: field(REPORT.owner, 40, LATER),
      }),
      stored("task", OTHER_TASK, 31, REPORT, {
        owner: field({ personalEvent: OTHER_EVENT }, 41, AT),
      }),
      stored("task", id("a", 14), 32, REPORT),
      stored("task", id("a", 15), 33, REPORT, {
        owner: field({ personalEvent: OTHER_EVENT }, 39),
      }),
    ]),
    request: request(38, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 38,
        delete: true,
        tasks: [CLASS_TASK, OTHER_TASK, id("a", 14), id("a", 15)],
      },
      goneWithEvent(2, CLASS_TASK, AT),
      goneWithEvent(3, OTHER_TASK, AT),
      goneWithEvent(4, id("a", 14), AT),
      goneWithEvent(5, id("a", 15), null),
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42 },
        { id: id("c", 2), status: "older", version: 40 },
        { id: id("c", 3), status: "ok", version: 43 },
        { id: id("c", 4), status: "ok", version: 44 },
        { id: id("c", 5), status: "older", version: 39 },
      ],
      records: [
        {
          kind: "task",
          record: id("a", 15),
          version: 39,
          fields: { ...REPORT, owner: { personalEvent: OTHER_EVENT } },
        },
        { kind: "task", record: CLASS_TASK, version: 40, fields: REPORT },
        { kind: "personalEvent", record: EVENT, version: 42, deleted: true },
        { kind: "task", record: OTHER_TASK, version: 43, deleted: true },
        { kind: "task", record: id("a", 14), version: 44, deleted: true },
      ],
      position: 44,
      count: 2,
    },
  },
  {
    ...SYNC,
    name: "moves that delete no task",
    about:
      "Another device moved the task later, to an event that is there: the older move and a repair both lose, and the task stays. Only a marker says that an event is deleted, so a move to an event that the account never had is an edit like any other.",
    before: server(41, [
      { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
      stored("personalEvent", OTHER_EVENT, 29, DENTIST),
      stored("task", CLASS_TASK, 30, REPORT, {
        owner: field({ personalEvent: OTHER_EVENT }, 40, LATER),
      }),
      stored("task", OTHER_TASK, 31, REPORT),
    ]),
    request: request(39, [
      {
        id: id("c", 1),
        kind: "task",
        record: CLASS_TASK,
        at: AT,
        seen: 39,
        set: { owner: VITALE.owner, done: true },
      },
      {
        id: id("c", 2),
        kind: "task",
        record: CLASS_TASK,
        at: null,
        seen: 39,
        set: { owner: VITALE.owner },
      },
      {
        id: id("c", 3),
        kind: "task",
        record: OTHER_TASK,
        at: AT,
        seen: 39,
        set: { owner: { personalEvent: UNKNOWN_EVENT } },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42, older: ["owner"] },
        { id: id("c", 2), status: "older", version: 40 },
        { id: id("c", 3), status: "ok", version: 43 },
      ],
      records: [
        { kind: "personalEvent", record: EVENT, version: 41, deleted: true },
        {
          kind: "task",
          record: CLASS_TASK,
          version: 42,
          fields: {
            ...REPORT,
            owner: { personalEvent: OTHER_EVENT },
            done: true,
          },
        },
        {
          kind: "task",
          record: OTHER_TASK,
          version: 43,
          fields: { ...REPORT, owner: { personalEvent: UNKNOWN_EVENT } },
        },
      ],
      position: 43,
      count: 3,
    },
  },
  {
    ...SYNC,
    name: "merged",
    about:
      "The student added on this device a calendar that the account already had. The first one stays, takes the colour it never had, and the second id becomes a marker.",
    before: server(
      41,
      [
        storedCalendar(
          CALENDAR,
          30,
          { name: "Mon L3", visible: true },
          INFO.id,
        ),
      ],
      {
        calendars: CALENDARS,
      },
    ),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_AGAIN.token,
        set: { name: "L3 Info", visible: true, color: "#0F766E" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "merged",
          into: CALENDAR,
          older: ["name", "visible"],
        },
      ],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 42,
          fields: { name: "Mon L3", visible: true, color: "#0F766E" },
          calendar: INFO,
        },
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 43,
          deleted: true,
          mergedInto: CALENDAR,
        },
      ],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "merged with a refused field",
    about:
      "The colour is not one. The calendars merge all the same, and the refused field is named. The calendar that stays does not change.",
    before: server(
      41,
      [
        storedCalendar(
          CALENDAR,
          30,
          { name: "Mon L3", visible: true },
          INFO.id,
        ),
      ],
      {
        calendars: CALENDARS,
      },
    ),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_AGAIN.token,
        set: { name: "L3 Info", visible: true, color: "vert" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "merged",
          into: CALENDAR,
          older: ["name", "visible"],
          refused: [{ field: "color", reason: "invalid" }],
        },
      ],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 30,
          fields: { name: "Mon L3", visible: true },
          calendar: INFO,
        },
        { ...mergedMarker, version: 42 },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "not merged, another school",
    about:
      "The same address, read with the rules of another school. The account keeps both calendars.",
    before: server(
      41,
      [
        storedCalendar(
          CALENDAR,
          30,
          { name: "Mon L3", visible: true },
          INFO.id,
        ),
      ],
      {
        calendars: CALENDARS,
      },
    ),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_OTHER_SCHOOL.token,
        set: { name: "L3 Info", visible: true },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 42,
          fields: { name: "L3 Info", visible: true },
          calendar: INFO_OTHER_SCHOOL,
        },
      ],
      position: 42,
      count: 2,
    },
  },
  {
    ...SYNC,
    name: "not merged, other import settings",
    about:
      "The same address and the same school, imported with other settings. The account keeps both calendars.",
    before: server(
      41,
      [
        storedCalendar(
          CALENDAR,
          30,
          { name: "Mon L3", visible: true },
          INFO.id,
        ),
      ],
      {
        calendars: CALENDARS,
      },
    ),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_OTHER_SETTINGS.token,
        set: { name: "L3 Info", visible: true },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 42,
          fields: { name: "L3 Info", visible: true },
          calendar: INFO_OTHER_SETTINGS,
        },
      ],
      position: 42,
      count: 2,
    },
  },
  {
    ...SYNC,
    name: "a merged calendar renamed",
    about:
      "The answer to the merge was lost, then the student renamed the calendar. The creation gives its first result and is finished. The edit applies nothing: the device sends it again for the calendar that stays, with a new id.",
    before: server(43, [storedKeptCalendar, mergedMarker], {
      calendars: CALENDARS,
      accepted: [mergeAccepted],
    }),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_AGAIN.token,
        set: { name: "L3 groupe 2", visible: true, color: "#0F766E" },
      },
      {
        id: id("c", 2),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: LATER,
        seen: 41,
        set: { name: "L3 groupe 2" },
      },
    ]),
    answer: {
      ...page,
      results: [
        mergeAccepted.result,
        { id: id("c", 2), status: "merged", into: CALENDAR },
      ],
      records: [keptCalendar, mergedMarker],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "an edit sent again for the calendar that stays",
    about:
      "The creation had given its colour to the calendar that stays, its answer was lost, and the clock went back before the student chose another colour. The edit names the finished creation in `replaces`, so that colour counts as seen and the new one wins.",
    before: server(
      43,
      [
        {
          ...stored(
            "calendar",
            CALENDAR,
            30,
            { name: "Mon L3", visible: true },
            { color: field("#0F766E", 42, LATER) },
          ),
          calendar: INFO.id,
        },
        mergedMarker,
      ],
      {
        calendars: CALENDARS,
        accepted: [
          mergeAccepted,
          {
            result: { id: id("c", 2), status: "merged", into: CALENDAR },
            written: null,
          },
        ],
      },
    ),
    request: request(43, [
      {
        id: id("c", 3),
        kind: "calendar",
        record: CALENDAR,
        at: AT,
        seen: 41,
        replaces: [id("c", 1)],
        set: { color: "#C2410C" },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 3), status: "ok", version: 44 }],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 44,
          fields: { name: "Mon L3", visible: true, color: "#C2410C" },
          calendar: INFO,
        },
      ],
      position: 44,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a merged calendar deleted",
    about:
      "The student deletes the second calendar without knowing that it was merged. The deletion is not redirected: the first one lives on every device.",
    before: server(43, [storedKeptCalendar, mergedMarker], {
      calendars: CALENDARS,
      accepted: [mergeAccepted],
    }),
    request: request(43, [
      {
        id: id("c", 3),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: LATER,
        seen: 41,
        replaces: [id("c", 1), id("c", 2)],
        delete: true,
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 3), status: "ok", version: 43 }],
      records: [],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a copied phone repeats a merged calendar",
    about:
      "It sends the creation, and an edit that the deletion had replaced. The creation gives its first result, the edit is `gone`, and the first calendar does not change.",
    before: server(43, [storedKeptCalendar, mergedMarker], {
      calendars: CALENDARS,
      accepted: [
        mergeAccepted,
        {
          result: { id: id("c", 3), status: "ok", version: 43 },
          written: null,
        },
        {
          result: { id: id("c", 2), status: "gone", version: 43 },
          written: null,
        },
      ],
    }),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 41,
        link: INFO_AGAIN.token,
        set: { name: "L3 groupe 2", visible: true, color: "#0F766E" },
      },
      {
        id: id("c", 2),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: LATER,
        seen: 41,
        set: { name: "L3 groupe 2" },
      },
    ]),
    answer: {
      ...page,
      results: [
        mergeAccepted.result,
        { id: id("c", 2), status: "gone", version: 43 },
      ],
      records: [keptCalendar, mergedMarker],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a merged calendar sent again after its removal",
    about:
      "A year later, a phone creates the merged calendar again. The calendar that stayed was removed since, and does not come back.",
    before: server(
      90,
      [
        { kind: "calendar", record: CALENDAR, version: 80, deleted: true },
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 43,
          deleted: true,
          mergedInto: CALENDAR,
        },
      ],
      { calendars: CALENDARS },
    ),
    request: request(90, [
      {
        id: id("c", 2),
        kind: "calendar",
        record: OTHER_CALENDAR,
        at: AT,
        seen: 20,
        link: INFO_AGAIN.token,
        set: { name: "L3 Info", visible: true },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "merged", into: CALENDAR }],
      records: [
        {
          kind: "calendar",
          record: OTHER_CALENDAR,
          version: 43,
          deleted: true,
          mergedInto: CALENDAR,
        },
        { kind: "calendar", record: CALENDAR, version: 80, deleted: true },
      ],
      position: 90,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again",
    about:
      "The server no longer had this calendar. The student imports its link again, on a device that has the whole account: the new calendar takes its place, under the same id, with the same name and colour.",
    before: server(41, [missingCalendar], { calendars: CALENDARS }),
    request: request(41, [addedAgain]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [keptCalendar],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again, hidden later elsewhere",
    about:
      "Another device hid this calendar later, and this device had not seen it. The calendar stays hidden, and the link is used all the same: the record has a new version.",
    before: server(
      41,
      [
        {
          ...missingCalendar,
          version: 41,
          fields: {
            ...missingCalendar.fields,
            visible: field(false, 41, LATER),
          },
        },
      ],
      { calendars: CALENDARS },
    ),
    request: request(40, [{ ...addedAgain, seen: 40 }]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42, older: ["visible"] },
      ],
      records: [
        { ...keptCalendar, fields: { ...keptCalendar.fields, visible: false } },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again on a second device",
    about:
      "The first device added the calendar again, and the second one did it before it synced, with another link. The calendar of the account is alive, so this link is ignored, and the second device receives the calendar of the first.",
    before: server(
      42,
      [
        {
          ...missingCalendar,
          version: 42,
          fields: {
            ...missingCalendar.fields,
            visible: field(true, 42, LATER),
          },
          calendar: INFO.id,
        },
      ],
      { calendars: CALENDARS },
    ),
    request: request(41, [{ ...addedAgain, link: INFO_OTHER_SCHOOL.token }]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "older", version: 42 }],
      records: [keptCalendar],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again with a link that finds nothing",
    about:
      "The new calendar disappeared too before the request arrived. The link is ignored and the field is applied. The device still shows that this calendar is missing.",
    before: server(41, [missingCalendar], { calendars: CALENDARS }),
    request: request(41, [{ ...addedAgain, link: "unknownTokenUnknownT" }]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [{ ...keptCalendar, calendar: null }],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again that the account has under another id",
    about:
      "The link leads to a calendar that the account has already. That one stays and takes the colour it never had, which the account knew for the missing one. The missing one becomes a marker.",
    before: server(
      41,
      [
        storedCalendar(
          CALENDAR,
          30,
          { name: "Mon L3", visible: true },
          INFO.id,
        ),
        storedCalendar(
          OTHER_CALENDAR,
          20,
          { name: "L3 Info", visible: false, color: "#0F766E" },
          null,
        ),
      ],
      { calendars: CALENDARS },
    ),
    request: request(41, [
      { ...addedAgain, record: OTHER_CALENDAR, link: INFO_AGAIN.token },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "merged",
          into: CALENDAR,
          older: ["visible"],
        },
      ],
      records: [keptCalendar, mergedMarker],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "a calendar added again after its removal",
    about:
      "Another device removed this calendar in the meantime. The link does not bring it back.",
    before: server(41, [removedCalendar], { calendars: CALENDARS }),
    request: request(40, [{ ...addedAgain, seen: 40 }]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "gone", version: 41 }],
      records: [removedCalendar],
      position: 41,
      count: 0,
    },
  },
]

const refusals: Exchange[] = [
  {
    ...SYNC,
    name: "refused fields",
    about:
      "A title of 501 characters, and a colour emptied where a colour is needed. The student keeps both on screen, and the good edit between them is accepted.",
    before: server(41, [stored("personalEvent", EVENT, 41, DENTIST)]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { title: "D".repeat(501) },
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { time: { ...TIME, endsAt: "2026-10-20T14:00:00Z" } },
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { color: "" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: "title", reason: "too_long" }],
        },
        { id: id("c", 2), status: "ok", version: 42 },
        {
          id: id("c", 3),
          status: "refused",
          refused: [{ field: "color", reason: "invalid" }],
        },
      ],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: {
            ...DENTIST,
            time: { ...TIME, endsAt: "2026-10-20T14:00:00Z" },
          },
        },
      ],
      position: 42,
      count: 1,
    },
  },
  {
    ...SYNC,
    name: "incomplete",
    about:
      "One field of an event that the server does not know, for example after a restore. The device sends the whole item and shows nothing.",
    before: server(41, []),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { title: "Dentiste, contrôle" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: null, reason: "incomplete" }],
        },
      ],
      records: [],
      position: 41,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "calendar not found",
    about:
      "The token is wrong, or the server no longer has this calendar. It stays on this device only.",
    before: server(41, [], { calendars: CALENDARS }),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: CALENDAR,
        at: AT,
        seen: 41,
        link: "unknownTokenUnknownT",
        set: { name: "Mon L3", visible: true },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: null, reason: "calendar_not_found" }],
        },
      ],
      records: [],
      position: 41,
      count: 0,
    },
  },
  {
    ...SYNC,
    name: "calendar not found, with a refused colour",
    about: "Every reason is given, the one of the whole item first.",
    before: server(41, [], { calendars: CALENDARS }),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: CALENDAR,
        at: AT,
        seen: 41,
        link: "unknownTokenUnknownT",
        set: { name: "Mon L3", visible: true, color: "vert" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [
            { field: null, reason: "calendar_not_found" },
            { field: "color", reason: "invalid" },
          ],
        },
      ],
      records: [],
      position: 41,
      count: 0,
    },
  },
  {
    ...SYNC,
    newer: true,
    name: "changes this server does not know",
    about:
      "A newer app sends a kind and a field that this server does not know, and deletes what is only ever emptied.",
    before: server(41, [
      stored("personalEvent", EVENT, 40, DENTIST),
      stored("subject", algebra, 41, { rawTitle: ALGEBRA }),
    ]),
    request: {
      account: ACCOUNT,
      epoch: EPOCH,
      position: 41,
      sentAt: NOW,
      format: 2,
      changes: [
        {
          id: id("c", 1),
          kind: "grade",
          record: "algebre",
          at: AT,
          seen: 41,
          set: { value: 15.5 },
        },
        {
          id: id("c", 2),
          kind: "personalEvent",
          record: EVENT,
          at: AT,
          seen: 41,
          set: { reminder: { minutesBefore: 30 } },
        },
        {
          id: id("c", 3),
          kind: "subject",
          record: algebra,
          at: AT,
          seen: 41,
          delete: true,
        },
      ],
    },
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: null, reason: "unknown_kind" }],
        },
        {
          id: id("c", 2),
          status: "refused",
          refused: [{ field: "reminder", reason: "unknown_field" }],
        },
        {
          id: id("c", 3),
          status: "refused",
          refused: [{ field: null, reason: "not_deletable" }],
        },
      ],
      records: [],
      position: 41,
      count: 2,
    },
  },
]

export const EXCHANGES: Exchange[] = [
  design,
  ...reading,
  ...creations,
  ...conflicts,
  ...deletions,
  ...refusals,
  ...SERIES,
]
