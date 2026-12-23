// The contract shared by server and client: record kinds, their fields and the wire types.
export type Kind = "calendar" | "personalEvent" | "checklistItem" | "hidden" | "exam" | "subject"
export type Data = Record<string, unknown>

const text = (max: number) => (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= max
const bool = (v: unknown) => typeof v === "boolean"
const color = (v: unknown) => typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v)
const iso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v))
// Start and end travel as ONE value, so two devices can never build an event that ends before it starts.
const time = (v: unknown) => {
  const t = v as { startsAt?: unknown; endsAt?: unknown } | null
  return iso(t?.startsAt) && iso(t?.endsAt) && t.startsAt < t.endsAt
}

// content: what a student types. Only used by rule C2 (an edit of the content revives a deleted item).
type Field = { check: (v: unknown) => boolean; required?: true; content?: true }
const req = (check: Field["check"]): Field => ({ check, required: true })
const opt = (check: Field["check"]): Field => ({ check })
const typed = (f: Field): Field => ({ ...f, content: true })

// item: created with a UUID, a delete is final. Otherwise the key is natural and the record is only reset.
export const KINDS: Record<Kind, { item: boolean; quota: number; fields: Record<string, Field> }> = {
  calendar: { item: true, quota: 30, fields: { token: req(text(64)), name: typed(req(text(120))), visible: req(bool), createdAt: req(iso), schoolName: opt(text(200)), schoolId: opt(text(64)) } },
  personalEvent: { item: true, quota: 5000, fields: { title: typed(req(text(80))), color: req(color), time: typed(req(time)), location: typed(opt(text(200))), description: typed(opt(text(2000))) } },
  checklistItem: { item: true, quota: 20000, fields: { eventUid: req(text(300)), content: typed(req(text(500))), isChecked: req(bool), position: req(text(200)) } },
  hidden: { item: false, quota: 10000, fields: { hidden: req(bool) } },
  exam: { item: false, quota: 10000, fields: { choice: req((v) => v === "forced" || v === "dismissed" || v === "auto") } },
  subject: { item: false, quota: 2000, fields: { rawTitle: req(text(300)), customTitle: opt(text(80)), customColor: opt(color), emoji: opt(text(16)), note: opt(text(500)) } },
}

/** When a change was typed. `at` 0 means: nobody typed it now, it is a repair (first merge, after a restore). */
export type Timed = { at?: number; mono?: number; boot?: string; base?: number; h?: number }
export type Command = Timed & { id: string; also?: string[]; kind: Kind; key: string; set?: Data; delete?: true }
export type Change = Timed & { kind: Kind; key: string; set?: Data; delete?: true; create?: true; soft?: true; also?: string[] }
export type Status = "ok" | "gone" | "merged" | "refused" | "older" | "skipped"
export type Result = { id: string; status: Status; into?: string; code?: string; fields?: string[]; v?: number }
export type Wire = { kind: Kind; key: string; version: number; data?: Data; deleted?: true; h?: number }
/** What the device says about itself in every request. sentAt and mono are read when the request leaves. */
export type Sender = { device: string; sentAt: number; mono: number; boot: string }

// A1, two calls.
export type PushRequest = { type: "push"; account: string; epoch: string; commands: Command[]; from?: Sender }
export type PullRequest = { type: "pull"; account: string; epoch: string | null; cursor: number; limit: number }
/**
 * `records`: the current state of what a REPEATED command touched. The phone may have skipped over it.
 * `version`: the account counter after this push. A phone keeps an accepted command until a pull has passed it.
 */
export type PushResponse = { epoch: string; base: number; version: number; results: Result[]; records: Wire[] }
export type PullResponse = { epoch: string; base: number; records: Wire[]; cursor: number; more: boolean; count?: number }
export type Reset = { epoch: string; base: number; reset: true; results?: Result[] | null }

// A2, one call.
export type SyncRequest = { type: "sync"; account: string; epoch: string | null; cursor: number; limit: number; from?: Sender
  batch: { id: string; seen: number; retry: boolean; changes: Change[] } | null }
export type SyncResponse = { epoch: string; base: number; results: Result[] | null; records: Wire[]; cursor: number; more: boolean; count?: number }

// A3, one call, whole account back.
export type WholeRequest = { type: "whole"; account: string; epoch: string | null; version: number | null; from?: Sender
  batch: { id: string; changes: Change[] } | null }
export type WholeResponse = { epoch: string; restored: number; version: number; applied: boolean
  refused: { kind: Kind; key: string; fields: string[]; reason: string }[]; merged: { from: string; to: string }[]; records: Wire[] | null }

/** JSON with sorted keys: Postgres jsonb gives object keys back in its own order. */
export const canonical = (v: unknown): string =>
  JSON.stringify(v ?? null, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
