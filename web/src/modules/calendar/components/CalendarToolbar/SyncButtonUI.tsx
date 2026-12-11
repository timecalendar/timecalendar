import SyncRounded from "@mui/icons-material/SyncRounded"
import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import { useTranslation } from "react-i18next"
import { syncStatusLabel } from "./syncStatusLabel"
import type { ToolbarSyncState } from "./types"

/** Desktop sync status and refresh button; spins while syncing. */
export function SyncButtonUI({ sync }: { sync: ToolbarSyncState }) {
  const { t } = useTranslation("calendar")
  const label = syncStatusLabel(sync, t)
  return (
    <Tooltip title={label}>
      <IconButton
        aria-label={label}
        aria-disabled={sync.fetching}
        color={sync.error && !sync.fetching ? "error" : "default"}
        onClick={() => {
          if (!sync.fetching) sync.onRefresh()
        }}
        sx={{
          "@keyframes tcSpin": {
            to: { transform: "rotate(-360deg)" },
          },
          "& svg": sync.fetching
            ? { animation: "tcSpin 900ms linear infinite" }
            : {},
          "@media (prefers-reduced-motion: reduce)": {
            "& svg": { animation: "none" },
          },
        }}
      >
        <SyncRounded />
      </IconButton>
    </Tooltip>
  )
}
