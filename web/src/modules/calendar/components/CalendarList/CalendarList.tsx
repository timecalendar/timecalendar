import AddRounded from "@mui/icons-material/AddRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { useWorkspaceActions } from "../../store/calendarStore"
import type { SavedCalendar } from "../../types"
import { CalendarListItemUI } from "./CalendarListItemUI"
import { CalendarMenuUI } from "./CalendarMenuUI"
import { copyShareLink } from "./copyShareLink"
import { RemoveCalendarSheetUI } from "./RemoveCalendarSheetUI"
import { RenameCalendarSheet } from "./RenameCalendarSheet"

export type CalendarListProps = {
  calendars: readonly SavedCalendar[]
  onAdd: () => void
}

type PendingAction =
  | { type: "rename"; calendar: SavedCalendar }
  | { type: "remove"; calendar: SavedCalendar }

type OpenMenu = { anchor: HTMLElement; calendar: SavedCalendar }

/** "Mes calendriers": visibility toggles and a menu per calendar. */
export function CalendarList({ calendars, onAdd }: CalendarListProps) {
  const { t } = useTranslation("calendar")
  const actions = useWorkspaceActions()
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [lastRemoveName, setLastRemoveName] = useState("")
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()

  const closeMenu = () => setMenu(null)
  const fromMenu = (run: (calendar: SavedCalendar) => void) => () => {
    if (menu) run(menu.calendar)
    closeMenu()
  }

  const confirmRemove = () => {
    if (pending?.type === "remove") {
      actions.removeCalendar(pending.calendar.id)
      toast.success(t("calendarList.removed", { name: pending.calendar.name }))
    }
    setPending(null)
    requestAnimationFrame(() => addButtonRef.current?.focus())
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
            onToggle={() => actions.toggleCalendar(calendar.id)}
            onOpenMenu={(anchor) => setMenu({ anchor, calendar })}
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
        calendar={menu?.calendar ?? null}
        onClose={closeMenu}
        onRename={fromMenu((calendar) =>
          setPending({ type: "rename", calendar }),
        )}
        onCopyLink={fromMenu((calendar) => void copyShareLink(calendar, t))}
        onRemove={fromMenu((calendar) => {
          setLastRemoveName(calendar.name)
          setPending({ type: "remove", calendar })
        })}
      />

      <RenameCalendarSheet
        calendar={pending?.type === "rename" ? pending.calendar : null}
        onClose={() => setPending(null)}
        onRenamed={(id, name) => {
          actions.renameCalendar(id, name)
          setPending(null)
          toast.success(t("calendarList.renamed", { name }))
        }}
      />

      <RemoveCalendarSheetUI
        open={pending?.type === "remove"}
        name={
          pending?.type === "remove" ? pending.calendar.name : lastRemoveName
        }
        onCancel={() => setPending(null)}
        onConfirm={confirmRemove}
      />
    </Box>
  )
}
