import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"

const PageCircularProgress = () => (
  <Box
    role="status"
    aria-live="polite"
    sx={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "100vh",
    }}
  >
    <CircularProgress size={36} aria-label="Chargement" />
  </Box>
)

export default PageCircularProgress
