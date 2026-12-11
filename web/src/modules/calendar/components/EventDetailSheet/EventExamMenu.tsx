import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Tooltip from "@mui/material/Tooltip"
import { useState } from "react"
import { toast } from "sonner"
import type { ExamResolution } from "../../business/examDetection"
import {
  useWorkspaceActions,
  useWorkspaceStore,
} from "../../store/calendarStore"
import type { ExamScope } from "../../store/subjectReducers"
import type { WorkspaceEvent } from "../../types"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"

export type EventExamMenuProps = {
  event: WorkspaceEvent
  resolution: ExamResolution
  /** Number of synced occurrences sharing the event's raw feed title. */
  occurrenceCount: number
}

const labelFor = (makeExam: boolean) =>
  makeExam ? "Marquer comme examen" : "Pas un examen"

/**
 * "Options du cours": one exam action. When the subject has several sessions,
 * a dialog asks whether it applies to this one or to all of them.
 */
export function EventExamMenu({
  event,
  resolution,
  occurrenceCount,
}: EventExamMenuProps) {
  const examOverrides = useWorkspaceStore((state) => state.examOverrides)
  const actions = useWorkspaceActions()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // Frozen while the dialog is open so its title survives the status change.
  const [prompt, setPrompt] = useState({ open: false, makeExam: true })

  const makeExamNow = !resolution.isExam
  const rawTitle = event.originalTitle ?? event.title
  const asksScope = occurrenceCount > 1 && rawTitle.trim() !== ""

  const apply = (makeExam: boolean, scope: ExamScope) => {
    const snapshot = examOverrides
    actions.setEventExamStatus(event, makeExam, scope)
    setPrompt({ open: false, makeExam })
    const all = scope === "subject"
    const message = makeExam
      ? all
        ? "Toutes les séances marquées comme examens"
        : "Marqué comme examen"
      : all
        ? "Toutes les séances retirées des examens"
        : "Retiré des examens"
    toast.success(message, {
      action: {
        label: "Annuler",
        onClick: () => actions.restoreExamOverrides(snapshot),
      },
    })
  }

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
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <MenuItem
          onClick={() => {
            setAnchor(null)
            if (asksScope) setPrompt({ open: true, makeExam: makeExamNow })
            else apply(makeExamNow, "occurrence")
          }}
        >
          <ListItemIcon>
            <SchoolRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>{labelFor(makeExamNow)}</ListItemText>
        </MenuItem>
      </Menu>
      <SessionScopeDialogUI
        open={prompt.open}
        title={labelFor(prompt.makeExam)}
        onCancel={() => setPrompt((current) => ({ ...current, open: false }))}
        onConfirm={(scope) => apply(prompt.makeExam, scope)}
      />
    </>
  )
}
