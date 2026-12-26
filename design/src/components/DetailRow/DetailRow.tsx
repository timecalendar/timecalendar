import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

export type DetailRowProps = {
  icon: ReactNode
  /** What the icon stands next to: the first line of a text, or a small field. */
  alignTo?: "text" | "field"
  /** A line from the icon to the end of the content, which is all about one thing. */
  hasGuide?: boolean
  children: ReactNode
}

/** In the middle of a small field, which grows with the text. */
const BESIDE_FIELD = "calc((1.4375rem + 17px - 20px) / 2)"

/**
 * With a large text on a small phone, the fields need the room more than an icon
 * that says nothing: a date and its button are then whole.
 */
const IS_NARROW = "@container (max-width: calc(8rem + 64px))"

/**
 * One line of the details of a class or an event, or one group of its form: a
 * muted icon and its content.
 */
export const DetailRow = ({
  icon,
  alignTo = "text",
  hasGuide = false,
  children,
}: DetailRowProps) => (
  <Box sx={{ containerType: alignTo === "field" ? "inline-size" : undefined }}>
    <Stack
      direction="row"
      spacing={3}
      useFlexGap
      sx={{ alignItems: "flex-start" }}
    >
      <Box
        aria-hidden
        sx={{
          display: "flex",
          color: "text.secondary",
          pt: alignTo === "field" ? BESIDE_FIELD : "2px",
          "& > svg": { fontSize: 20 },
          ...(hasGuide && {
            alignSelf: "stretch",
            flexDirection: "column",
            alignItems: "center",
            "&::after": {
              content: '""',
              flex: 1,
              mt: 2,
              // A border, because the high contrast mode drops the grounds.
              borderInlineStart: "2px solid",
              borderColor: "border.strong",
            },
          }),
          ...(alignTo === "field" && { [IS_NARROW]: { display: "none" } }),
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Stack>
  </Box>
)
