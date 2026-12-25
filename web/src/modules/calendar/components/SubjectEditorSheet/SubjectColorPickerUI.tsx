import { useTranslation } from "react-i18next"
import { ColorSwatches } from "@timecalendar/design/components"
import { SUBJECT_PALETTE } from "../../business/subjectOverrides"

export type SubjectColorPickerUIProps = {
  value: string
  /** The feed's colour, offered first when the palette lacks it. */
  feedColor: string
  onChange: (color: string) => void
}

/** The subject palette, plus the feed's own colour. */
export function SubjectColorPickerUI({
  value,
  feedColor,
  onChange,
}: SubjectColorPickerUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <ColorSwatches
      label={t("subjects.editor.colorGroup")}
      title={t("subjects.editor.color")}
      value={value}
      onChange={onChange}
      colors={[
        ...(!SUBJECT_PALETTE.some((item) => item.hex === feedColor)
          ? [{ value: feedColor, label: t("subjects.editor.originalColor") }]
          : []),
        ...SUBJECT_PALETTE.map((item) => ({
          value: item.hex,
          label: t(`subjects.colors.${item.name}`),
        })),
      ]}
    />
  )
}
