import type {
  FieldDifference,
  FieldsByKind,
  Json,
} from "@timecalendar/client-core/sync"
import type { ParseKeys, TFunction } from "i18next"

import {
  type AppLocale,
  formatEventDateRange,
  formatFullDateTime,
  formatShortDay,
} from "@/features/calendar/data"
import { repeatText } from "@/features/calendar/data/repeat-words"
import { type MarkedDay, readRule } from "@/features/personal-events/data"
import { SWATCH_NAME_KEYS } from "@/features/personal-events/ui/color-swatch-presets"
import { SUBJECT_SWATCH_NAME_KEYS } from "@/features/subject-customization/ui/subject-palette"

type FieldName = {
  [K in keyof FieldsByKind]: keyof FieldsByKind[K]
}[keyof FieldsByKind]

/**
 * The school's own title, the copy of a class and an order are never told. The date that
 * an event replaced has a sentence, and the one of a mark never changes.
 */
type FieldWithoutWords = "rawTitle" | "class" | "position" | "partOf" | "date"

const FIELD_KEYS: Readonly<
  Record<Exclude<FieldName, FieldWithoutWords>, ParseKeys>
> = {
  name: "account.joining.field.name",
  visible: "account.joining.field.visible",
  title: "account.joining.field.title",
  color: "account.joining.field.color",
  emoji: "account.joining.field.emoji",
  note: "account.joining.field.note",
  exam: "account.joining.field.exam",
  hidden: "account.joining.field.hidden",
  time: "account.joining.field.time",
  repeat: "account.joining.field.repeat",
  location: "account.joining.field.location",
  description: "account.joining.field.description",
  text: "account.joining.field.text",
  done: "account.joining.field.done",
  owner: "account.joining.field.owner",
}

const COLOR_KEYS: Readonly<Record<string, ParseKeys>> = {
  ...SWATCH_NAME_KEYS,
  ...SUBJECT_SWATCH_NAME_KEYS,
}

export type ValueFormat = {
  readonly t: TFunction
  readonly locale: AppLocale
  readonly zone: string
  readonly uses24HourClock: boolean | null
}

export const hasWords = (field: string): boolean => field in FIELD_KEYS

const NO_DAY: MarkedDay = { isReplaced: false, startsAt: null }

type Difference = Pick<FieldDifference, "kind" | "field">

const isMark = ({ kind, field }: Difference) =>
  kind === "dateMark" && field === "hidden"

/** `marked`: what the mark of a date says. None for another item, or without the mark. */
export function getFieldName(
  difference: Difference,
  marked: MarkedDay | undefined,
  { t, locale, zone }: Omit<ValueFormat, "uses24HourClock">,
): string {
  if (isMark(difference)) {
    const { isReplaced, startsAt } = marked ?? NO_DAY
    const key = isReplaced
      ? "account.joining.field.changedDate"
      : "account.joining.field.removedDate"
    return startsAt
      ? t(`${key}On`, { day: formatShortDay(startsAt, locale, zone) })
      : t(key)
  }
  const { field } = difference
  if (field === "partOf") return t(FIELD_KEYS.repeat)
  const names: Readonly<Record<string, ParseKeys>> = FIELD_KEYS
  return t(names[field] ?? "account.joining.field.other")
}

/** In place of both values, when the student could read neither. */
export function getSentence(field: string, t: TFunction): string | null {
  if (field === "partOf") return t("account.joining.value.otherDates")
  return hasWords(field) ? null : t("account.joining.value.other")
}

type JsonObject = { readonly [name: string]: Json }

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function readDate(value: Json | undefined): Date | null {
  const date = new Date(typeof value === "string" ? value : Number.NaN)
  return Number.isNaN(date.getTime()) ? null : date
}

function getTimeText(
  time: JsonObject,
  { locale, zone, uses24HourClock }: ValueFormat,
): string | null {
  const start = readDate(time["startsAt"])
  const end = readDate(time["endsAt"])
  if (!start || !end) return null
  return formatEventDateRange(start, end, locale, false, zone, uses24HourClock)
}

/** The class a task belongs to. The name of an event is not in the value. */
function getOwnerText(
  { class: copy }: JsonObject,
  { locale, zone, uses24HourClock }: ValueFormat,
): string | null {
  if (!isObject(copy) || typeof copy["title"] !== "string") return null
  const start = readDate(copy["start"])
  if (!start) return copy["title"]
  const date = formatFullDateTime(start, locale, zone, uses24HourClock)
  return `${copy["title"]}, ${date}`
}

/** One value as the student knows it from the other screens. */
export function getValueText(
  difference: Difference,
  value: Json,
  format: ValueFormat,
): string {
  const { t } = format
  const { field } = difference
  const other = t("account.joining.value.other")
  if (value === null || value === "") return t("account.joining.value.empty")
  if (field === "exam")
    return value === "yes"
      ? t("account.joining.value.exam")
      : t("account.joining.value.notExam")
  if (field === "color" && typeof value === "string") {
    const name = COLOR_KEYS[value.toUpperCase()]
    return name
      ? t(name)
      : t("account.joining.value.otherColor", { color: value })
  }
  if (typeof value === "boolean") {
    if (isMark(difference))
      return value
        ? t("account.joining.value.yes")
        : t("account.joining.value.no")
    if (field === "done")
      return value
        ? t("account.joining.value.done")
        : t("account.joining.value.toDo")
    return value === (field === "visible")
      ? t("account.joining.value.shown")
      : t("account.joining.value.hidden")
  }
  if (isObject(value)) {
    if (field === "repeat") return repeatText(t, format.locale, readRule(value))
    const text =
      field === "time"
        ? getTimeText(value, format)
        : getOwnerText(value, format)
    return text ?? other
  }
  return typeof value === "string" ? value : other
}
