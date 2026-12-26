import Box from "@mui/material/Box"
import type { SxProps, Theme } from "@mui/material/styles"
import TextField from "@mui/material/TextField"
import { useId, useState, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { writtenDate } from "./writtenDate"

export type DateFieldProps = {
  label: string
  /** "2026-10-15", or empty while it is incomplete. */
  value: string
  onChange: (value: string) => void
  /** Its whole name, where the label is short: "Date de début" for "Date". */
  "aria-label"?: string
  "aria-describedby"?: string | undefined
  error?: boolean
  required?: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Of the field in its row. */
  sx?: Exclude<SxProps<Theme>, readonly unknown[]>
}

const WRITTEN = "written-date"

/** The longest date, "sam. 30 sept. 2028", between the edge and the icon. */
const HAS_ROOM = "@container (min-width: calc(10.5rem + 32px))"

/** The digits of a date and the icon need as much, between the edges. */
const IS_NARROW = "@container (max-width: calc(8rem + 32px))"

/** The date in words takes the place of the digits. */
const inWords = {
  "& input": { WebkitTextFillColor: "transparent" },
  [`& .${WRITTEN}`]: { visibility: "visible" },
}

/**
 * The date field of the browser, with its typing, its picker and its own order of
 * day and month. It cannot say the day of the week, so the date is written over
 * its digits while nobody types in it. A finger opens the picker and types
 * nothing: there the words stay, unless a keyboard is used. The key that brings
 * the focus is released in the field.
 */
export const DateField = ({
  label,
  value,
  onChange,
  "aria-label": name,
  "aria-describedby": describedBy,
  error = false,
  required = false,
  inputRef,
  sx,
}: DateFieldProps) => {
  const { i18n } = useTranslation("design")
  const [usesKeyboard, setUsesKeyboard] = useState(false)
  const writtenId = useId()
  const written = writtenDate(value, i18n.language)

  return (
    <Box
      onKeyDown={() => setUsesKeyboard(true)}
      onKeyUp={() => setUsesKeyboard(true)}
      onBlur={() => setUsesKeyboard(false)}
      sx={[
        {
          position: "relative",
          minWidth: 0,
          containerType: "inline-size",
          // The digits need the room more: the keyboard and a finger still open
          // the picker. A cut year reads as another one.
          [IS_NARROW]: {
            "& input::-webkit-calendar-picker-indicator": { display: "none" },
            // Firefox has no name for its icon: it goes past the edge, by the
            // padding that the width of the input does not count.
            "@supports (-moz-appearance: none)": {
              "& input": {
                flexShrink: 0,
                clipPath: "inset(0 42px 0 0)",
              },
            },
          },
        },
        // The high contrast mode paints the digits again, over the words.
        written !== null && {
          "@media (forced-colors: none)": {
            [HAS_ROOM]: {
              "&:not(:focus-within)": inWords,
              ...(!usesKeyboard && { "@media (pointer: coarse)": inWords }),
            },
          },
        },
        sx ?? {},
      ]}
    >
      <TextField
        type="date"
        size="small"
        fullWidth
        autoComplete="off"
        label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputRef={inputRef}
        error={error}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: {
            required,
            max: "9999-12-31",
            "aria-label": name,
            "aria-describedby":
              [describedBy, written && writtenId].filter(Boolean).join(" ") ||
              undefined,
          },
        }}
      />
      {written !== null && (
        <Box
          id={writtenId}
          className={WRITTEN}
          // Read with the field, not on its own.
          aria-hidden
          sx={{
            position: "absolute",
            insetBlock: 0,
            insetInlineStart: 14,
            display: "flex",
            alignItems: "center",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            visibility: "hidden",
          }}
        >
          {written}
        </Box>
      )}
    </Box>
  )
}
