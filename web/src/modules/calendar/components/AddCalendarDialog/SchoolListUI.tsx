import List from "@mui/material/List"
import ListItemAvatar from "@mui/material/ListItemAvatar"
import ListItemButton from "@mui/material/ListItemButton"
import ListItemText from "@mui/material/ListItemText"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import type { SchoolOption } from "../../types"
import { ASSISTANT_LABELS } from "./addCalendarTab"
import { SchoolAvatarUI } from "./SchoolAvatarUI"

export type SchoolListUIProps = {
  schools: readonly SchoolOption[]
  onPick: (school: SchoolOption) => void
}

/** The schools to pick from, or a hint when none matches. */
export function SchoolListUI({ schools, onPick }: SchoolListUIProps) {
  const { t } = useTranslation("calendar")
  if (schools.length === 0)
    return (
      <Typography
        variant="body2"
        sx={{ color: "text.secondary", textAlign: "center", py: 6 }}
      >
        {t("addCalendar.school.noMatch")}
      </Typography>
    )

  return (
    <List dense sx={{ maxHeight: 340, overflowY: "auto", mx: -2 }}>
      {schools.map((school) => (
        <ListItemButton
          key={school.id}
          onClick={() => onPick(school)}
          sx={{ borderRadius: "8px" }}
        >
          <ListItemAvatar sx={{ minWidth: 48 }}>
            <SchoolAvatarUI school={school} muted />
          </ListItemAvatar>
          <ListItemText
            primary={school.name}
            secondary={ASSISTANT_LABELS[school.assistantSlug]}
            slotProps={{ primary: { sx: { fontWeight: 600 } } }}
          />
        </ListItemButton>
      ))}
    </List>
  )
}
