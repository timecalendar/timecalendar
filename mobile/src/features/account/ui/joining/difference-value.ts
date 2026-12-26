import type {
  DateDifference,
  FieldDifference,
  FieldsByKind,
  Json,
} from "@timecalendar/client-core/sync"
import type { ParseKeys, TFunction } from "i18next"

import { getMarkText } from "@/features/account/ui/shared/mark-text"
import {
  type AppLocale,
  formatEventDateRange,
  formatFullDateTime,
} from "@/features/calendar/data"
import { repeatText } from "@/features/calendar/data/repeat-words"
import { readRule } from "@/features/personal-events/data"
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

export function getFieldName(
  { field, date }: Pick<FieldDifference, "field" | "date">,
  { t, locale, zone }: Omit<ValueFormat, "uses24HourClock">,
): string {
  if (date) {
    const { question, startsAt } = date
    const day = startsAt === null ? null : new Date(startsAt)
    return getMarkText({ what: question, day }, { t, locale, zone })
  }
  if (field === "partOf") return t(FIELD_KEYS.repeat)
  const names: Readonly<Record<string, ParseKeys>> = FIELD_KEYS
  return t(names[field] ?? "account.joining.field.other")
}

/** In place of both values, when the student could read neither. */
export function getSentence(
  { field, date }: Pick<FieldDifference, "field" | "date">,
  t: TFunction,
): string | null {
  const isBoth = date !== undefined && date.onDevice === date.inAccount
  if (field === "partOf" || isBoth) return t("account.joining.value.otherDates")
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

/** Yes or no to the name of the line, or what this side did of the date. */
export function getDateValue(
  date: DateDifference,
  side: "onDevice" | "inAccount",
  t: TFunction,
): string {
  const state = date[side]
  if (state === "shown") return t("account.joining.value.no")
  return t(`account.joining.value.${date.question ? "yes" : state}`)
}

/** One value as the student knows it from the other screens. */
export function getValueText(
  field: string,
  value: Json,
  format: ValueFormat,
): string {
  const { t } = format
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
