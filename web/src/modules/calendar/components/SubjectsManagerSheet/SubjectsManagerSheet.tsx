import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  type RefObject,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import type { DistinctSubject } from "../../business/subjectOverrides"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions } from "../../store/calendarStore"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { SubjectRowUI } from "./SubjectRowUI"

export type SubjectsManagerSheetProps = {
  open: boolean
  subjects: readonly DistinctSubject[]
  onSelectSubject: (subject: DistinctSubject) => void
  onClose: () => void
}

const VIRTUALIZE_THRESHOLD = 30
const ROW_STEP_PX = 68
const DEFAULT_VIEWPORT_PX = 560
const OVERSCAN_ROWS = 5

function useVirtualizedSlice(
  enabled: boolean,
  total: number,
  scrollEl: HTMLElement | null,
  listRef: RefObject<HTMLDivElement | null>,
  resetKey: string,
) {
  const [scrollWindow, setScrollWindow] = useState({
    top: 0,
    height: DEFAULT_VIEWPORT_PX,
  })

  useEffect(() => {
    if (!enabled || !scrollEl) return
    let raf = 0
    const measure = () => {
      raf = 0
      const list = listRef.current
      const listOffset = list
        ? list.getBoundingClientRect().top -
          scrollEl.getBoundingClientRect().top +
          scrollEl.scrollTop
        : 0
      const nextTop = Math.max(0, scrollEl.scrollTop - listOffset)
      const nextHeight = scrollEl.clientHeight || DEFAULT_VIEWPORT_PX
      setScrollWindow((prev) =>
        Math.abs(prev.top - nextTop) < ROW_STEP_PX / 2 &&
        prev.height === nextHeight
          ? prev
          : { top: nextTop, height: nextHeight },
      )
    }
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(measure)
    }
    measure()
    scrollEl.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule, { passive: true })
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
      scrollEl.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [enabled, scrollEl, listRef])

  useEffect(() => {
    if (scrollEl && typeof scrollEl.scrollTo === "function") {
      scrollEl.scrollTo({ top: 0 })
    }
  }, [resetKey, scrollEl])

  if (!enabled) {
    return { startIndex: 0, endIndex: total, topSpacer: 0, bottomSpacer: 0 }
  }
  const startIndex = Math.max(
    0,
    Math.floor(scrollWindow.top / ROW_STEP_PX) - OVERSCAN_ROWS,
  )
  const visibleCount = Math.ceil(scrollWindow.height / ROW_STEP_PX)
  const endIndex = Math.min(
    total,
    startIndex + visibleCount + OVERSCAN_ROWS * 2,
  )
  return {
    startIndex,
    endIndex,
    topSpacer: startIndex * ROW_STEP_PX,
    bottomSpacer: (total - endIndex) * ROW_STEP_PX,
  }
}

/** Active subjects catalog: rename, recolor, add emojis, or reset all. */
export function SubjectsManagerSheet({
  open,
  subjects,
  onSelectSubject,
  onClose,
}: SubjectsManagerSheetProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const customizedCount = useMemo(
    () => (open ? subjects.filter((s) => s.isCustomized).length : 0),
    [open, subjects],
  )

  const indexed = useMemo(
    () =>
      open
        ? subjects.map((subject) => ({
            subject,
            displayLower: subject.displayTitle.toLocaleLowerCase("fr"),
            rawLower: subject.rawTitle.toLocaleLowerCase("fr"),
          }))
        : [],
    [open, subjects],
  )

  const filtered = useMemo(() => {
    if (!open) return []
    const q = deferredQuery.trim().toLocaleLowerCase("fr")
    if (!q) return subjects
    const matches: DistinctSubject[] = []
    for (let i = 0; i < indexed.length; i += 1) {
      const entry = indexed[i]!
      if (entry.displayLower.includes(q) || entry.rawLower.includes(q)) {
        matches.push(entry.subject)
      }
    }
    return matches
  }, [open, subjects, indexed, deferredQuery])

  const virtualize = open && filtered.length > VIRTUALIZE_THRESHOLD
  const { startIndex, endIndex, topSpacer, bottomSpacer } = useVirtualizedSlice(
    virtualize,
    filtered.length,
    scrollEl,
    listRef,
    open ? deferredQuery : "",
  )
  const visibleSubjects = virtualize
    ? filtered.slice(startIndex, endIndex)
    : filtered

  const resetAll = async () => {
    const saved = await workspaceActions.resetAllSubjects()
    if (!saved) return
    toast(savedMessage(t("subjects.manager.resetDone")), {
      action: {
        label: t("subjects.manager.undo"),
        onClick: () => void saved.undo(),
      },
    })
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      scrollRef={setScrollEl}
      width={500}
      title={t("subjects.manager.title")}
      actions={
        customizedCount > 0 ? (
          <AppButton
            variant="text"
            color="error"
            size="small"
            startIcon={<RestartAltRounded />}
            onClick={() => void resetAll()}
          >
            {t("subjects.manager.resetAll")}
          </AppButton>
        ) : undefined
      }
    >
      {open && (
        <Stack spacing={3} sx={{ pb: 2 }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {t("subjects.manager.intro")}
          </Typography>

          {subjects.length > 5 && (
            <CalendarTextFieldUI
              size="small"
              fullWidth
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("subjects.manager.filter")}
              slotProps={{
                htmlInput: { "aria-label": t("subjects.manager.filterLabel") },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded sx={{ fontSize: 18 }} />
                    </InputAdornment>
                  ),
                },
              }}
            />
          )}

          {filtered.length === 0 ? (
            <Typography
              variant="body2"
              sx={{ color: "text.secondary", textAlign: "center", py: 4 }}
            >
              {subjects.length === 0
                ? t("subjects.manager.empty")
                : t("subjects.manager.noMatch")}
            </Typography>
          ) : (
            <Box ref={listRef} sx={{ overflowAnchor: "none" }}>
              {topSpacer > 0 && <Box aria-hidden sx={{ height: topSpacer }} />}
              <Stack spacing={1.5}>
                {visibleSubjects.map((subject) => (
                  <SubjectRowUI
                    key={subject.key}
                    subject={subject}
                    onSelect={onSelectSubject}
                  />
                ))}
              </Stack>
              {bottomSpacer > 0 && (
                <Box aria-hidden sx={{ height: bottomSpacer }} />
              )}
            </Box>
          )}
        </Stack>
      )}
    </ResponsiveSheet>
  )
}
