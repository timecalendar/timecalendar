import AddRounded from "@mui/icons-material/AddRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import { useTranslation } from "react-i18next"

/** Adds an event of the student's own: an icon until the toolbar is wide. */
export function NewEventButtonUI({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation("calendar")
  const label = t("personalEvents.new")
  return (
    <>
      <Box sx={{ display: { xs: "inline-flex", lg: "none" } }}>
        <Tooltip title={label}>
          <IconButton
            aria-label={label}
            aria-haspopup="dialog"
            onClick={onClick}
          >
            <AddRounded />
          </IconButton>
        </Tooltip>
      </Box>
      <Button
        variant="contained"
        size="small"
        startIcon={<AddRounded />}
        aria-haspopup="dialog"
        onClick={onClick}
        sx={{
          display: { xs: "none", lg: "inline-flex" },
          flexShrink: 0,
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Button>
    </>
  )
}
