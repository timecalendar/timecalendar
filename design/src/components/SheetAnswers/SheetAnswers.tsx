import Stack from "@mui/material/Stack"
import { Children, Fragment, type ReactNode } from "react"

export type SheetAnswersProps = {
  /** The button that changes nothing. */
  cancel: ReactNode
  /** One button that acts, or several with the main one first. */
  children: ReactNode
  /** One under the other, also for one action: under a centred question. */
  stacked?: boolean
}

/**
 * The answers to a question. One action: a row, cancel then the action on the
 * right, or over cancel when their labels do not fit. Several actions: a column,
 * cancel last.
 */
export const SheetAnswers = ({
  cancel,
  children,
  stacked = false,
}: SheetAnswersProps) => {
  const actions = Children.toArray(children)
  const isRow = !stacked && actions.length < 2
  // Keyed: a button that keeps the focus keeps it when the others change.
  const last = <Fragment key="cancel">{cancel}</Fragment>
  return (
    <Stack
      sx={{
        width: "100%",
        gap: 2,
        ...(isRow && {
          flexDirection: "row",
          flexWrap: "wrap-reverse",
          justifyContent: "flex-end",
          "& > *": { flexShrink: 0, maxWidth: "100%" },
        }),
      }}
    >
      {isRow ? [last, ...actions] : [...actions, last]}
    </Stack>
  )
}
