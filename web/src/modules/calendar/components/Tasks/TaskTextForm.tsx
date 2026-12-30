import "@/lib/zod-setup"
import CheckRounded from "@mui/icons-material/CheckRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import { zodResolver } from "@hookform/resolvers/zod"
import { validateTaskText } from "@timecalendar/client-core/tasks"
import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import type { TFunction } from "i18next"
import { useMemo, useRef, type KeyboardEvent } from "react"
import { Controller, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"

const createSchema = (t: TFunction<"calendar">) =>
  z.object({
    text: z.string().superRefine((text, context) => {
      const error = validateTaskText(text)
      if (error)
        context.addIssue({
          code: "custom",
          message: t(`tasks.${error}`, {
            max: ACCOUNT_LIMITS.texts.task.text,
          }),
        })
    }),
  })

export type TaskTextFormProps = {
  label: string
  submitLabel: string
  /** The text that is kept for this field while it is typed. */
  keptText: () => string
  onType: (text: string) => void
  /** False when the text could not be saved: it is then still kept. */
  onSave: (withKeyboard: boolean) => Promise<boolean>
  /**
   * For the edit of a task: gives up what was typed. Leaving the field saves it
   * then, while a new task waits for Enter.
   */
  onGiveUp?: (withKeyboard: boolean) => void
  autoFocus?: boolean
}

/** The text of a task, new or not. Enter saves, Shift + Enter starts a line. */
export function TaskTextForm({
  label,
  submitLabel,
  keptText,
  onType,
  onSave,
  onGiveUp,
  autoFocus = onGiveUp !== undefined,
}: TaskTextFormProps) {
  const { t } = useTranslation("calendar")
  const schema = useMemo(() => createSchema(t), [t])
  const formRef = useRef<HTMLFormElement>(null)
  const { control, handleSubmit, reset, getValues } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { text: keptText() },
  })

  const submit = (withKeyboard: boolean) =>
    void handleSubmit(async () => {
      const saving = onSave(withKeyboard)
      // A new task leaves its field at once, for the next one.
      if (keptText() !== getValues("text")) reset({ text: keptText() })
      if (!(await saving)) reset({ text: keptText() })
    })()

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      submit(true)
    }
    if (event.key === "Escape" && (onGiveUp || getValues("text") !== "")) {
      // Gives up the text, and does not close the dialog.
      event.stopPropagation()
      onType("")
      reset({ text: "" })
      onGiveUp?.(true)
    }
  }

  /** Not on a switch to another window, where the field keeps the focus. */
  const onBlur = () => {
    if (!onGiveUp) return
    setTimeout(() => {
      const form = formRef.current
      // Gone with its list, which keeps the text.
      if (!form || form.contains(document.activeElement)) return
      if (getValues("text").trim() === "") onGiveUp(false)
      else submit(false)
    })
  }

  return (
    <Box
      component="form"
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit(true)
      }}
      onBlur={onBlur}
      sx={{ display: "flex", alignItems: "flex-start", gap: 1, width: "100%" }}
    >
      <Controller
        control={control}
        name="text"
        render={({ field, fieldState }) => (
          <CalendarTextFieldUI
            {...field}
            onChange={(event) => {
              field.onChange(event)
              onType(event.target.value)
            }}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            fullWidth
            multiline
            maxRows={8}
            size="small"
            label={label}
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { enterKeyHint: "done" } }}
          />
        )}
      />
      <IconButton type="submit" color="primary" aria-label={submitLabel}>
        <CheckRounded />
      </IconButton>
    </Box>
  )
}
