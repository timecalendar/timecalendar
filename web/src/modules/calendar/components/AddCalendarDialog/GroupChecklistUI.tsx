import Box from "@mui/material/Box"
import List from "@mui/material/List"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type UIEvent,
} from "react"
import { useTranslation } from "react-i18next"
import type { FlatSchoolGroup } from "../../types"
import { GroupChecklistRowUI } from "./GroupChecklistRowUI"

export const GROUP_LIST_MAX_HEIGHT = 260
export const GROUP_ROW_HEIGHT = 52
const GROUP_OVERSCAN = 4
const VISIBLE_ROW_COUNT =
  Math.ceil(GROUP_LIST_MAX_HEIGHT / GROUP_ROW_HEIGHT) + 1

const listSx = {
  maxHeight: GROUP_LIST_MAX_HEIGHT,
  overflowY: "auto",
  mx: -2,
  py: 0,
} as const

export type GroupChecklistUIProps = {
  groups: readonly FlatSchoolGroup[]
  /** The values of the checked groups. */
  selected: readonly string[]
  onChange: (selected: string[]) => void
}

/** A virtualised checklist of groups, each with its full path when nested. */
export function GroupChecklistUI({
  groups,
  selected,
  onChange,
}: GroupChecklistUIProps) {
  const { t } = useTranslation("calendar")
  const listRef = useRef<HTMLUListElement>(null)
  const [scrollWindow, setScrollWindow] = useState<{
    groups: readonly FlatSchoolGroup[]
    firstIndex: number
  }>({ groups, firstIndex: 0 })

  const firstIndex =
    scrollWindow.groups === groups ? scrollWindow.firstIndex : 0

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0
  }, [groups])

  const checkedSet = useMemo(() => new Set(selected), [selected])
  const selectedRef = useRef(selected)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    selectedRef.current = selected
    onChangeRef.current = onChange
  })

  const handleToggle = useCallback((value: string) => {
    const current = selectedRef.current
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]
    onChangeRef.current(next)
  }, [])

  const handleScroll = useCallback(
    (event: UIEvent<HTMLUListElement>) => {
      const nextFirst = Math.floor(
        event.currentTarget.scrollTop / GROUP_ROW_HEIGHT,
      )
      setScrollWindow((prev) =>
        prev.groups === groups && prev.firstIndex === nextFirst
          ? prev
          : { groups, firstIndex: nextFirst },
      )
    },
    [groups],
  )

  const startIndex = Math.max(0, firstIndex - GROUP_OVERSCAN)
  const endIndex = Math.min(
    groups.length,
    firstIndex + VISIBLE_ROW_COUNT + GROUP_OVERSCAN,
  )
  const totalHeight = groups.length * GROUP_ROW_HEIGHT

  const visibleRows = []
  for (let index = startIndex; index < endIndex; index++) {
    const group = groups[index]!
    visibleRows.push(
      <GroupChecklistRowUI
        key={group.value}
        value={group.value}
        text={group.text}
        secondary={group.path !== group.text ? group.path : undefined}
        checked={checkedSet.has(group.value)}
        top={index * GROUP_ROW_HEIGHT}
        height={GROUP_ROW_HEIGHT}
        onToggle={handleToggle}
      />,
    )
  }

  return (
    <List
      ref={listRef}
      dense
      onScroll={handleScroll}
      sx={listSx}
      aria-label={t("addCalendar.groups.label")}
    >
      <Box sx={{ position: "relative", height: totalHeight }}>
        {visibleRows}
      </Box>
    </List>
  )
}
