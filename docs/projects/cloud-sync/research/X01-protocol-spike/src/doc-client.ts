import type { Doc, DocResponse, GetRequest, PutRequest } from "./doc-server.ts"
import { KIND_NAMES, LocalStore } from "./local-store.ts"
import { canonical, type Data, type Kind } from "./shared.ts"

// Variant 4: the phone keeps the last document it saw ("base") and merges base, local and remote.
export const DOC_MIGRATION = `
ALTER TABLE checklist_items ADD position text NOT NULL DEFAULT 'a0';
CREATE TABLE hidden_events (key text PRIMARY KEY NOT NULL, hidden integer NOT NULL);
CREATE TABLE exam_choices (key text PRIMARY KEY NOT NULL, choice text NOT NULL);
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state text NOT NULL DEFAULT 'never',
  account text, epoch text,
  version integer NOT NULL DEFAULT 0,
  base text NOT NULL DEFAULT '{}'
);
INSERT INTO sync_state (id) VALUES (1);
`
type State = { state: "never" | "connected" | "kept"; account: string | null; epoch: string | null; version: number; base: string }
const split = (name: string): [Kind, string] => [name.slice(0, name.indexOf("/")) as Kind, name.slice(name.indexOf("/") + 1)]
const withoutNulls = (data: Data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))

export class DocClient {
  readonly store: LocalStore
  private readonly feedOf: (token: string) => string
  private inFlight: GetRequest | PutRequest | null = null
  private wantGet = false
  private joining: { account: string; fresh: boolean } | null = null

  constructor(store: LocalStore, options: { feedOf: (token: string) => string }) {
    this.store = store
    this.feedOf = options.feedOf
  }

  save(kind: Kind, key: string, patch: Data): void {
    this.store.transaction(() => this.store.put(kind, key, patch))
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      const children = kind === "personalEvent" ? [...this.store.list("checklistItem")].filter(([, d]) => d.eventUid === key) : []
      const s = this.state()
      const base: Doc = JSON.parse(s.base)
      for (const [k, id] of [...children.map(([c]): [Kind, string] => ["checklistItem", c]), [kind, key] as [Kind, string]]) {
        this.store.delete(k, id)
        delete base[`${k}/${id}`]
      }
      // Forgetting the base makes the record come back at the next sign-in.
      if (s.state === "kept") this.db.prepare("UPDATE sync_state SET base = ?").run(JSON.stringify(base))
    })
  }

  signIn(account: string, choice: "add" | "remove" = "add"): void {
    const s = this.state()
    if (s.state === "kept" && s.account !== account && choice === "remove") this.wipe()
    this.joining = { account, fresh: s.account !== account }
  }

  signOut(mode: "keep" | "remove"): void {
    this.inFlight = this.joining = null
    if (mode === "remove") this.wipe()
    else this.db.exec("UPDATE sync_state SET state = 'kept' WHERE state = 'connected'")
  }

  private wipe(): void {
    this.store.transaction(() => {
      this.store.clear()
      this.db.exec("UPDATE sync_state SET state = 'never', account = NULL, epoch = NULL, version = 0, base = '{}'")
    })
  }

  start(): void {
    this.wantGet = true
  }

  next(): GetRequest | PutRequest | null {
    const s = this.state()
    if (this.inFlight || (!this.joining && s.state !== "connected")) return null
    if (this.joining || this.wantGet)
      return (this.inFlight = { type: "get", account: this.joining?.account ?? s.account!, epoch: this.joining ? null : s.epoch, version: this.joining ? 0 : s.version })
    const doc = this.changed(s)
    return doc && (this.inFlight = { type: "put", account: s.account!, epoch: s.epoch!, version: s.version, doc })
  }

  /** The document to send, or null when nothing changed since the last one we saw. */
  private changed(s: State): Doc | null {
    const base: Doc = JSON.parse(s.base)
    const doc = this.merge(base, base, "normal")
    return canonical(doc) === canonical(base) ? null : doc
  }

  receive(request: GetRequest | PutRequest, response: DocResponse | null): void {
    if (request !== this.inFlight) return
    this.inFlight = null
    if (typeof response?.epoch !== "string") return
    if (request.type === "put") {
      if (response.conflict) this.wantGet = true
      else if (!response.refused) this.db.prepare("UPDATE sync_state SET version = ?, base = ?").run(response.version, JSON.stringify(request.doc))
      return
    }
    const s = this.state()
    if (response.doc) {
      const remote = response.doc
      const base = this.joining?.fresh ? {} : (JSON.parse(s.base) as Doc)
      // After a restore, a phone that saw more than the snapshot is newer than the server. A phone behind it merges as usual.
      const mode = this.joining?.fresh ? "first" : s.epoch !== null && s.epoch !== response.epoch && s.version > response.base ? "ahead" : "normal"
      this.store.transaction(() => {
        const merged = this.merge(base, remote, mode)
        for (const [name, data] of Object.entries(merged)) this.store.put(...split(name), data)
        for (const kind of KIND_NAMES) for (const key of this.store.list(kind).keys()) if (!merged[`${kind}/${key}`]) this.store.delete(kind, key)
        this.db.prepare("UPDATE sync_state SET state = 'connected', account = ?, epoch = ?, version = ?, base = ?").run(request.account, response.epoch, response.version, JSON.stringify(remote))
      })
    }
    this.joining = null
    this.wantGet = false
  }

  /** remote + what changed locally since base. "first": no base, the cloud wins a tie. "ahead": the server went back in time, local wins. */
  private merge(base: Doc, remote: Doc, mode: "normal" | "first" | "ahead"): Doc {
    const merged: Doc = structuredClone(remote)
    const feeds = new Set(Object.entries(remote).filter(([n]) => n.startsWith("calendar/")).map(([, d]) => this.feedOf(String(d.token))))
    for (const kind of KIND_NAMES) {
      const local = this.store.list(kind)
      for (const [key, mine] of local) {
        const name = `${kind}/${key}`
        const before = base[name], theirs = merged[name]
        if (!theirs && (!before || mode === "ahead")) {
          if (kind !== "calendar" || !feeds.has(this.feedOf(String(mine.token)))) merged[name] = withoutNulls(mine)
        } else if (theirs)
          for (const [f, v] of Object.entries(mine))
            if (mode === "first" ? v !== null && !(f in theirs) : canonical(v) !== canonical(mode === "ahead" ? theirs[f] : before?.[f])) theirs[f] = v
      }
      for (const name of Object.keys(base)) if (name.startsWith(`${kind}/`) && !local.has(split(name)[1])) delete merged[name]
    }
    for (const [name, data] of Object.entries(merged)) {
      const owner = `personalEvent/${data.eventUid}`
      if (name.startsWith("checklistItem/") && base[owner] && !merged[owner]) delete merged[name]
    }
    return merged
  }

  private get db() {
    return this.store.db
  }

  state(): State {
    return this.db.prepare("SELECT * FROM sync_state").get() as unknown as State
  }

  unsent(): unknown[] {
    const s = this.state()
    return s.state === "connected" && this.changed(s) ? [1] : []
  }
}
