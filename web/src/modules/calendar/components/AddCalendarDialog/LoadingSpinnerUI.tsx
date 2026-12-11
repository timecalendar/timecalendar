import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"

/** A centred spinner for a tab that is loading. */
export function LoadingSpinnerUI({ label }: { label: string }) {
  return (
    <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
      <CircularProgress size={28} aria-label={label} />
    </Box>
  )
}
