import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded"
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardRounded"
import IconButton from "@mui/material/IconButton"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { shortText } from "./shortText"

export type TaskMoveButtonsUIProps = {
  text: string
  /** The place in the list, from 0. */
  rank: number
  count: number
  onMove: (direction: "down" | "up") => void
}

/** Moves a task one place up or down. A list of one task needs none. */
export function TaskMoveButtonsUI({
  text,
  rank,
  count,
  onMove,
}: TaskMoveButtonsUIProps) {
  const { t } = useTranslation("calendar")
  const upRef = useRef<HTMLButtonElement>(null)
  const downRef = useRef<HTMLButtonElement>(null)
  const moved = useRef<"down" | "up" | null>(null)

  // Moving a row takes the focus away, and the button is off at each end.
  useEffect(() => {
    const [up, down] = [upRef.current, downRef.current]
    const [wanted, other] = moved.current === "up" ? [up, down] : [down, up]
    const focused = document.activeElement
    // The student may be somewhere else already.
    const isLost =
      focused === document.body || focused === up || focused === down
    if (moved.current && isLost) (wanted?.disabled ? other : wanted)?.focus()
    moved.current = null
  }, [rank])

  if (count < 2) return null
  const name = shortText(text)
  const move = (direction: "down" | "up") => {
    moved.current = direction
    onMove(direction)
  }
  return (
    <>
      <IconButton
        ref={upRef}
        size="small"
        disabled={rank === 0}
        aria-label={t("tasks.moveUp", { text: name })}
        onClick={() => move("up")}
      >
        <ArrowUpwardRounded fontSize="small" />
      </IconButton>
      <IconButton
        ref={downRef}
        size="small"
        disabled={rank === count - 1}
        aria-label={t("tasks.moveDown", { text: name })}
        onClick={() => move("down")}
      >
        <ArrowDownwardRounded fontSize="small" />
      </IconButton>
    </>
  )
}
