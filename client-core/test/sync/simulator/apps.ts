import { type Plugin, runnerImport } from "vite"
import { SYNC_FORMAT } from "../../../src/sync/contract"
import * as engine from "./engine"

// The versions of an app that a device can have. An older one has an older list of
// kinds and fields, and not only an older number: what a newer device wrote is then
// unknown to its engine too.

export type App = typeof engine & {
  readonly format: number
  /** Its engine has this field in its lists. */
  readonly knows: (kind: string, field: string) => boolean
  /** The student sees this field, and can change it. */
  readonly shows: (kind: string, field: string) => boolean
}

export const NEW_APP: App = {
  ...engine,
  format: SYNC_FORMAT,
  knows: () => true,
  shows: () => true,
}

/**
 * An older version stores these fields and shows none of them. Its storage hands to
 * the engine also what this one does not know, and the real phone hides that from its
 * engine: these scripts prove nothing about a return to an older version of the phone.
 * Such a return only happens between versions with the same data (D11).
 */
const NOT_SHOWN = new Set(["personalEvent.description", "subject.emoji"])
/** Those of format 2. */
const OF_SERIES = new Set(["personalEvent.repeat", "personalEvent.partOf"])
const isOfFormat1 = (kind: string, field: string) =>
  kind !== "dateMark" && !OF_SERIES.has(`${kind}.${field}`)
const showsBefore = (kind: string, field: string) =>
  isOfFormat1(kind, field) && !NOT_SHOWN.has(`${kind}.${field}`)

/**
 * The first version that stores repeating events. It says format 1, and shows nothing
 * of them, but its engine has the lists of format 2.
 */
export const STORING_APP: App = {
  ...engine,
  format: 1,
  knows: () => true,
  shows: showsBefore,
}

/** `KINDS` on the last day of format 1. Never edited: it stands for that version. */
const KINDS_BEFORE = {
  calendar: {
    fields: ["name", "visible", "color"],
    required: ["name", "visible"],
    offeredBack: [],
    deletable: true,
  },
  subject: {
    fields: ["rawTitle", "title", "color", "emoji", "note", "exam", "hidden"],
    required: ["rawTitle"],
    offeredBack: [],
    deletable: false,
  },
  classMark: {
    fields: ["class", "hidden", "exam"],
    required: [],
    offeredBack: [],
    deletable: false,
  },
  personalEvent: {
    fields: ["title", "color", "time", "location", "description", "exam"],
    required: ["title", "color", "time"],
    offeredBack: ["title", "time", "location", "description"],
    deletable: true,
  },
  task: {
    fields: ["owner", "text", "done", "position"],
    required: ["owner", "text"],
    offeredBack: ["text"],
    deletable: true,
  },
}

const withKindsBefore = (onFound: () => void): Plugin => ({
  name: "kinds-of-format-1",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("/src/sync/contract/kinds.ts")) return
    onFound()
    return `${code}
for (const kind of Object.keys(KINDS)) delete KINDS[kind]
Object.assign(KINDS, ${JSON.stringify(KINDS_BEFORE)})`
  },
})

/** The version from before repeating events. `plugins`: a bug planted in it too. */
export async function loadOldApp(plugins: Plugin[] = []): Promise<App> {
  let isFound = false
  const { module } = await runnerImport<typeof engine>(
    `${import.meta.dirname}/engine.ts`,
    {
      configFile: false,
      logLevel: "error",
      plugins: [...plugins, withKindsBefore(() => (isFound = true))],
    },
  )
  if (!isFound) throw new Error("The list of kinds is somewhere else")
  return { ...module, format: 1, knows: isOfFormat1, shows: showsBefore }
}

let oldApp: Promise<App> | undefined
/** Loaded once, for the first script that has a device with it. */
export const getOldApp = (): Promise<App> => (oldApp ??= loadOldApp())
