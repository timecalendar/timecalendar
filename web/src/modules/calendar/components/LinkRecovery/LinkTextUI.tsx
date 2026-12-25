import Typography from "@mui/material/Typography"
import { Fragment } from "react"

/** A link in small, that only breaks after a slash. */
export function LinkTextUI({ children }: { children: string }) {
  return (
    <Typography
      sx={{
        fontFamily: '"DM Mono", monospace',
        fontSize: 14,
        lineHeight: 1.5,
        overflowWrap: "break-word",
      }}
    >
      {children.split(/(?<=\/)/u).map((part, index) => (
        // The parts never change place: they are one text.
        <Fragment key={index}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </Typography>
  )
}
