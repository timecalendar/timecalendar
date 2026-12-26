import { type Plugin, runnerImport } from "vite"
import {
  type Edit,
  type Fields,
  type KindName,
  KINDS,
  type LocalRecord,
  SYNC_FORMAT,
} from "../../../src/sync/contract"
import { type App, NEW_APP } from "./apps"
import type * as engine from "./engine"

// Names that no version has yet: a field of an event, one of a calendar, and a kind.
// They play the next format, and the version of today is the older one. So what holds
// for repeating events holds for the lists of today too, without a change (D03).
//
// The mark names an event that holds the unknown field, and no other one. An older
// version never puts such an event together with an equal one, so the name stays right.
// It may give a plain event the id of an equal one, and then it cannot change a name in
// a kind that it does not know. Nothing here proves that case: the format that adds such
// a kind says what happens (`design.md`, Compatibility).

export const INVENTED_FIELD = "later"
/** Not a kind of the contract, so the types do not have it. */
export const INVENTED_KIND = "laterMark" as KindName

/** For `KIND_CHOICES`, which has them last. */
export const [HOLDER, INVENTED_MARK, HOLDING_CALENDAR] = [9, 10, 11] as const
export const INVENTED_CHOICES: readonly {
  readonly kind: KindName
  readonly fields: readonly string[]
  readonly having?: string
}[] = [
  {
    kind: "personalEvent",
    fields: [INVENTED_FIELD, "title", "color", "time"],
    having: INVENTED_FIELD,
  },
  { kind: INVENTED_KIND, fields: ["hidden"], having: "event" },
  {
    kind: "calendar",
    fields: [INVENTED_FIELD, "name"],
    having: INVENTED_FIELD,
  },
]

const isInvented = (kind: string, field: string) =>
  field === INVENTED_FIELD || kind === INVENTED_KIND

/**
 * The version of today, in a copy that never hears of the next format. `plugins`: a bug
 * planted in it.
 */
export async function loadToday(plugins: Plugin[] = []): Promise<App> {
  const { module } = await runnerImport<typeof engine>(
    `${import.meta.dirname}/engine.ts`,
    { configFile: false, logLevel: "error", plugins },
  )
  const knows = (kind: string, field: string) => !isInvented(kind, field)
  return { ...module, format: SYNC_FORMAT, knows, shows: knows }
}
let today: Promise<App> | undefined

/**
 * Adds the invented names to `KINDS`, for the test file that calls it and nobody else,
 * and returns the versions around them.
 */
export function inventNextFormat() {
  const { personalEvent, calendar } = KINDS
  Object.assign(personalEvent, {
    fields: [...personalEvent.fields, INVENTED_FIELD],
    offeredBack: [...personalEvent.offeredBack, INVENTED_FIELD],
  })
  Object.assign(calendar, { fields: [...calendar.fields, INVENTED_FIELD] })
  Object.assign(KINDS, {
    [INVENTED_KIND]: {
      fields: ["event", "hidden"],
      required: ["event", "hidden"],
      offeredBack: [],
      deletable: false,
    },
  })
  const newest: App = { ...NEW_APP, format: SYNC_FORMAT + 1 }
  const shows = (kind: string, field: string) => !isInvented(kind, field)
  return {
    getOldApp: () => (today ??= loadToday()),
    apps: { newest, storing: { ...newest, format: SYNC_FORMAT, shows } },
  }
}

type Hand = {
  readonly value: (field: string) => Fields[string]
  readonly newId: () => string
}

/** A holder with the field from the beginning, or one that gets it: `isFilled`. */
export function addInvented(
  { kind }: { readonly kind: KindName },
  records: readonly LocalRecord[],
  isFilled: boolean,
  { value, newId }: Hand,
): readonly Edit[] {
  const holds = ({ fields }: LocalRecord) => Boolean(fields[INVENTED_FIELD])
  if (kind === INVENTED_KIND) {
    const event = records.find(
      (one) => one.kind === "personalEvent" && holds(one),
    )
    if (!event) return []
    const record = `${INVENTED_FIELD}:${event.record}`
    const present = records.find((one) => one.record === record)
    if (present?.fields.hidden === true) return []
    return present
      ? [{ do: "change", kind, record, fields: { hidden: true } }]
      : [
          {
            do: "create",
            kind,
            record,
            fields: { event: event.record, hidden: true },
          },
        ]
  }
  const later = { [INVENTED_FIELD]: value(INVENTED_FIELD) }
  const plain = records.find((one) => one.kind === kind && !holds(one))
  if (plain && (isFilled || kind === "calendar"))
    return [{ do: "change", kind, record: plain.record, fields: later }]
  if (kind === "calendar") return []
  const own = {
    title: value("title"),
    color: value("color"),
    time: value("time"),
  }
  return [{ do: "create", kind, record: newId(), fields: { ...own, ...later } }]
}
