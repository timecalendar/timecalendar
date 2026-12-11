import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"

export type ToolbarNavigationUIProps = {
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}

/** Desktop period navigation: previous, today, next. */
export function ToolbarNavigationUI({
  onPrevious,
  onNext,
  onToday,
}: ToolbarNavigationUIProps) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <Tooltip title="Période précédente (←)">
        <IconButton aria-label="Période précédente" onClick={onPrevious}>
          <ChevronLeftRounded />
        </IconButton>
      </Tooltip>
      <Button variant="outlined" size="small" onClick={onToday}>
        Aujourd’hui
      </Button>
      <Tooltip title="Période suivante (→)">
        <IconButton aria-label="Période suivante" onClick={onNext}>
          <ChevronRightRounded />
        </IconButton>
      </Tooltip>
    </Stack>
  )
}
