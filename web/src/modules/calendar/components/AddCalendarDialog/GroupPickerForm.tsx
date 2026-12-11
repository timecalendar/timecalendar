import CheckRounded from "@mui/icons-material/CheckRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMemo, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { AppButton } from "@/design/components"
import type { FlatSchoolGroup, FormHelpers } from "../../types"
import { GroupChecklistUI } from "./GroupChecklistUI"

const MAX_VISIBLE_GROUPS = 200

const schema = z.object({
  groups: z.array(z.string()).min(1, "Choisissez au moins un groupe."),
  name: z.string().trim().max(120, "120 caractères au maximum."),
})

export type GroupPickerValues = z.output<typeof schema>
export type GroupPickerFields = z.input<typeof schema>

export type GroupPickerFormProps = {
  groups: readonly FlatSchoolGroup[]
  pending: boolean
  onSubmit: (
    values: GroupPickerValues,
    helpers: FormHelpers<GroupPickerFields>,
  ) => void
}

/** Picks a school's groups (formation, year, TD…) and names the calendar. */
export function GroupPickerForm({
  groups,
  pending,
  onSubmit,
}: GroupPickerFormProps) {
  const [filter, setFilter] = useState("")
  const { control, handleSubmit, setError, reset, formState } = useForm<
    GroupPickerFields,
    unknown,
    GroupPickerValues
  >({ resolver: zodResolver(schema), defaultValues: { groups: [], name: "" } })
  const selectedCount = useWatch({ control, name: "groups" }).length

  const visible = useMemo(() => {
    const needle = filter.trim().toLocaleLowerCase("fr")
    return (
      needle
        ? groups.filter((group) =>
            group.path.toLocaleLowerCase("fr").includes(needle),
          )
        : groups
    ).slice(0, MAX_VISIBLE_GROUPS)
  }, [groups, filter])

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
        Choisissez vos groupes (formation, année, TD…).
      </Typography>
      <TextField
        size="small"
        placeholder="Filtrer les groupes"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        slotProps={{ htmlInput: { "aria-label": "Filtrer les groupes" } }}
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
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            size="small"
            label="Nom du calendrier (facultatif)"
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
        )}
      />
      {formState.errors.root && (
        <Alert severity="error">{formState.errors.root.message}</Alert>
      )}
      <AppButton
        type="submit"
        disabled={selectedCount === 0}
        loading={pending}
        startIcon={<CheckRounded />}
      >
        {selectedCount > 1
          ? `Importer ${selectedCount} groupes`
          : "Importer ce groupe"}
      </AppButton>
    </Stack>
  )
}
