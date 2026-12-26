import type {
  AnyChange,
  CalendarMatchesRequest,
  CalendarOnServer,
  Change,
  ChangeResult,
  DeleteAccountRequest,
  ErrorAnswer,
  Fields,
  KnownRecord,
  Restore,
  SignOutOthersRequest,
  StartAccountRequest,
  SyncAnswer,
  SyncRequest,
} from "../../../src/sync/contract"

/** A field in the account, with what the rule of D02 compares. */
export type StoredField = {
  value: Fields[string]
  version: number
  /** When it was typed, in the server's time. 1970 for a repair. */
  typed: string
}

export type StoredRecord = {
  kind: string
  record: string
  version: number
} & (
  | {
      fields: Record<string, StoredField>
      /** Kind `calendar`: the id of its calendar, null when it is gone. */
      calendar?: string | null
    }
  | {
      deleted: true
      discarded?: Fields
      discardedVersions?: Record<string, number>
      mergedInto?: string
    }
)

/** The version a change gave to each field, on the record it really wrote. */
export type Written = {
  kind: string
  /** For a merged calendar, the one that stays. */
  record: string
  versions: Record<string, number>
}

export type AcceptedChange = {
  /** The first result, returned again when the change is repeated. */
  result: ChangeResult
  /** Null when no field was written, and for an id that another one replaced. */
  written: Written | null
}

/** What the server holds before the request. */
export type ServerState = {
  /** The server's clock when the request arrives. */
  now: string
  account: {
    id: string
    epoch: string
    /** The counter. */
    version: number
    restores: Restore[]
  }
  /** The epoch the server draws when it meets a restore nobody declared. */
  nextEpoch?: string
  /**
   * Two calendars are the same when `address`, `calendar.schoolId` and
   * `customData`, the import settings, are all equal.
   */
  calendars: {
    address: string
    customData: Fields | null
    calendar: CalendarOnServer
  }[]
  records: StoredRecord[]
  /** The changes already accepted, and the ids they replaced. */
  accepted: AcceptedChange[]
}

type About = {
  name: string
  /** What the example shows, for somebody who reads it alone. */
  about: string
  route: string
  /** It holds something that this version does not know. */
  newer?: true
}

type SyncMessages =
  | {
      newer?: never
      request: SyncRequest<Change>
      answer: SyncAnswer<KnownRecord>
    }
  | { newer: true; request: SyncRequest<AnyChange>; answer: SyncAnswer }

/** The server in the state `before`, given `request`, gives `answer`. */
export type Exchange = About & {
  is: "exchange"
  before: ServerState
  status: 200
} & SyncMessages

/** `request` and `answer` go together. The state is too large to be written. */
export type SyncPair = About & { is: "pair"; status: 200 } & SyncMessages

export type RoutePair<Request, Answer> = About & {
  is: "pair"
  status: 200
  request: Request
  answer: Answer
}

/** An answer to a request without a body, or an error of any request. */
export type AnswerOnly<Answer> = About & {
  is: "answer"
  status: number
  headers?: Record<string, string>
  answer: Answer
}

export type SyncExample =
  | Exchange
  | SyncPair
  | RoutePair<
      | StartAccountRequest
      | CalendarMatchesRequest
      | SignOutOthersRequest
      | DeleteAccountRequest,
      object
    >
  | AnswerOnly<object | ErrorAnswer>
