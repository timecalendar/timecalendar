import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Tooltip from "@mui/material/Tooltip"
import { useState } from "react"
import type { ExamResolution } from "../../business/examDetection"
import type { WorkspaceEvent } from "../../types"
import { useExamMenuItems } from "./useExamMenuItems"

export type EventExamMenuProps = {
  event: WorkspaceEvent
  resolution: ExamResolution
  /** Number of synced occurrences sharing the event's raw feed title. */
  occurrenceCount: number
}

/** "Options du cours": the course's exam status, changed locally. */
export function EventExamMenu({
  event,
  resolution,
  occurrenceCount,
}: EventExamMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const items = useExamMenuItems(event, resolution, occurrenceCount)
  const close = () => setAnchor(null)

  return (
    <>
      <Tooltip title="Options du cours">
        <IconButton
          size="small"
          aria-label="Options du cours"
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <MoreHorizRounded fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {items.map((item) => (
          <MenuItem
            key={item.key}
            onClick={() => {
              item.run()
              close()
            }}
          >
            <ListItemIcon>
              {item.reset ? (
                <RestartAltRounded fontSize="small" />
              ) : (
                <SchoolRounded fontSize="small" />
              )}
            </ListItemIcon>
            <ListItemText>{item.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
