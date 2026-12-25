import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import { cutTitle } from "../../business/longTitles"
import type { WorkspaceEvent } from "../../types"

/** The sheet's title: the course colour bar, its title and its feed title. */
export function EventDetailTitleUI({ event }: { event: WorkspaceEvent }) {
  const feedTitle = event.originalTitle && cutTitle(event.originalTitle)
  return (
    <Stack
      direction="row"
      spacing={3}
      useFlexGap
      sx={{ alignItems: "stretch" }}
    >
      <Box
        aria-hidden
        style={eventColorVars(event.color)}
        sx={[
          eventVarsSx,
          {
            width: 5,
            // In the middle of the column of the icons under it.
            marginInline: "7.5px",
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "var(--ev-accent)",
          },
        ]}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          variant="h3"
          sx={{
            display: "block",
            textDecoration: event.canceled ? "line-through" : undefined,
            overflowWrap: "anywhere",
          }}
        >
          {event.title}
        </Typography>
        {feedTitle && feedTitle !== event.title && (
          <Typography
            component="span"
            variant="caption"
            sx={{
              display: "block",
              color: "text.secondary",
              fontWeight: 500,
              mt: 0.5,
            }}
          >
            {feedTitle}
          </Typography>
        )}
      </Box>
    </Stack>
  )
}
