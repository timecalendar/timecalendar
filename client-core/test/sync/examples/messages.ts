import {
  type AccountAnswer,
  type CalendarMatchesAnswer,
  type CalendarMatchesRequest,
  type ClientConfiguration,
  type ClosedAccountAnswer,
  type DeleteAccountAnswer,
  type DeleteAccountRequest,
  ERROR_STATUS,
  type ErrorAnswer,
  type ErrorCode,
  type SignOutOthersAnswer,
  type SignOutOthersRequest,
  type StartAccountRequest,
} from "../../../src/sync/contract"
import {
  ACCOUNT,
  ALGEBRA,
  CALENDAR,
  DENTIST,
  ENGLISH,
  EPOCH,
  EVENT,
  EVENT_TASK,
  FORMER_EPOCH,
  id,
  INFO,
  PERSON,
  request,
  subjectId,
  VITALE,
} from "./data"
import type { AnswerOnly, RoutePair, SyncExample, SyncPair } from "./types"

// Messages without the state of the server, and the other routes.

const SYNC = { route: "POST /v1/sync", is: "pair", status: 200 } as const
const AT = "2026-10-04T08:55:02Z"

const page = {
  epoch: EPOCH,
  restart: false,
  restores: null,
  results: [],
} as const

const editOfTitle = {
  id: id("c", 1),
  kind: "personalEvent",
  record: EVENT,
  at: AT,
  seen: 370,
  set: { title: "Dentiste, contrôle" },
} as const

const PAIRS: SyncPair[] = [
  {
    ...SYNC,
    name: "several pages, the first",
    about:
      "A download of an account that does not fit in one page. The next request starts at the position of this answer.",
    request: request(0, [], { epoch: null }),
    answer: {
      ...page,
      restores: [{ epoch: FORMER_EPOCH, position: 700 }],
      records: [
        {
          kind: "calendar",
          record: CALENDAR,
          version: 12,
          fields: { name: "Mon L3", visible: true },
          calendar: INFO,
        },
        { kind: "personalEvent", record: EVENT, version: 370, fields: DENTIST },
      ],
      position: 370,
      more: true,
      count: null,
    },
  },
  {
    ...SYNC,
    name: "several pages, the second",
    about:
      "The epoch is known from now on. The list of restores is not repeated.",
    request: request(370),
    answer: {
      ...page,
      records: [
        { kind: "task", record: EVENT_TASK, version: 655, fields: VITALE },
        { kind: "task", record: id("a", 9), version: 702, deleted: true },
      ],
      position: 702,
      more: true,
      count: null,
    },
  },
  {
    ...SYNC,
    name: "several pages, the last",
    about:
      "The event changed while the pages were read, so it comes a second time with a higher version. The count tells the device what it must hold.",
    request: request(702),
    answer: {
      ...page,
      records: [
        {
          kind: "subject",
          record: subjectId(ALGEBRA),
          version: 710,
          fields: { rawTitle: ALGEBRA, color: "#2F6FED" },
        },
        {
          kind: "personalEvent",
          record: EVENT,
          version: 724,
          fields: { ...DENTIST, location: null },
        },
      ],
      position: 724,
      more: false,
      count: 4,
    },
  },
  {
    ...SYNC,
    name: "an edit that waits for the last page",
    about:
      "This device is several pages behind. A page that is not the last applies nothing: no result, and the change stays in the queue.",
    request: request(370, [editOfTitle]),
    answer: {
      ...page,
      records: [
        { kind: "task", record: EVENT_TASK, version: 655, fields: VITALE },
        { kind: "task", record: id("a", 9), version: 702, deleted: true },
      ],
      position: 702,
      more: true,
      count: null,
    },
  },
  {
    ...SYNC,
    name: "an edit applied with the last page",
    about: "The same change, sent again as it was, from the new position.",
    request: request(702, [editOfTitle]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 711 }],
      records: [
        {
          kind: "subject",
          record: subjectId(ALGEBRA),
          version: 710,
          fields: { rawTitle: ALGEBRA, color: "#2F6FED" },
        },
        {
          kind: "personalEvent",
          record: EVENT,
          version: 711,
          fields: { ...DENTIST, title: "Dentiste, contrôle" },
        },
      ],
      position: 711,
      more: false,
      count: 4,
    },
  },
  {
    ...SYNC,
    name: "results that stop early",
    about:
      "The page is full after the record of the event. The two last changes have no result: they were not applied, and are sent again.",
    request: request(711, [
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: id("e", 2),
        at: AT,
        seen: 711,
        set: DENTIST,
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: id("e", 2),
        at: AT,
        seen: 711,
        set: { location: DENTIST.location },
      },
      {
        id: id("c", 4),
        kind: "task",
        record: id("a", 2),
        at: AT,
        seen: 711,
        set: { ...VITALE, owner: { personalEvent: id("e", 2) } },
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 2), status: "ok", version: 712 }],
      records: [
        {
          kind: "personalEvent",
          record: id("e", 2),
          version: 712,
          fields: DENTIST,
        },
      ],
      position: 712,
      more: true,
      count: null,
    },
  },
  {
    ...SYNC,
    name: "refused by the size of the account",
    about:
      "A 31st calendar, one item more than the account can hold, and a record above 64 kB.",
    request: request(12_400, [
      {
        id: id("c", 1),
        kind: "calendar",
        record: id("5", 31),
        at: AT,
        seen: 12_400,
        link: ENGLISH.token,
        set: { name: "Anglais B2", visible: true },
      },
      {
        id: id("c", 2),
        kind: "task",
        record: id("a", 1),
        at: AT,
        seen: 12_400,
        set: VITALE,
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 12_400,
        set: { description: "Deuxième étage" },
      },
    ]),
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: null, reason: "too_many_calendars" }],
        },
        {
          id: id("c", 2),
          status: "refused",
          refused: [{ field: null, reason: "account_full" }],
        },
        {
          id: id("c", 3),
          status: "refused",
          refused: [{ field: null, reason: "record_too_large" }],
        },
      ],
      records: [],
      position: 12_400,
      more: false,
      count: 10_000,
    },
  },
  {
    ...SYNC,
    newer: true,
    name: "a field and a kind from a newer version",
    about:
      "The device stores both as they came, shows nothing of them, and does not lose them when it writes another field.",
    request: request(41),
    answer: {
      ...page,
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 42,
          fields: { ...DENTIST, reminder: { minutesBefore: 30 } },
        },
        {
          kind: "grade",
          record: subjectId(ALGEBRA),
          version: 43,
          fields: { value: 15.5, outOf: 20 },
        },
        { kind: "grade", record: "anglais", version: 44, deleted: true },
      ],
      position: 44,
      more: false,
      count: 2,
    },
  },
]

const answer = <Answer extends object>(
  route: string,
  name: string,
  about: string,
  content: Answer,
): AnswerOnly<Answer> => ({
  name,
  about,
  route,
  is: "answer",
  status: 200,
  answer: content,
})

const CONFIGURATION = "GET /v1/client-configuration"
const READ = "GET /v1/account"
const START = "POST /v1/account"
const DELETE = "DELETE /v1/account"

const open: AccountAnswer = {
  person: PERSON,
  status: "open",
  account: { id: ACCOUNT, createdAt: "2026-09-02T08:00:00.000Z" },
}

const ROUTES: SyncExample[] = [
  answer<ClientConfiguration>(
    CONFIGURATION,
    "configuration, nothing offered",
    "What a device assumes when it has no answer.",
    {
      sync: { enabled: false, minimumVersion: null },
      signIn: { offered: false, minimumVersion: null },
      newAccounts: { enabled: false },
      repeat: { offered: false, minimumVersion: null },
    },
  ),
  answer<ClientConfiguration>(
    CONFIGURATION,
    "configuration, everything open",
    'Sync needs 4.0.0. Sign-in and the line "Répéter" are offered from 4.1.0.',
    {
      sync: { enabled: true, minimumVersion: "4.0.0" },
      signIn: { offered: true, minimumVersion: "4.1.0" },
      newAccounts: { enabled: true },
      repeat: { offered: true, minimumVersion: "4.1.0" },
    },
  ),
  answer<AccountAnswer>(
    READ,
    "account, none",
    "This sign-in has no account yet. Nothing is created by asking.",
    { person: PERSON, status: "none", account: null },
  ),
  answer<AccountAnswer>(READ, "account, open", "The account exists.", open),
  answer<AccountAnswer>(
    READ,
    "account, closed",
    "The account was deleted, and the login is being erased.",
    { person: PERSON, status: "closed", account: null },
  ),
  {
    name: "account started",
    about:
      "The request names the person the sheet showed. Repeating it gives the same account, which another device may already have filled.",
    route: START,
    is: "pair",
    status: 200,
    request: { person: PERSON },
    answer: open,
  } satisfies RoutePair<StartAccountRequest, AccountAnswer>,
  {
    name: "calendar matches",
    about:
      "One of the two calendars of this device is already in the account. The other token has no line.",
    route: "POST /v1/account/calendar-matches",
    is: "pair",
    status: 200,
    request: { account: ACCOUNT, tokens: [INFO.token, ENGLISH.token] },
    answer: { matches: [{ token: INFO.token, subscription: CALENDAR }] },
  } satisfies RoutePair<CalendarMatchesRequest, CalendarMatchesAnswer>,
  {
    name: "other devices signed out",
    about: "Every session ends but the one that asks.",
    route: "POST /v1/account/sign-out-others",
    is: "pair",
    status: 200,
    request: { account: ACCOUNT },
    answer: { currentSessionKept: true },
  } satisfies RoutePair<SignOutOthersRequest, SignOutOthersAnswer>,
  ...(
    [
      ["withdrawn", "Apple has forgotten TimeCalendar too.", "example-token"],
      [
        "failed",
        "The account is deleted. Apple did not answer.",
        "example-token",
      ],
      ["skipped", "The account is deleted, without the step with Apple.", null],
    ] as const
  ).map(
    ([apple, about, appleConfirmation]) =>
      ({
        name: `account deleted, Apple ${apple}`,
        about,
        route: DELETE,
        is: "pair",
        status: 200,
        request: { account: ACCOUNT, appleConfirmation },
        answer: { apple },
      }) satisfies RoutePair<DeleteAccountRequest, DeleteAccountAnswer>,
  ),
  answer<ClosedAccountAnswer>(
    "GET /v1/closed-accounts/{id}",
    "a closed account",
    "Asked without a session, when the login of this device was refused.",
    { closed: true },
  ),
  answer<ClosedAccountAnswer>(
    "GET /v1/closed-accounts/{id}",
    "an account that is not closed",
    "Also the answer for an id that never existed.",
    { closed: false },
  ),
]

const SYNC_ROUTE = "POST /v1/sync"
const ERRORS: Record<ErrorCode, [route: string, about: string]> = {
  INVALID_REQUEST: [SYNC_ROUTE, "A bug of the app."],
  UNAUTHENTICATED: [SYNC_ROUTE, "The token is absent or refused."],
  ACCOUNT_NOT_STARTED: [
    SYNC_ROUTE,
    "Never confirmed, or the account named exists nowhere: a restore erased it. The device asks nothing and waits.",
  ],
  OTHER_ACCOUNT: [
    SYNC_ROUTE,
    "The account named exists and is not the one of the session. Nothing was read or written.",
  ],
  OTHER_PERSON: [DELETE, "Apple confirmed for somebody else."],
  ACCOUNT_DELETED: [SYNC_ROUTE, "Also the answer to starting it again."],
  TOO_LARGE: [SYNC_ROUTE, "The device sends half."],
  UPDATE_REQUIRED: [SYNC_ROUTE, "This version is too old for sync."],
  TOO_MANY_REQUESTS: [SYNC_ROUTE, "The device waits for the time given."],
  SYNC_PAUSED: [SYNC_ROUTE, "Paused by us, for everybody or for this account."],
  NEW_ACCOUNTS_PAUSED: [START, "Existing accounts work."],
  NOT_OFFERED: [READ, "The route has no code yet. It changes nothing."],
}

const errorAnswer = (
  name: string,
  route: string,
  code: ErrorCode,
  about: string,
): AnswerOnly<ErrorAnswer> => ({
  name,
  about,
  route,
  is: "answer",
  status: ERROR_STATUS[code],
  ...(code === "TOO_MANY_REQUESTS" && { headers: { "Retry-After": "30" } }),
  answer: { statusCode: ERROR_STATUS[code], code, message: about },
})

const errors = Object.entries(ERRORS).map(([name, [route, about]]) =>
  errorAnswer(`error ${name}`, route, name as ErrorCode, about),
)
const otherPerson = errorAnswer(
  "account not started, another person",
  START,
  "OTHER_ACCOUNT",
  "Somebody else signed in while the sheet was open. Nothing was read or created, and joining stops.",
)

export const MESSAGES: SyncExample[] = [
  ...PAIRS,
  ...ROUTES,
  ...errors,
  otherPerson,
]
