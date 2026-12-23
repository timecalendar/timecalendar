import { keyframes } from "@mui/material/styles"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import CircularProgress from "@mui/material/CircularProgress"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

const appear = keyframes({ to: { opacity: 1 } })

export type WorkspaceLoadingUIProps = {
  /** It takes too long: says so and offers to reload. */
  slow: boolean
  onReload: () => void
}

/**
 * While the saved timetable is read. That takes an instant: the spinner only
 * shows when it does not, so that it never flashes.
 */
export function WorkspaceLoadingUI({
  slow,
  onReload,
}: WorkspaceLoadingUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      component="main"
      sx={{
        flex: 1,
        display: "grid",
        placeItems: "center",
        opacity: 0,
        animation: `${appear} 200ms ease 400ms forwards`,
      }}
    >
      <Stack
        spacing={2}
        sx={{ alignItems: "center", px: 3, textAlign: "center" }}
      >
        <Box role="status">
          <CircularProgress size={28} aria-label={t("storage.loading")} />
          {slow && (
            <Typography sx={{ mt: 2 }}>{t("storage.slowLoading")}</Typography>
          )}
        </Box>
        {slow && (
          <Button variant="outlined" onClick={onReload}>
            {t("storage.reload")}
          </Button>
        )}
      </Stack>
    </Box>
  )
}
