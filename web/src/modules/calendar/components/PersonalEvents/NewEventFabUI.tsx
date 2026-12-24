import AddRounded from "@mui/icons-material/AddRounded"
import Fab from "@mui/material/Fab"
import { useTranslation } from "react-i18next"
import { useSonner } from "sonner"

/** "New event" on phones, whose toolbar has no room left for it. */
export function NewEventFabUI({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation("calendar")
  const { toasts } = useSonner()
  return (
    <Fab
      color="primary"
      aria-label={t("personalEvents.new")}
      aria-haspopup="dialog"
      onClick={onClick}
      sx={{
        position: "absolute",
        right: 16,
        bottom: 16,
        zIndex: 5,
        // Above a message, which would cover it.
        transform: toasts.length > 0 ? "translateY(-80px)" : "none",
        transition: "transform 200ms",
      }}
    >
      <AddRounded />
    </Fab>
  )
}
