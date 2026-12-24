import Box from "@mui/material/Box"
import MenuList from "@mui/material/MenuList"
import Paper from "@mui/material/Paper"
import Stack from "@mui/material/Stack"
import { REFUSED } from "@timecalendar/client-core/sync/testing"
import { useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { AccountProvider } from "../components/AccountProvider"
import * as screens from "../screens"
import type { FakeAccount } from "./fakeAccount"

export type AccountPlacesProps = {
  account: FakeAccount
  children?: ReactNode
}

/**
 * The places of the calendar that show the account, next to each other. The menu
 * opens the sheet, as in the calendar.
 */
export function AccountPlaces({ account, children }: AccountPlacesProps) {
  const { t } = useTranslation("calendar")
  const opened = useMemo(() => ({ account, screens }), [account])
  return (
    <AccountProvider opened={opened}>
      <Box component="main" tabIndex={-1} sx={{ minHeight: "100vh" }}>
        <screens.AccountNotice />
        <Stack spacing={4} sx={{ p: 4, maxWidth: 340 }}>
          <Paper variant="outlined">
            <MenuList>
              <screens.AccountMenuItem onSelect={() => undefined} />
            </MenuList>
          </Paper>
          <Box sx={{ typography: "caption", color: "text.secondary" }}>
            <screens.AccountStorageLine>
              {t("storage.browserOnly")}
            </screens.AccountStorageLine>
          </Box>
          <screens.AccountWelcomeLink />
          <screens.AccountItemNotice
            kind="personalEvent"
            id={REFUSED[0]!.record}
          />
          {children}
        </Stack>
      </Box>
    </AccountProvider>
  )
}
