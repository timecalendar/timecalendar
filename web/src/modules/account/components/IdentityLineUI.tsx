import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { ProviderIconUI } from "./ProviderIconUI"

export type IdentityLineUIProps = {
  identity: SignInIdentity
  /** What can be done about it, after the address. */
  action?: ReactNode
}

/** The mark of Google, then the address, under the title of a question. */
export function IdentityLineUI({
  identity: { method, address },
  action,
}: IdentityLineUIProps) {
  const { t } = useTranslation("account")
  return (
    <Stack
      direction="row"
      useFlexGap
      sx={{
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        columnGap: 2,
      }}
    >
      <Box
        role="img"
        aria-label={t("identity.signedIn", { method })}
        sx={{ display: "flex", "& > svg": { fontSize: 18 } }}
      >
        <ProviderIconUI method={method} />
      </Box>
      <Typography
        variant="body2"
        sx={{ minWidth: 0, overflowWrap: "anywhere", color: "text.secondary" }}
      >
        {address ?? t("identity.hidden")}
      </Typography>
      {action}
    </Stack>
  )
}
