import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import Chip from "@mui/material/Chip"
import Dialog from "@mui/material/Dialog"
import InputBase from "@mui/material/InputBase"
import Stack from "@mui/material/Stack"
import { useTheme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import useMediaQuery from "@mui/material/useMediaQuery"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
} from "react"
import { eventInterval, formatTimeRange } from "../helpers/dateHelpers"
import { eventColorVars, eventVarsSx } from "../helpers/eventStyle"
import { createEventSearch } from "../helpers/searchEvents"
import type { WorkspaceEvent } from "../types"

export type CourseSearchDialogProps = {
  open: boolean
  onClose: () => void
  events: readonly WorkspaceEvent[]
  now: Date
  /** Enter or click on a result. */
  onPick: (event: WorkspaceEvent) => void
  /** Shows each result's calendar (several calendars are visible). */
  showCalendar?: boolean
}

/** The ⌘K command palette over the visible courses. */
export function CourseSearchDialog({
  open,
  onClose,
  ...panel
}: CourseSearchDialogProps) {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      sx={{ "& .MuiDialog-container": { alignItems: "flex-start" } }}
      slotProps={{
        paper: {
          "aria-label": "Rechercher un cours",
          sx: phone
            ? {}
            : {
                maxWidth: 600,
                mt: "12vh",
                maxHeight: "70vh",
                overflow: "hidden",
              },
        },
      }}
    >
      {/* Mounted only while open: every opening starts from an empty query. */}
      <SearchPanel {...panel} onClose={onClose} phone={phone} />
    </Dialog>
  )
}

function SearchPanel({
  events,
  now,
  onPick,
  onClose,
  showCalendar = false,
  phone,
}: Omit<CourseSearchDialogProps, "open"> & { phone: boolean }) {
  const [query, setQuery] = useState("")
  const [examsOnly, setExamsOnly] = useState(false)
  const [active, setActive] = useState(0)
  const deferredQuery = useDeferredValue(query)
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`

  const filteredEvents = useMemo(
    () =>
      examsOnly
        ? events.filter((event) =>
            event.examResolution
              ? event.examResolution.isExam
              : event.type === "exam",
          )
        : events,
    [events, examsOnly],
  )
  const search = useMemo(
    () => createEventSearch(filteredEvents),
    [filteredEvents],
  )
  const results = useMemo(
    () => search(deferredQuery, now),
    [search, deferredQuery, now],
  )
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0))
  const hasQuery = deferredQuery.trim().length > 0

  useEffect(() => {
    document
      .getElementById(`${listboxId}-option-${activeIndex}`)
      ?.scrollIntoView?.({ block: "nearest" })
  }, [activeIndex, listboxId])

  const pick = (event: WorkspaceEvent | undefined) => {
    if (!event) return
    onClose()
    onPick(event)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const count = results.length
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault()
      setActive((activeIndex + 1) % count)
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault()
      setActive((activeIndex - 1 + count) % count)
    } else if (event.key === "Home" && count > 0 && event.ctrlKey) {
      event.preventDefault()
      setActive(0)
    } else if (event.key === "End" && count > 0 && event.ctrlKey) {
      event.preventDefault()
      setActive(count - 1)
    } else if (event.key === "Enter") {
      event.preventDefault()
      pick(results[activeIndex])
    } else if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key?.toLowerCase() === "k"
    ) {
      event.preventDefault()
      onClose()
    }
  }

  const status =
    results.length === 0
      ? hasQuery
        ? "Aucun cours trouvé"
        : "Aucun cours à venir"
      : hasQuery
        ? `${results.length} résultat${results.length > 1 ? "s" : ""}`
        : `${results.length} prochain${results.length > 1 ? "s" : ""} cours`

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        height: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          px: 4,
          borderBottom: "2px solid",
          borderColor: "divider",
          flexShrink: 0,
          // The field is the dialog's only control: its row shows the focus
          // instead of a ring drawn inside the input.
          "&:focus-within": { borderColor: "primary.main" },
          "& .MuiInputBase-root, & input": { outline: "none !important" },
        }}
      >
        <SearchRounded sx={{ color: "text.secondary" }} aria-hidden />
        <InputBase
          autoFocus
          fullWidth
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Cours, salle, enseignant…"
          inputProps={{
            role: "combobox",
            "aria-label": "Rechercher un cours",
            "aria-expanded": results.length > 0,
            "aria-controls": listboxId,
            "aria-autocomplete": "list",
            "aria-activedescendant":
              results.length > 0 ? optionId(activeIndex) : undefined,
            autoComplete: "off",
            spellCheck: false,
            enterKeyHint: "go",
            maxLength: 100,
          }}
          sx={{ py: 3, fontSize: "1rem", fontWeight: 500 }}
        />
        <Box
          component="button"
          type="button"
          aria-label="Fermer la recherche"
          onClick={onClose}
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              flexShrink: 0,
              cursor: "pointer",
              px: 1.5,
              py: 0.5,
              borderRadius: "6px",
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.sunken,
              color: palette.fg.muted,
              fontFamily: theme.typography.code.fontFamily,
              fontSize: "0.75rem",
              fontWeight: 600,
            }
          }}
        >
          {phone ? "Fermer" : "Échap"}
        </Box>
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: 4,
          pt: 3,
          pb: 1,
          flexShrink: 0,
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Typography variant="label" component="h2">
            {hasQuery
              ? "Résultats"
              : examsOnly
                ? "Prochains examens"
                : "Prochains cours"}
          </Typography>
          <Chip
            size="small"
            icon={<SchoolRounded sx={{ fontSize: 14 }} />}
            label="Examens"
            variant={examsOnly ? "filled" : "outlined"}
            color={examsOnly ? "primary" : "default"}
            aria-pressed={examsOnly}
            onClick={() => {
              setExamsOnly((value) => !value)
              setActive(0)
            }}
            sx={{ height: 22, fontSize: "0.7rem", fontWeight: 700 }}
          />
        </Stack>
        <Typography
          variant="caption"
          role="status"
          aria-live="polite"
          sx={{ color: "text.secondary" }}
        >
          {status}
        </Typography>
      </Box>

      {results.length === 0 ? (
        <Box
          sx={{ px: 4, py: 6, textAlign: "center", color: "text.secondary" }}
        >
          <Typography variant="body2">
            {hasQuery
              ? "Essayez un autre mot : le nom du cours, une salle ou un enseignant."
              : "Aucun cours à venir dans les calendriers affichés."}
          </Typography>
        </Box>
      ) : (
        <Box
          component="ul"
          role="listbox"
          id={listboxId}
          aria-label={hasQuery ? "Résultats de recherche" : "Prochains cours"}
          sx={{
            listStyle: "none",
            m: 0,
            px: 2,
            pb: 2,
            overflowY: "auto",
            flex: 1,
            minHeight: 0,
          }}
        >
          {results.map((event, index) => (
            <SearchResult
              key={event.key}
              id={optionId(index)}
              event={event}
              selected={index === activeIndex}
              showCalendar={showCalendar}
              onHover={() => setActive(index)}
              onPick={() => pick(event)}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1)

function SearchResult({
  id,
  event,
  selected,
  showCalendar,
  onHover,
  onPick,
}: {
  id: string
  event: WorkspaceEvent
  selected: boolean
  showCalendar: boolean
  onHover: () => void
  onPick: () => void
}) {
  const { start, end } = eventInterval(event)
  const when = `${capitalize(format(start, "EEE d MMM", { locale: fr }))} · ${
    event.allDay ? "Journée" : formatTimeRange(start, end)
  }`
  const details = [event.location, event.teachers.join(", ")].filter(Boolean)
  return (
    <Box
      component="li"
      id={id}
      role="option"
      aria-selected={selected}
      onMouseMove={selected ? undefined : onHover}
      onClick={onPick}
      style={eventColorVars(event.color)}
      sx={[
        eventVarsSx,
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "grid",
            gridTemplateColumns: "10px 1fr auto",
            columnGap: 3,
            alignItems: "center",
            px: 3,
            py: 2,
            borderRadius: `${theme.design.radius.md}px`,
            cursor: "pointer",
            "&[aria-selected='true']": { bgcolor: palette.bg.sunken },
            "& .tc-search-dot": {
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: "var(--ev-accent)",
            },
          }
        },
      ]}
    >
      <span className="tc-search-dot" aria-hidden />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 700,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            textDecoration: event.canceled ? "line-through" : undefined,
          }}
        >
          {event.title}
        </Typography>
        <Typography
          variant="caption"
          component="p"
          sx={{
            color: "text.secondary",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {when}
          {details.length > 0 && (
            <>
              {" · "}
              {event.location && (
                <PlaceOutlined
                  aria-hidden
                  sx={{ fontSize: 12, verticalAlign: "-2px", mr: 0.5 }}
                />
              )}
              {details.join(" · ")}
            </>
          )}
          {event.canceled && " · Annulé"}
        </Typography>
      </Box>
      {showCalendar ? (
        <Box
          component="span"
          style={eventColorVars(event.calendarColor)}
          sx={[
            eventVarsSx,
            {
              maxWidth: 140,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              px: 2,
              borderRadius: 999,
              fontSize: "0.6875rem",
              fontWeight: 700,
              lineHeight: "20px",
              color: "var(--ev-fg)",
              backgroundColor: "var(--ev-bg)",
              border: "1px solid var(--ev-border)",
            },
          ]}
        >
          {event.calendarName}
        </Box>
      ) : (
        <span />
      )}
    </Box>
  )
}
