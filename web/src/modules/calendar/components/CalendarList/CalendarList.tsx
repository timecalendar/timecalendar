import AddRounded from "@mui/icons-material/AddRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { memo, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import { countTasksLeftBy } from "../../business/tasks"
import { useCalendarId } from "../../business/useCalendarId"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { CalendarChangedError } from "../../store/workspaceEdits"
import type { SavedCalendar } from "../../types"
import { MissingCalendarNoticeUI } from "../MissingCalendar/MissingCalendarNoticeUI"
import { CalendarColorSheetUI } from "./CalendarColorSheetUI"
import { CalendarIdSheet } from "./CalendarIdSheet"
import { CalendarListItemUI } from "./CalendarListItemUI"
import { CalendarMenuUI } from "./CalendarMenuUI"
import { RemoveCalendarSheetUI } from "./RemoveCalendarSheetUI"
import { RenameCalendarSheet } from "./RenameCalendarSheet"

export type CalendarListProps = {
  calendars: readonly SavedCalendar[]
  onAdd: () => void
  /** Adds a calendar that the server no longer has again. */
  onAddAgain: (calendar: SavedCalendar) => void
}

type PendingAction = {
  type: "rename" | "recolor" | "remove"
  calendar: SavedCalendar
}

type OpenMenu = {
  anchor: HTMLElement
  calendar: SavedCalendar
  /** Read once: a line that comes late would move the others under the finger. */
  showId: (() => void) | undefined
}

/** "Mes calendriers": visibility toggles and a menu per calendar. */
export const CalendarList = memo(function CalendarList({
  calendars,
  onAdd,
  onAddAgain,
}: CalendarListProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const { sheet: idSheet, idShowerOf } = useCalendarId(calendars)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [removed, setRemoved] = useState({ name: "", taskCount: 0 })
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()

  const removing =
    pending?.type === "remove"
      ? calendars.find(({ id }) => id === pending.calendar.id)
      : undefined

  const ask = (type: PendingAction["type"], calendar: SavedCalendar) =>
    setPending({ type, calendar })

  const closeMenu = () => setMenu(null)
  const fromMenu = (run: (calendar: SavedCalendar) => void) => () => {
    if (menu) run(menu.calendar)
    closeMenu()
  }

  const askToRemove = (calendar: SavedCalendar) => {
    const { tasks, eventCache, personalEvents } = useWorkspaceStore.getState()
    setRemoved({
      name: calendar.name,
      taskCount: countTasksLeftBy(
        calendar.id,
        tasks,
        calendars,
        eventCache,
        personalEvents,
      ),
    })
    ask("remove", calendar)
  }

  const addAgain = (calendar: SavedCalendar) => {
    // The dialog gives the focus back to the button that had it, and the notice
    // is gone by then.
    addButtonRef.current?.focus()
    onAddAgain(calendar)
  }

  const confirmRemove = async () => {
    setPending(null)
    requestAnimationFrame(() => addButtonRef.current?.focus())
    if (pending?.type !== "remove") return
    const { id, name, token } = pending.calendar
    try {
      if (await workspaceActions.removeCalendar(id, token))
        toast.success(savedMessage(t("calendarList.removed", { name })))
    } catch (error) {
      if (!(error instanceof CalendarChangedError)) throw error
      toast.error(t("missingCalendar.notRemoved"))
    }
  }

  const hideInstead = (id: string) => {
    setPending(null)
    void workspaceActions.toggleCalendar(id)
  }

  const saveName = async (id: string, name: string, isShared: boolean) => {
    if (isShared) setPending(null)
    if (!(await workspaceActions.renameCalendar(id, name))) return
    setPending(null)
    const message = t("calendarList.renamed", { name })
    // A name that the server has lasts, whatever this browser can do.
    toast.success(isShared ? message : savedMessage(message))
  }

  return (
    <Box component="section" aria-labelledby={headingId}>
      <Typography
        id={headingId}
        variant="label"
        component="h2"
        sx={{ display: "block", px: 2, mb: 1 }}
      >
        {t("calendarList.title")}
      </Typography>
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {calendars.map((calendar) => (
          <CalendarListItemUI
            key={calendar.id}
            calendar={calendar}
            menuOpen={menu?.calendar.id === calendar.id}
            onToggle={() => void workspaceActions.toggleCalendar(calendar.id)}
            onOpenMenu={(anchor) =>
              setMenu({ anchor, calendar, showId: idShowerOf(calendar) })
            }
            notice={
              calendar.missingAt && (
                <MissingCalendarNoticeUI
                  name={calendar.name}
                  onAddAgain={() => addAgain(calendar)}
                  onRemove={() => askToRemove(calendar)}
                />
              )
            }
          />
        ))}
      </Stack>
      <Button
        ref={addButtonRef}
        onClick={onAdd}
        startIcon={<AddRounded />}
        variant="text"
        size="small"
        sx={{ mt: 1, ml: 1 }}
      >
        {t("calendarList.add")}
      </Button>

      <CalendarMenuUI
        anchor={menu?.anchor ?? null}
        open={menu !== null}
        onClose={closeMenu}
        onRename={fromMenu((calendar) => ask("rename", calendar))}
        onRecolor={fromMenu((calendar) => ask("recolor", calendar))}
        onShowId={menu?.showId && fromMenu(menu.showId)}
        onRemove={fromMenu(askToRemove)}
      />

      <RenameCalendarSheet
        calendar={pending?.type === "rename" ? pending.calendar : null}
        onClose={() => setPending(null)}
        onRenamed={saveName}
      />

      <CalendarColorSheetUI
        calendar={
          calendars.find(
            ({ id }) =>
              pending?.type === "recolor" && id === pending.calendar.id,
          ) ?? null
        }
        onClose={() => setPending(null)}
        onChange={(id, color) =>
          void workspaceActions.recolorCalendar(id, color)
        }
      />

      <CalendarIdSheet {...idSheet} />

      <RemoveCalendarSheetUI
        open={pending?.type === "remove"}
        name={removed.name}
        taskCount={removed.taskCount}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirmRemove()}
        onHide={removing?.visible ? () => hideInstead(removing.id) : undefined}
      />
    </Box>
  )
})
