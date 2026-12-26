import type { AccountRestore } from "modules/account/models/account.entity"
import type {
  SyncAnswer,
  SyncRequest,
} from "modules/sync/models/sync-message.model"
import { readClientCoreJson, requireClientCore } from "test-utils/client-core"

// The types of client-core/test/sync/examples/types.ts that the tests use.

export type StoredField = { value: unknown; version: number; typed: string }

export type StoredRecord = {
  kind: string
  record: string
  version: number
  fields?: Record<string, StoredField>
  /** Kind `calendar`: the id of its calendar, null when it is gone. */
  calendar?: string | null
  deleted?: true
  discarded?: Record<string, unknown>
  discardedVersions?: Record<string, number>
  mergedInto?: string
}

export type StoredCalendar = {
  address: string
  customData: Record<string, unknown> | null
  calendar: {
    id: string
    token: string
    name: string
    schoolName: string | null
    schoolId: string | null
    lastUpdatedAt: string
    createdAt: string
  }
}

export type ServerState = {
  now: string
  account: {
    id: string
    epoch: string
    version: number
    restores: AccountRestore[]
  }
  nextEpoch?: string
  calendars: StoredCalendar[]
  records: StoredRecord[]
  accepted: {
    result: { id: string } & Record<string, unknown>
    written: {
      kind: string
      record: string
      versions: Record<string, number>
    } | null
  }[]
}

export type Exchange = {
  is: "exchange"
  name: string
  before: ServerState
  request: SyncRequest
  answer: SyncAnswer
}

/** Each one: in the state `before`, `request` gives `answer`. */
export const readExchanges = (): Exchange[] =>
  readClientCoreJson<{ examples: (Exchange | { is: "pair" })[] }>(
    "examples/sync.json",
  ).examples.filter((example): example is Exchange => example.is === "exchange")

/** The same rules as the server, written another way, without a page limit. */
export const readModel = () =>
  requireClientCore<{
    answerOf: (before: ServerState, request: SyncRequest) => SyncAnswer
  }>("test/sync/model.ts")
