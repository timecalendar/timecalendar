// Pure sync core: no React, no React Native, no DOM, no storage library.
export type Fields = Record<string, unknown>
export type Row = { key: string; fields: Fields }
export type Unsent = { key: string; field: string }
export type Change = { key: string; fields: Fields }
export type Batch = { id: string; changes: Change[] }
export type State = { cursor: number; batch: Batch | null }

export interface Tx {
  getRow(key: string): Promise<Row | undefined>
  putRow(row: Row): Promise<void>
  listUnsent(): Promise<Unsent[]>
  addUnsent(entry: Unsent): Promise<void>
  clearUnsent(): Promise<void>
  getState(): Promise<State>
  setState(state: State): Promise<void>
}
/** One adapter per app. `tx` must be atomic: all of `fn`, or none of it. */
export interface SyncStore { tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> }
export type Reply = { cursor: number; changes: Change[] }
/** One adapter per app. Throws when the request or its answer is lost. */
export type Transport = (request: { cursor: number; batch: Batch | null }) => Promise<Reply>

/** The only write path. Signed out, `track` is false and nothing is queued. */
export const edit = (store: SyncStore, key: string, patch: Fields, track = true) =>
  store.tx(async (tx) => {
    const row = await tx.getRow(key)
    await tx.putRow({ key, fields: { ...row?.fields, ...patch } })
    if (track) for (const field of Object.keys(patch)) await tx.addUnsent({ key, field })
  })

/** Freeze unsent fields in one batch with a stable id; a retry resends it as is. */
const freeze = (store: SyncStore, newId: () => string) =>
  store.tx(async (tx) => {
    const state = await tx.getState()
    if (state.batch) return state
    const unsent = await tx.listUnsent()
    if (!unsent.length) return state
    const changes = new Map<string, Change>()
    for (const { key, field } of unsent) {
      const change = changes.get(key) ?? { key, fields: {} }
      change.fields[field] = (await tx.getRow(key))?.fields[field] ?? null
      changes.set(key, change)
    }
    const next: State = { ...state, batch: { id: newId(), changes: [...changes.values()] } }
    await tx.setState(next)
    return next
  })

const settle = (store: SyncStore, sent: State, reply: Reply) =>
  store.tx(async (tx) => {
    const state = await tx.getState()
    if (state.cursor !== sent.cursor || state.batch?.id !== sent.batch?.id) return // another tab settled it
    await tx.clearUnsent()
    const pending = new Set((await tx.listUnsent()).map((u) => `${u.key}\n${u.field}`))
    for (const change of reply.changes) {
      const row = (await tx.getRow(change.key)) ?? { key: change.key, fields: {} }
      const fields = { ...row.fields }
      for (const [field, value] of Object.entries(change.fields)) if (!pending.has(`${change.key}\n${field}`)) fields[field] = value
      await tx.putRow({ key: change.key, fields })
    }
    await tx.setState({ cursor: reply.cursor, batch: null })
  })

/** One round. Returns true when nothing is left to send. */
export async function syncOnce(store: SyncStore, transport: Transport, newId: () => string): Promise<boolean> {
  const sent = await freeze(store, newId)
  const reply = await transport({ cursor: sent.cursor, batch: sent.batch })
  await settle(store, sent, reply)
  return store.tx(async (tx) => (await tx.listUnsent()).length === 0 && !(await tx.getState()).batch)
}
