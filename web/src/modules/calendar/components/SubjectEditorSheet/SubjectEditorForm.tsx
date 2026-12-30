import "@/lib/zod-setup"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useId } from "react"
import { createPortal } from "react-dom"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { AppButton } from "@timecalendar/design/components"
import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "@timecalendar/client-core/limits"
import { cutTitle } from "../../business/longTitles"
import type { DistinctSubject } from "../../business/subjectOverrides"
import type { FormHelpers } from "../../types"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { buildSubjectPreviewEvent } from "./subjectPreviewEvent"
import { SubjectColorPickerUI } from "./SubjectColorPickerUI"
import { SubjectEditorActionsUI } from "./SubjectEditorActionsUI"
import { SubjectEmojiPickerUI } from "./SubjectEmojiPickerUI"
import { SubjectExamRuleUI } from "./SubjectExamRuleUI"
import { SubjectPreviewUI } from "./SubjectPreviewUI"

const schema = z.object({
  customTitle: z.string().max(SUBJECT_TITLE_MAX_LENGTH),
  color: z.string().regex(/^#[0-9A-F]{6}$/i),
  emoji: z.string(),
  note: z.string().max(SUBJECT_NOTE_MAX_LENGTH),
  examRule: z.enum(["auto", "forced", "dismissed"]),
})

export type SubjectEditorValues = z.output<typeof schema>

export type SubjectEditorFormProps = {
  subject: DistinctSubject
  /** The feed's own colour, offered when it is not in the palette. */
  feedColor: string
  defaultValues: SubjectEditorValues
  onSubmit: (
    values: SubjectEditorValues,
    helpers: FormHelpers<SubjectEditorValues>,
  ) => void
  /** Shown only for a customized subject. */
  onReset?: () => void
  onCancel: () => void
  /** The bar of the sheet, where its buttons stay in view. */
  answersBar: HTMLElement | null
}

/** The subject's name, colour, emoji, exam rule and note. */
export function SubjectEditorForm({
  subject,
  feedColor,
  defaultValues,
  onSubmit,
  onReset,
  onCancel,
  answersBar,
}: SubjectEditorFormProps) {
  const { t } = useTranslation("calendar")
  const { control, handleSubmit, setError, reset, setValue, formState } =
    useForm<SubjectEditorValues>({
      resolver: zodResolver(schema),
      defaultValues,
    })
  const formId = useId()
  const values = useWatch({ control }) as SubjectEditorValues

  return (
    <Stack
      component="form"
      id={formId}
      spacing={4}
      noValidate
      onSubmit={(event) =>
        void handleSubmit((submitted) =>
          onSubmit(submitted, { setError, reset }),
        )(event)
      }
      sx={{ pb: 2 }}
    >
      <SubjectPreviewUI event={buildSubjectPreviewEvent(subject, values)} />
      <Box>
        <Controller
          control={control}
          name="customTitle"
          render={({ field, fieldState }) => (
            <CalendarTextFieldUI
              {...field}
              fullWidth
              size="small"
              label={t("subjects.editor.nameLabel")}
              placeholder={cutTitle(subject.rawTitle)}
              error={fieldState.invalid}
              slotProps={{
                htmlInput: { maxLength: SUBJECT_TITLE_MAX_LENGTH },
              }}
              helperText={t("subjects.editor.originalName", {
                name: cutTitle(subject.rawTitle),
              })}
            />
          )}
        />
        {values.customTitle.trim() && (
          <AppButton
            size="small"
            variant="text"
            onClick={() => setValue("customTitle", "", { shouldDirty: true })}
            sx={{ mt: 0.5 }}
          >
            {t("subjects.editor.useOriginal")}
          </AppButton>
        )}
      </Box>
      <Controller
        control={control}
        name="color"
        render={({ field }) => (
          <SubjectColorPickerUI
            value={field.value}
            feedColor={feedColor}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="emoji"
        render={({ field }) => (
          <SubjectEmojiPickerUI value={field.value} onChange={field.onChange} />
        )}
      />
      <Controller
        control={control}
        name="examRule"
        render={({ field }) => (
          <SubjectExamRuleUI value={field.value} onChange={field.onChange} />
        )}
      />
      <Controller
        control={control}
        name="note"
        render={({ field }) => (
          <CalendarTextFieldUI
            {...field}
            fullWidth
            multiline
            minRows={2}
            maxRows={4}
            size="small"
            label={t("subjects.editor.noteLabel")}
            placeholder={t("subjects.editor.notePlaceholder")}
            slotProps={{ htmlInput: { maxLength: SUBJECT_NOTE_MAX_LENGTH } }}
            helperText={t("subjects.editor.noteHelper")}
          />
        )}
      />
      {answersBar &&
        createPortal(
          <SubjectEditorActionsUI
            formId={formId}
            canSave={formState.isDirty}
            onReset={onReset}
            onCancel={onCancel}
          />,
          answersBar,
        )}
    </Stack>
  )
}
