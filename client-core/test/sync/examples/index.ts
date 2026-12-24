import { SYNC_FORMAT } from "../../../src/sync/contract"
import { EXCHANGES } from "./exchanges"
import { MESSAGES } from "./messages"
import type { SyncExample } from "./types"

export { EXCHANGES } from "./exchanges"
export type * from "./types"

export const EXAMPLES: SyncExample[] = [...EXCHANGES, ...MESSAGES]

/** The content of examples/sync.json, written by `pnpm run examples`. */
export const SYNC_JSON = { format: SYNC_FORMAT, examples: EXAMPLES }
