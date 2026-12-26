import CheckRounded from "@mui/icons-material/CheckRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import type { RepeatOption } from "./useRepeatOptions"

const MARK = {
  flexShrink: 0,
  width: "1.25rem",
  ml: 2,
  display: "flex",
  "& > svg": { fontSize: "1.25rem" },
} as const

export type RepeatOptionUIProps = { option: RepeatOption; isPicked: boolean }

/** A line of "Répéter": its rule, then what it means for this event. */
export function RepeatOptionUI({
  option: { value, label, meaning },
  isPicked,
}: RepeatOptionUIProps) {
  return (
    <>
      <Box component="span" sx={isPicked ? { fontWeight: 600 } : undefined}>
        {label}
      </Box>{" "}
      <Box
        component="span"
        // A picked line is on a tint, where a grey is hard to read.
        sx={{
          ml: "auto",
          pl: 4,
          textAlign: "end",
          color: isPicked ? "text.primary" : "text.secondary",
        }}
      >
        {meaning}
      </Box>
      <Box
        component="span"
        aria-hidden
        sx={{ ...MARK, color: isPicked ? "text.primary" : "text.secondary" }}
      >
        {isPicked ? (
          <CheckRounded />
        ) : (
          value === "custom" && <ChevronRightRounded />
        )}
      </Box>
    </>
  )
}
