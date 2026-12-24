import {
  ACCOUNT,
  ALGEBRA,
  ALGEBRA_CLASS,
  CALENDAR,
  CALENDARS,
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
  LONG_TITLE,
  NEXT_EPOCH,
  NOW,
  OLD_MARK,
  OLDEST_EPOCH,
  OTHER_CALENDAR,
  REPORT,
  request,
  server,
  stored,
  subjectId,
  TIME,
  VITALE,
} from "./data"
import type { Exchange } from "./types"

const SYNC = { route: "POST /v1/sync", is: "exchange", status: 200 } as const

/** What an answer says when nothing special happened. */
const page = {
  epoch: EPOCH,
  restart: false,
  restores: null,
  more: false,
} as const

const AT = "2026-10-04T08:55:02Z"
const LATER = "2026-10-04T09:05:00Z"

const algebra = subjectId(ALGEBRA)
const ALGEBRA_MARK = classMarkId(ALGEBRA_CLASS)
const longClass = classCopy(LONG_TITLE)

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
        stored(
          "calendar",
          CALENDAR,
          1,
          {
            name: "Mon L3",
            visible: true,
            color: "#0F766E",
          },
          {},
        ),
        stored("calendar", OTHER_CALENDAR, 2, {
          name: "Ancien semestre",
          visible: false,
        }),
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
        }),
        stored("task", EVENT_TASK, 7, VITALE),
        stored("task", CLASS_TASK, 8, REPORT),
        { kind: "task", record: id("a", 9), version: 9, deleted: true },
      ].map((record) =>
        record.kind === "calendar"
          ? { ...record, calendar: record.record === CALENDAR ? INFO.id : null }
          : record,
      ),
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
          fields: { ...DENTIST, description: "Deuxième étage" },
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
    name: "creation of an item the account already has",
    about:
      "Two devices wrote on the same subject. Each field is decided alone: the colour typed later elsewhere stays, the note is added.",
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
      results: [{ id: id("c", 1), status: "ok", version: 34 }],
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
      { accepted: [{ id: id("c", 1), status: "ok", version: 41 }] },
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
      { accepted: [{ id: id("c", 1), status: "ok", version: 41 }] },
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
      "Another device had added a task to the event. The server deletes it with the event, and its text comes back to every device.",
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
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 42 }],
      records: [
        { kind: "personalEvent", record: EVENT, version: 42, deleted: true },
        {
          kind: "task",
          record: EVENT_TASK,
          version: 43,
          deleted: true,
          discarded: VITALE,
        },
      ],
      position: 43,
      count: 0,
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
    name: "merged",
    about:
      "The student added on this device a calendar that the account already had. The first one stays, takes the colour it never had, and the second id becomes a marker.",
    before: server(
      41,
      [
        {
          ...stored("calendar", CALENDAR, 30, {
            name: "Mon L3",
            visible: true,
          }),
          calendar: INFO.id,
        },
      ],
      { calendars: CALENDARS },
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
      results: [{ id: id("c", 1), status: "merged", into: CALENDAR }],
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
]
