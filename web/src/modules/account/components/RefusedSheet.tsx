import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { isTooLong } from "../business/refusedItems"
import { readRefused, useClientList } from "../business/useClientList"

export type RefusedSheetProps = { open: boolean; onClose: () => void }

/** The items the account refused, by name. */
export function RefusedSheet({ open, onClose }: RefusedSheetProps) {
  const { t } = useTranslation("account")
  const items = useClientList(readRefused)
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("state.itemsRefused", { count: items.length })}
      width={420}
    >
      <Stack component="ul" spacing={3} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {items.map((item) => (
          <li key={`${item.kind} ${item.record}`}>
            <Typography
              component="h3"
              variant="label"
              sx={{ overflowWrap: "anywhere" }}
            >
              {item.name}
            </Typography>
            {isTooLong(item) && <Typography>{t("tooLong.hint")}</Typography>}
          </li>
        ))}
      </Stack>
    </ResponsiveSheet>
  )
}
