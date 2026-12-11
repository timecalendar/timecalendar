import AddRounded from "@mui/icons-material/AddRounded"
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded"
import LinkRounded from "@mui/icons-material/LinkRounded"
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Checkbox from "@mui/material/Checkbox"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { useId, useRef, useState } from "react"
import { toast } from "sonner"
import { AppButton, ResponsiveSheet } from "@/design/components"
import { siteUrl } from "@/lib/env"
import type { WorkspaceStore } from "../store/calendarStore"
import type { SavedCalendar } from "../types"

export type CalendarListProps = {
  calendars: readonly SavedCalendar[]
  store: WorkspaceStore
  onAdd: () => void
  /** Downloads one calendar's courses as a `.ics` file. */
  onExport: (calendar: SavedCalendar) => void
}

type PendingAction =
  | { type: "rename"; calendar: SavedCalendar }
  | { type: "remove"; calendar: SavedCalendar }

/** "Mes calendriers": visibility toggles and a menu per calendar. */
export function CalendarList({
  calendars,
  store,
  onAdd,
  onExport,
}: CalendarListProps) {
  const [menu, setMenu] = useState<{
    anchor: HTMLElement
    calendar: SavedCalendar
  } | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [lastRemoveName, setLastRemoveName] = useState("")
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const headingId = useId()

  const closeMenu = () => setMenu(null)

  const copyShareLink = async (calendar: SavedCalendar) => {
    closeMenu()
    const url = siteUrl(`/c/${calendar.token}`) || `/c/${calendar.token}`
    try {
      await navigator.clipboard.writeText(
        url.startsWith("/") ? `${window.location.origin}${url}` : url,
      )
      toast.success("Lien de partage copié")
    } catch {
      toast.error("Impossible de copier le lien")
    }
  }

  return (
    <Box component="section" aria-labelledby={headingId}>
      <Typography
        id={headingId}
        variant="label"
        component="h2"
        sx={{ display: "block", px: 2, mb: 1 }}
      >
        Mes calendriers
      </Typography>
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {calendars.map((calendar) => (
          <Box
            component="li"
            key={calendar.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              borderRadius: "8px",
              pr: 0.5,
              "&:hover": { bgcolor: "bg.sunken" },
              "&:hover .tc-calendar-menu, & .tc-calendar-menu:focus-visible, & .tc-calendar-menu[aria-expanded='true']":
                { opacity: 1 },
            }}
          >
            <Checkbox
              checked={calendar.visible}
              onChange={() => store.toggleCalendar(calendar.id)}
              size="small"
              slotProps={{
                input: {
                  "aria-label": `Afficher ${calendar.name}`,
                },
              }}
              sx={{
                color: calendar.color,
                "&.Mui-checked": { color: calendar.color },
              }}
            />
            <Box sx={{ flex: 1, minWidth: 0, py: 1 }}>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  lineHeight: 1.3,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  color: calendar.visible ? "text.primary" : "text.secondary",
                }}
              >
                {calendar.name}
              </Typography>
              {(calendar.schoolName || calendar.isDemo) && (
                <Typography
                  variant="caption"
                  component="p"
                  sx={{
                    color: "text.secondary",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {calendar.schoolName ?? "Démo"}
                </Typography>
              )}
            </Box>
            <IconButton
              className="tc-calendar-menu"
              size="small"
              aria-label={`Options de ${calendar.name}`}
              aria-haspopup="menu"
              aria-expanded={menu?.calendar.id === calendar.id}
              onClick={(event) =>
                setMenu({ anchor: event.currentTarget, calendar })
              }
              sx={{ opacity: { xs: 1, md: 0.55 } }}
            >
              <MoreHorizRounded fontSize="small" />
            </IconButton>
          </Box>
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
        Ajouter un calendrier
      </Button>

      <Menu anchorEl={menu?.anchor} open={menu !== null} onClose={closeMenu}>
        <MenuItem
          onClick={() => {
            if (menu) setPending({ type: "rename", calendar: menu.calendar })
            closeMenu()
          }}
        >
          <ListItemIcon>
            <DriveFileRenameOutlineRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>Renommer</ListItemText>
        </MenuItem>
        {menu && !menu.calendar.isDemo && (
          <MenuItem onClick={() => void copyShareLink(menu.calendar)}>
            <ListItemIcon>
              <LinkRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>Copier le lien de partage</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            if (menu) onExport(menu.calendar)
            closeMenu()
          }}
        >
          <ListItemIcon>
            <CalendarMonthRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>Exporter en .ics</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menu) {
              setLastRemoveName(menu.calendar.name)
              setPending({ type: "remove", calendar: menu.calendar })
            }
            closeMenu()
          }}
          sx={{ color: "error.main" }}
        >
          <ListItemIcon sx={{ color: "inherit" }}>
            <DeleteOutlineRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>Supprimer</ListItemText>
        </MenuItem>
      </Menu>

      <RenameSheet
        calendar={pending?.type === "rename" ? pending.calendar : null}
        onClose={() => setPending(null)}
        onRename={(id, name) => {
          store.renameCalendar(id, name)
          setPending(null)
        }}
      />

      <ResponsiveSheet
        open={pending?.type === "remove"}
        onClose={() => setPending(null)}
        title="Supprimer ce calendrier ?"
        width={420}
        actions={
          <>
            <AppButton variant="text" onClick={() => setPending(null)}>
              Annuler
            </AppButton>
            <AppButton
              color="error"
              onClick={() => {
                if (pending?.type === "remove") {
                  store.removeCalendar(pending.calendar.id)
                  toast.success(`« ${pending.calendar.name} » supprimé`)
                }
                setPending(null)
                requestAnimationFrame(() => addButtonRef.current?.focus())
              }}
            >
              Supprimer
            </AppButton>
          </>
        }
      >
        <Typography sx={{ color: "text.secondary" }}>
          «{" "}
          {pending?.type === "remove" ? pending.calendar.name : lastRemoveName}{" "}
          » disparaîtra de ce navigateur. Vous pourrez l’ajouter à nouveau plus
          tard avec son lien.
        </Typography>
      </ResponsiveSheet>
    </Box>
  )
}

function RenameSheet({
  calendar,
  onClose,
  onRename,
}: {
  calendar: SavedCalendar | null
  onClose: () => void
  onRename: (id: string, name: string) => void
}) {
  const [draft, setDraft] = useState<{ id: string; value: string } | null>(null)
  const name =
    calendar && draft?.id === calendar.id ? draft.value : (calendar?.name ?? "")
  const setName = (value: string) => {
    if (calendar) setDraft({ id: calendar.id, value })
  }
  const formId = useId()
  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={onClose}
      title="Renommer le calendrier"
      width={420}
      actions={
        <>
          <AppButton variant="text" onClick={onClose}>
            Annuler
          </AppButton>
          <AppButton type="submit" form={formId} disabled={!name.trim()}>
            Enregistrer
          </AppButton>
        </>
      }
    >
      <Box
        component="form"
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (calendar && name.trim()) onRename(calendar.id, name)
        }}
        sx={{ pt: 2 }}
      >
        <TextField
          autoFocus
          fullWidth
          label="Nom"
          value={name}
          onChange={(event) => setName(event.target.value)}
          slotProps={{ htmlInput: { maxLength: 120 } }}
        />
      </Box>
    </ResponsiveSheet>
  )
}
