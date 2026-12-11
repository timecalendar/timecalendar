import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import { Trans, useTranslation } from "react-i18next"
import { EmptyState } from "@timecalendar/design/components"

/** No school matches the search: offers to show them all again. */
export function SchoolsEmptyStateUI({ onReset }: { onReset: () => void }) {
  const { t } = useTranslation("school")
  return (
    <Box role="status" aria-live="polite">
      <EmptyState
        icon={<SchoolRounded />}
        title={t("directory.empty.title")}
        titleComponent="h3"
        description={
          <Trans
            t={t}
            i18nKey="directory.empty.description"
            components={{
              reset: (
                <Button
                  variant="text"
                  onClick={onReset}
                  aria-label={t("directory.empty.resetLabel")}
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
                />
              ),
            }}
          />
        }
      />
    </Box>
  )
}
