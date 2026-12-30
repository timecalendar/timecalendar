import "@/lib/zod-setup"
import CheckRounded from "@mui/icons-material/CheckRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { zodResolver } from "@hookform/resolvers/zod"
import type { TFunction } from "i18next"
import { useMemo, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { AppButton } from "@timecalendar/design/components"
import type { FlatSchoolGroup, FormHelpers } from "../../types"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { GroupChecklistUI } from "./GroupChecklistUI"

const createSchema = (t: TFunction<"calendar">) =>
  z.object({
    groups: z.array(z.string()).min(1, t("addCalendar.groups.required")),
    name: z
      .string()
      .trim()
      .max(CALENDAR_NAME_MAX_LENGTH, t("addCalendar.nameMax")),
  })

type Schema = ReturnType<typeof createSchema>
export type GroupPickerValues = z.output<Schema>
export type GroupPickerFields = z.input<Schema>

export type GroupPickerFormProps = {
  groups: readonly FlatSchoolGroup[]
  pending: boolean
  /** A calendar added again keeps its name. */
  groupsOnly?: boolean
  onSubmit: (
    values: GroupPickerValues,
    helpers: FormHelpers<GroupPickerFields>,
  ) => void
}

/** Picks a school's groups (formation, year, TD…) and names the calendar. */
export function GroupPickerForm({
  groups,
  pending,
  groupsOnly = false,
  onSubmit,
}: GroupPickerFormProps) {
  const { t } = useTranslation("calendar")
  const schema = useMemo(() => createSchema(t), [t])
  const [filter, setFilter] = useState("")
  const { control, handleSubmit, setError, reset, formState } = useForm<
    GroupPickerFields,
    unknown,
    GroupPickerValues
  >({ resolver: zodResolver(schema), defaultValues: { groups: [], name: "" } })
  const selectedCount = useWatch({ control, name: "groups" }).length

  const needle = filter.trim().toLowerCase()
  const hasFilter = needle.length > 0

  // Precompute lowercased search keys lazily on the first filter keystroke so
  // opening 5,000+ ADE groups pays zero string-lowercasing cost upfront.
  const indexedGroups = useMemo(
    () =>
      hasFilter
        ? groups.map((group) => ({
            group,
            searchPath: group.path.toLowerCase(),
          }))
        : null,
    [groups, hasFilter],
  )

  const visible = useMemo(() => {
    if (!indexedGroups) return groups
    const matched: FlatSchoolGroup[] = []
    for (const item of indexedGroups) {
      if (item.searchPath.includes(needle)) matched.push(item.group)
    }
    return matched
  }, [groups, indexedGroups, needle])

  return (
    <Stack
      component="form"
      spacing={3}
      noValidate
      onSubmit={(event) =>
        void handleSubmit((values) => onSubmit(values, { setError, reset }))(
          event,
        )
      }
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {t("addCalendar.groups.intro")}
      </Typography>
      <CalendarTextFieldUI
        size="small"
        placeholder={t("addCalendar.groups.filter")}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        slotProps={{
          htmlInput: { "aria-label": t("addCalendar.groups.filter") },
        }}
      />
      <Controller
        control={control}
        name="groups"
        render={({ field }) => (
          <GroupChecklistUI
            groups={visible}
            selected={field.value}
            onChange={field.onChange}
          />
        )}
      />
      {!groupsOnly && (
        <Controller
          control={control}
          name="name"
          render={({ field, fieldState }) => (
            <CalendarTextFieldUI
              {...field}
              size="small"
              label={t("addCalendar.groups.nameLabel")}
              error={fieldState.invalid}
              helperText={fieldState.error?.message}
              slotProps={{ htmlInput: { maxLength: CALENDAR_NAME_MAX_LENGTH } }}
            />
          )}
        />
      )}
      {formState.errors.root && (
        <Alert severity="error">{formState.errors.root.message}</Alert>
      )}
      <AppButton
        type="submit"
        disabled={selectedCount === 0}
        loading={pending}
        startIcon={<CheckRounded />}
      >
        {t("addCalendar.groups.submit", { count: selectedCount })}
      </AppButton>
    </Stack>
  )
}
