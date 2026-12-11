import Avatar from "@mui/material/Avatar"
import type { SchoolOption } from "../../types"

/** A school's logo, or its initial while there is none. */
export function SchoolAvatarUI({
  school,
  muted = false,
}: {
  school: Pick<SchoolOption, "name" | "imageUrl">
  /** A sunken background behind the initial (lists). */
  muted?: boolean
}) {
  return (
    <Avatar
      src={school.imageUrl}
      alt=""
      variant="rounded"
      sx={{
        width: 32,
        height: 32,
        ...(muted && {
          bgcolor: "bg.sunken",
          color: "text.secondary",
          fontSize: "0.875rem",
        }),
      }}
    >
      {school.name.charAt(0)}
    </Avatar>
  )
}
