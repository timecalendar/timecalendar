import "@/lib/zod-setup"
import type { TFunction } from "i18next"
import { z } from "zod"
import {
  validateEventForm,
  type EventFormValues,
} from "@timecalendar/client-core/events"

export const isInvalidDate = (date: Date) => Number.isNaN(date.getTime())

/** The rules shared with the phone, each error on the field to correct. */
export const createEventFormSchema = (t: TFunction<"calendar">) =>
  z
    .object({
      title: z.string(),
      startsAt: z.custom<Date>(),
      endsAt: z.custom<Date>(),
      color: z.string(),
      location: z.string(),
      description: z.string(),
    })
    .superRefine((values, context) => {
      const errors = validateEventForm(values)
      const refuse = (field: keyof EventFormValues, message: string) =>
        context.addIssue({ code: "custom", path: [field], message })
      if (errors.title)
        refuse("title", t(`personalEvents.form.${errors.title}`))
      if (!errors.range) return
      const incomplete = (["startsAt", "endsAt"] as const).filter((field) =>
        isInvalidDate(values[field]),
      )
      for (const field of incomplete)
        refuse(field, t("personalEvents.form.dateMissing"))
      if (incomplete.length === 0)
        refuse("endsAt", t(`personalEvents.form.${errors.range}`))
    })
