import type {
  FieldDifference,
  JoiningSheet,
  NamedOffer,
  NotInAccount,
  RefusedItem,
  SignInIdentity,
  SyncState,
  SyncStatus,
} from "../contract"

// Ready contents for the stories and tests of the screens, from screens.md.

const DETAILS = {
  waiting: 0,
  refused: 0,
  lastSyncAt: "2026-03-14T13:05:00Z",
  supportCode: "0D52-1F3A",
  lastError: null,
  keeps: "device",
  setAside: null,
} as const

const SINCE = "2026-03-12T07:30:00Z"

/** Every state a screen can show. */
export const STATES: {
  readonly [S in SyncStatus]: Extract<SyncState, { status: S }>
} = {
  signedOut: { status: "signedOut", keeps: "device", setAside: null },
  joining: { status: "joining", keeps: "device" },
  upToDate: { ...DETAILS, status: "upToDate" },
  waiting: { ...DETAILS, status: "waiting", waiting: 3 },
  offline: {
    ...DETAILS,
    status: "offline",
    waiting: 3,
    lastError: "NO_ANSWER",
  },
  paused: {
    ...DETAILS,
    status: "paused",
    waiting: 3,
    lastError: "SYNC_PAUSED",
  },
  sessionEnded: {
    ...DETAILS,
    status: "sessionEnded",
    since: SINCE,
    waiting: 3,
    lastError: "UNAUTHENTICATED",
  },
  updateRequired: {
    ...DETAILS,
    status: "updateRequired",
    since: SINCE,
    waiting: 3,
    lastError: "UPDATE_REQUIRED",
  },
  notStarted: {
    ...DETAILS,
    status: "notStarted",
    since: SINCE,
    lastError: "ACCOUNT_NOT_STARTED",
  },
  itemsRefused: { ...DETAILS, status: "itemsRefused", refused: 1 },
  otherAccount: { status: "otherAccount" },
  accountDeleted: {
    status: "accountDeleted",
    isDataKept: true,
    setAside: null,
  },
}

const PERSON = "7c3e0f5a9b1d4826ae60c2d8f4915b73"

export const IDENTITIES: Readonly<
  Record<"apple" | "appleHidden" | "google" | "email", SignInIdentity>
> = {
  apple: { person: PERSON, method: "apple", address: "lea.m@example.fr" },
  appleHidden: { person: PERSON, method: "apple", address: null },
  google: { person: PERSON, method: "google", address: "lea.m@example.fr" },
  email: { person: PERSON, method: "email", address: "lea.m@example.fr" },
}

const NOTHING = {
  calendars: [],
  personalEvents: 0,
  tasks: 0,
  subjects: 0,
  classMarks: 0,
}
const DEVICE = {
  calendars: ["L3 Info"],
  personalEvents: 4,
  tasks: 7,
  subjects: 5,
  classMarks: 2,
}
const ACCOUNT = {
  calendars: ["L3 Info", "Anglais B2"],
  personalEvents: 14,
  tasks: 22,
  subjects: 9,
  classMarks: 6,
}
const FULL: JoiningSheet = {
  account: "full",
  isFromOtherAccount: false,
  onDevice: DEVICE,
  inAccount: ACCOUNT,
  added: { ...DEVICE, calendars: [] },
  replaces: null,
  notKept: [],
}

/** The variants of the sheet that joins an account. */
export const SHEETS: Readonly<
  Record<
    | "full"
    | "empty"
    | "notStarted"
    | "bothEmpty"
    | "otherAccount"
    | "replacesCopy",
    JoiningSheet
  >
> = {
  full: FULL,
  empty: { ...FULL, account: "empty", inAccount: NOTHING, added: DEVICE },
  notStarted: {
    ...FULL,
    account: "notStarted",
    inAccount: NOTHING,
    added: DEVICE,
  },
  bothEmpty: {
    ...FULL,
    account: "notStarted",
    onDevice: NOTHING,
    inAccount: NOTHING,
    added: NOTHING,
  },
  otherAccount: { ...FULL, isFromOtherAccount: true },
  replacesCopy: { ...FULL, replaces: { savedAt: SINCE } },
}

/** "2 subjects had a different name, colour or note." */
export const DIFFERENCES: readonly FieldDifference[] = [
  {
    kind: "subject",
    record: "algèbre linéaire",
    name: "Algèbre linéaire",
    field: "title",
    onDevice: "Algèbre",
    inAccount: "Maths",
  },
  {
    kind: "subject",
    record: "anglais",
    name: "Anglais",
    field: "color",
    onDevice: "#C2410C",
    inAccount: "#2F6FED",
  },
]

export const REFUSED: readonly RefusedItem[] = [
  {
    kind: "personalEvent",
    record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e01",
    name: "Dentiste",
    refused: [{ field: "description", reason: "too_long" }],
  },
]

/** An event deleted on this device, then a task deleted on another one. */
export const OFFERS: readonly NamedOffer[] = [
  {
    kind: "personalEvent",
    record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e02",
    name: "Dentiste",
    fields: {
      title: "Dentiste",
      color: "#2F6FED",
      time: {
        startsAt: "2026-03-20T13:00:00Z",
        endsAt: "2026-03-20T13:30:00Z",
      },
    },
    tasks: [
      {
        kind: "task",
        record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e03",
        fields: {
          owner: { personalEvent: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e02" },
          text: "Apporter la carte Vitale",
          done: false,
          position: "V",
        },
      },
    ],
    deletedHere: true,
    offeredAt: SINCE,
    closed: false,
    restored: false,
  },
  {
    kind: "task",
    record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e04",
    name: "Rendre le TP avant midi",
    fields: {
      owner: { personalEvent: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e05" },
      text: "Rendre le TP avant midi",
      done: false,
      position: "V",
    },
    tasks: [],
    deletedHere: false,
    offeredAt: SINCE,
    closed: false,
    restored: false,
  },
]

/** Three items that wait, one of them refused: "3 changes are not in ...". */
export const NOT_IN_ACCOUNT: NotInAccount = {
  waiting: [
    { kind: "subject", record: "anglais" },
    { kind: "task", record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e06" },
  ],
  refused: REFUSED.map(({ kind, record }) => ({ kind, record })),
  count: 3,
}
