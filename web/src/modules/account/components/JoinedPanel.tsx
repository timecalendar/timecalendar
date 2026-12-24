import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoinResult } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAccount } from "../data/accountContext"
import { ContentsLineUI } from "./ContentsLineUI"
import { DifferencesSheetUI } from "./DifferencesSheetUI"

/** The end of joining: what is here now, and which values were not kept. */
export function JoinedPanel({ result }: { result: JoinResult }) {
  const { t } = useTranslation("account")
  const { sheet } = useAccount()
  const [comparing, setComparing] = useState(false)
  const { contents, differences } = result
  const count = new Set(
    differences.map(({ kind, record }) => `${kind} ${record}`),
  ).size
  const what = differences.every(({ kind }) => kind === "subject")
    ? "joining.differentSubjects"
    : "joining.differentItems"
  return (
    <Stack spacing={4}>
      <Stack spacing={2}>
        <Typography>{t("joining.done")}</Typography>
        <ContentsLineUI contents={contents} />
      </Stack>
      {count > 0 && (
        <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
          <Typography>{t(what, { count })}</Typography>
          <AppButton variant="text" onClick={() => setComparing(true)}>
            {t("joining.compare")}
          </AppButton>
        </Stack>
      )}
      <AppButton onClick={sheet.close}>{t("joining.finish")}</AppButton>
      <DifferencesSheetUI
        open={comparing}
        differences={differences}
        onClose={() => setComparing(false)}
      />
    </Stack>
  )
}
