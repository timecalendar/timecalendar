import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

export type RowItemProps = {
  icon: ReactNode
  title: ReactNode
  /** Quiet lines under the title. */
  hint?: ReactNode
  /** Makes the whole row a button. No arrow: it acts here, it opens no page. */
  onClick?: () => void
  /** Makes the whole row a link. */
  href?: string
  /** The row shows more under itself, or hides it. */
  expanded?: boolean
}

/** A muted icon, a title, and at most a few words under it. */
export const RowItem = ({
  icon,
  title,
  hint,
  onClick,
  href,
  expanded,
}: RowItemProps) => {
  const isPressable = Boolean(onClick ?? href)
  const row = (
    <>
      <Box
        aria-hidden
        sx={{
          display: "flex",
          justifyContent: "center",
          width: 24,
          flexShrink: 0,
          color: "text.secondary",
          "& > svg": { fontSize: 22 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        <Typography component="div" sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        {hint && (
          <Typography
            component="div"
            variant="body2"
            sx={{ color: "text.secondary" }}
          >
            {hint}
          </Typography>
        )}
      </Box>
      {(href ?? expanded) !== undefined && (
        <ChevronRightRounded
          aria-hidden
          fontSize="small"
          sx={{
            color: "text.secondary",
            transform:
              expanded === undefined
                ? undefined
                : `rotate(${expanded ? -90 : 90}deg)`,
          }}
        />
      )}
    </>
  )
  const layout = {
    display: "flex",
    alignItems: "center",
    gap: 3,
    width: "100%",
    minHeight: 48,
    px: 4,
    py: 2.5,
    textAlign: "start",
  } as const
  return (
    <li>
      {isPressable ? (
        <ButtonBase
          onClick={onClick}
          aria-expanded={expanded}
          {...(href && { href })}
          sx={{
            ...layout,
            "&:hover": { bgcolor: "action.hover" },
            // The card would cut a ring around the row.
            "&.Mui-focusVisible": { outlineOffset: "-3px" },
          }}
        >
          {row}
        </ButtonBase>
      ) : (
        <Box sx={layout}>{row}</Box>
      )}
    </li>
  )
}
