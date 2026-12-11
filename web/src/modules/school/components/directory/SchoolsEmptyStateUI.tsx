import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import { EmptyState } from "@/design/components"

/** No school matches the search: offers to show them all again. */
export function SchoolsEmptyStateUI({ onReset }: { onReset: () => void }) {
  return (
    <Box role="status" aria-live="polite">
      <EmptyState
        icon={<SchoolRounded />}
        title="Aucun établissement trouvé"
        titleComponent="h3"
        description={
          <>
            Essayez de modifier votre recherche ou{" "}
            <Button
              variant="text"
              onClick={onReset}
              aria-label="Réinitialiser la recherche pour voir tous les établissements"
              sx={{
                minHeight: 0,
                p: 0,
                color: "accent.fg",
                verticalAlign: "baseline",
                "&:hover": {
                  backgroundColor: "transparent",
                  textDecoration: "underline",
                },
              }}
            >
              voir tous les établissements
            </Button>
          </>
        }
      />
    </Box>
  )
}
