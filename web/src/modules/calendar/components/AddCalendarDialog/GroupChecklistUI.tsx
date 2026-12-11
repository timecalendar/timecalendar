import Checkbox from "@mui/material/Checkbox"
import List from "@mui/material/List"
import ListItemButton from "@mui/material/ListItemButton"
import ListItemText from "@mui/material/ListItemText"
import { useTranslation } from "react-i18next"
import type { FlatSchoolGroup } from "../../types"

export type GroupChecklistUIProps = {
  groups: readonly FlatSchoolGroup[]
  /** The values of the checked groups. */
  selected: readonly string[]
  onChange: (selected: string[]) => void
}

/** A checklist of groups, each with its full path when nested. */
export function GroupChecklistUI({
  groups,
  selected,
  onChange,
}: GroupChecklistUIProps) {
  const { t } = useTranslation("calendar")
  const checked = new Set(selected)
  const toggle = (value: string) =>
    onChange(
      checked.has(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    )

  return (
    <List
      dense
      sx={{ maxHeight: 260, overflowY: "auto", mx: -2 }}
      aria-label={t("addCalendar.groups.label")}
    >
      {groups.map((group) => (
        <ListItemButton
          key={group.value}
          onClick={() => toggle(group.value)}
          role="checkbox"
          aria-checked={checked.has(group.value)}
          sx={{ borderRadius: "8px", py: 0 }}
        >
          <Checkbox
            edge="start"
            size="small"
            checked={checked.has(group.value)}
            tabIndex={-1}
            disableRipple
            slotProps={{ input: { "aria-hidden": true } }}
          />
          <ListItemText
            primary={group.text}
            secondary={group.path !== group.text ? group.path : undefined}
            slotProps={{
              secondary: {
                sx: {
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                },
              },
            }}
          />
        </ListItemButton>
      ))}
    </List>
  )
}
