import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Tooltip from "@mui/material/Tooltip"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ExamResolution } from "@timecalendar/client-core/exams"
import { useToast } from "@/lib/useToast"
import { useSavedMessage } from "../../business/useSavedMessage"
import { tieActions, workspaceActions } from "../../store/calendarStore"
import type { SessionScope } from "../../store/workspaceEdits"
import type { WorkspaceEvent } from "../../types"
import { useHideClass } from "../HiddenClasses/useHideClass"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"

export type EventOptionsMenuProps = {
  event: WorkspaceEvent
  /** Local exam status; without it the menu has no exam action. */
  resolution?: ExamResolution
  /** Number of synced occurrences sharing the event's raw feed title. */
  occurrenceCount: number
  /** Opens the subject editor; without it the menu has no Customize subject. */
  onCustomizeSubject?: () => void
  /** Called once the course is hidden; without it the menu has no Hide. */
  onHidden?: () => void
}

/**
 * "Options du cours", in the same order as the mobile app: Customize subject,
 * the exam action, then Hide. When the subject has several sessions, the last two
 * ask whether they apply to this one or to all of them.
 */
export function EventOptionsMenu({
  event,
  resolution,
  occurrenceCount,
  onCustomizeSubject,
  onHidden,
}: EventOptionsMenuProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // Frozen while the dialog is open so its title survives the status change.
  const [prompt, setPrompt] = useState({
    open: false,
    makeExam: true,
    actions: workspaceActions,
  })

  const hideClass = useHideClass(event, occurrenceCount, () => onHidden?.())

  const labelFor = (makeExam: boolean) =>
    makeExam ? t("examMenu.mark") : t("examMenu.notAnExam")

  const makeExamNow = !(resolution?.isExam ?? false)
  const rawTitle = event.originalTitle ?? event.title
  const asksScope = occurrenceCount > 1 && rawTitle.trim() !== ""

  const apply = async (
    makeExam: boolean,
    scope: SessionScope,
    actions = workspaceActions,
  ) => {
    setPrompt({ open: false, makeExam, actions })
    const saved = await actions.setEventExamStatus(event, makeExam, scope)
    if (!saved) return
    const all = scope === "subject"
    const message = makeExam
      ? all
        ? t("examMenu.toast.allMarked")
        : t("examMenu.toast.marked")
      : all
        ? t("examMenu.toast.allRemoved")
        : t("examMenu.toast.removed")
    toast.success(savedMessage(message), {
      action: {
        label: t("examMenu.toast.undo"),
        onClick: () => void saved.undo(),
      },
    })
  }

  return (
    <>
      <Tooltip title={t("details.options")}>
        <IconButton
          size="small"
          aria-label={t("details.options")}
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
        {onCustomizeSubject && (
          <MenuItem
            onClick={() => {
              setAnchor(null)
              onCustomizeSubject()
            }}
          >
            <ListItemIcon>
              <PaletteOutlined fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t("details.customize")}</ListItemText>
          </MenuItem>
        )}
        {resolution && (
          <MenuItem
            onClick={() => {
              setAnchor(null)
              if (asksScope)
                setPrompt({
                  open: true,
                  makeExam: makeExamNow,
                  actions: tieActions(),
                })
              else void apply(makeExamNow, "occurrence")
            }}
          >
            <ListItemIcon>
              <SchoolRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>{labelFor(makeExamNow)}</ListItemText>
          </MenuItem>
        )}
        {onHidden && (
          <MenuItem
            onClick={() => {
              setAnchor(null)
              hideClass.start()
            }}
          >
            <ListItemIcon>
              <VisibilityOffOutlined fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t("hiddenClasses.hide")}</ListItemText>
          </MenuItem>
        )}
      </Menu>
      {hideClass.dialog}
      <SessionScopeDialogUI
        open={prompt.open}
        title={labelFor(prompt.makeExam)}
        onCancel={() => setPrompt((current) => ({ ...current, open: false }))}
        onConfirm={(scope) =>
          void apply(prompt.makeExam, scope, prompt.actions)
        }
      />
    </>
  )
}
