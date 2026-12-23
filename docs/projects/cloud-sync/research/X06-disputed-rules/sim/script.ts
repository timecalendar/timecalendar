import fc from "fast-check"

// A script is plain data. Every number is taken modulo what exists at that moment, so any
// sub-script is still runnable. That is what makes shrinking work.
export type Fate = "ok" | "loseRequest" | "loseResponse" | "twice" | "wifiPage"
export type Action =
  | { a: "add"; d: number; kind: number; n: number }
  | { a: "edit"; d: number; kind: number; n: number; field: number }
  | { a: "delete"; d: number; kind: number; n: number }
  | { a: "undo"; d: number }
  | { a: "move"; d: number; n: number; to: number }
  | { a: "tooLong"; d: number; n: number }
  | { a: "sync"; d: number; fates: Fate[] }
  | { a: "step"; d: number; fate: Fate }
  | { a: "overlap"; first: number; second: number; reader: number }
  | { a: "replay"; n: number }
  | { a: "signIn"; d: number; account: number; choice: "add" | "remove" }
  | { a: "signOut"; d: number; mode: "keep" | "remove" }
  | { a: "crash"; d: number; after: number }
  | { a: "clone"; d: number }
  | { a: "upgrade"; d: number }
  | { a: "clock"; d: number; minutes: number }
  | { a: "snapshot" }
  | { a: "restore" }
  // X06: time, and what the brief asks for.
  | { a: "wait"; hours: number }
  | { a: "reboot"; d: number }
  | { a: "backup"; d: number }                       // the OS saves the phone's file
  | { a: "fromBackup"; d: number; marker?: boolean; lost?: boolean } // lost: the old phone is gone. A new phone starts from it. marker: the keychain came along, nobody notices
  | { a: "rollback"; d: number }                     // an app bundle that knows nothing about sync opens the file
  | { a: "forward"; d: number }
  | { a: "downgrade"; d: number }                    // an older sync bundle opens the file
  | { a: "wipe"; d: number }                         // the app's own tables are emptied by accident
  | { a: "editBack"; d: number; kind: number; n: number; field: number } // change a value and change it back
  | { a: "clear"; d: number; kind: number; n: number; field: number }
  | { a: "slow"; d: number; e: number; minutes: number; kind: number; n: number; field: number; fate: Fate }
  | { a: "openForm"; d: number; kind: number; n: number }
  | { a: "saveForm"; d: number; field: number; mode: "all" | "changed" }
  | { a: "forget" }                                  // 90 days pass for the server's memory
  | { a: "rule"; winner: "arrival" | "typed" | "repaired" }       // B3: the server changes its rule
export type Script = { devices: number; signedIn: boolean; oldApp: boolean; accounts: number; kinds: number[]; shared: number; muted: string[]; actions: Action[] }

const small = fc.nat({ max: 5 })
const d = fc.nat({ max: 3 })
const fate = fc.oneof(
  { weight: 5, arbitrary: fc.constant<Fate>("ok") },
  { weight: 1, arbitrary: fc.constantFrom<Fate>("loseRequest", "wifiPage") },
  { weight: 3, arbitrary: fc.constantFrom<Fate>("loseResponse", "twice") })
const act = <T extends object>(weight: number, a: string, rest: { [K in keyof T]: fc.Arbitrary<T[K]> }) =>
  ({ weight, arbitrary: fc.record({ a: fc.constant(a), ...rest }) as unknown as fc.Arbitrary<Action> })

const all = {
  add: act(8, "add", { d, kind: fc.nat({ max: 5 }), n: small }),
  edit: act(14, "edit", { d, kind: fc.nat({ max: 5 }), n: small, field: fc.nat({ max: 11 }) }),
  delete: act(5, "delete", { d, kind: fc.nat({ max: 2 }), n: small }),
  undo: act(2, "undo", { d }),
  move: act(4, "move", { d, n: small, to: small }),
  tooLong: act(1, "tooLong", { d, n: small }),
  sync: act(16, "sync", { d, fates: fc.array(fate, { maxLength: 4 }) }),
  step: act(8, "step", { d, fate }),
  overlap: act(2, "overlap", { first: d, second: d, reader: d }),
  replay: act(2, "replay", { n: small }),
  signIn: act(5, "signIn", { d, account: fc.nat({ max: 1 }), choice: fc.constantFrom("add", "remove") }),
  signOut: act(3, "signOut", { d, mode: fc.constantFrom("keep", "remove") }),
  crash: act(3, "crash", { d, after: fc.nat({ max: 12 }) }),
  clone: act(1, "clone", { d }),
  upgrade: act(1, "upgrade", { d }),
  clock: act(2, "clock", { d, minutes: fc.integer({ min: -2880, max: 2880 }) }),
  snapshot: act(2, "snapshot", {}),
  restore: act(2, "restore", {}),
  wait: act(2, "wait", { hours: fc.constantFrom(0.1, 1, 24, 400) }),
  backup: act(2, "backup", { d }),
  fromBackup: act(2, "fromBackup", { d }),
  rollback: act(1, "rollback", { d }),
  forward: act(2, "forward", { d }),
  downgrade: act(1, "downgrade", { d }),
  wipe: act(1, "wipe", { d }),
  slow: act(3, "slow", { d, e: d, minutes: fc.constantFrom(0, 1, 5), kind: fc.nat({ max: 5 }), n: small, field: fc.nat({ max: 11 }), fate }),
  openForm: act(2, "openForm", { d, kind: fc.nat({ max: 5 }), n: small }),
  saveForm: act(3, "saveForm", { d, field: fc.nat({ max: 3 }), mode: fc.constant("changed") }),
  forget: act(1, "forget", {}),
  replace: act(1, "fromBackup", { d, lost: fc.constant(true) }),
  editBack: act(2, "editBack", { d, kind: fc.nat({ max: 5 }), n: small, field: fc.nat({ max: 11 }) }),
}
/** Not in the random scripts unless asked for with --with. */
export const NEW_ACTIONS = ["backup", "fromBackup", "rollback", "forward", "downgrade", "wipe", "editBack"] as const
export type ActionName = keyof typeof all

export function scripts(maxLength: number, without: ActionName[] = []): fc.Arbitrary<Script> {
  const chosen = Object.entries(all).filter(([name]) => !without.includes(name as ActionName)).map(([, v]) => v)
  return fc.record({
    devices: fc.integer({ min: 2, max: 3 }),
    signedIn: fc.boolean(),
    oldApp: without.includes("upgrade") ? fc.constant(false) : fc.boolean(),
    accounts: fc.integer({ min: 1, max: 2 }),
    // Swarm testing: each script uses few kinds and leaves out some actions, so devices meet on the same records.
    kinds: fc.subarray([0, 1, 2, 3, 4, 5], { minLength: 1 }),
    shared: fc.nat({ max: 3 }),
    muted: fc.subarray(["signOut", "crash", "clone", "restore", "tooLong", "delete", "replay", "clock", "add", "move"], { maxLength: 8 }),
    actions: fc.array(fc.oneof(...chosen), { minLength: 1, maxLength, size: "max" }),
  })
}

const NAMES = ["calendar", "personalEvent", "checklistItem", "hidden", "exam", "subject"]
export const describe = (s: Script) =>
  [`${s.devices} devices, ${s.accounts} account(s)${s.signedIn ? ", all signed in to account 0" : ", none signed in"}, ${s.shared} shared record(s), kinds [${s.kinds.map((k) => NAMES[k])}]${s.oldApp ? ", device 1 runs an old app" : ""}`,
    ...s.actions.filter((x) => !s.muted.includes(x.a)).map((x) => { const { a, ...rest } = x; return `  ${a} ${Object.entries(rest).map(([k, v]) => `${k}=${Array.isArray(v) ? `[${v}]` : v}`).join(" ")}` })].join("\n")
