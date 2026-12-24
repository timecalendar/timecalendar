import Alert from "@mui/material/Alert"
import Button from "@mui/material/Button"
import { useTranslation } from "react-i18next"
import { deletedElsewhereKey } from "../business/deletedElsewhere"
import { useAction } from "../business/useAction"
import { readOffers, useClientList } from "../business/useClientList"
import { useAccount } from "../data/accountContext"

/** The button that had the focus leaves with its line. */
const focusCalendar = () => document.querySelector<HTMLElement>("main")?.focus()

/** One line above the calendar, until the student closes it or uses it. */
export function AccountNotice() {
  const { t } = useTranslation("account")
  const { state, client, sheet } = useAccount()
  const { isRunning, run } = useAction()
  const offer = useClientList(readOffers).find(({ closed }) => !closed)
  const end = (action: () => Promise<void>) => () =>
    void run(async () => {
      await action()
      focusCalendar()
    })

  if (state.status === "accountDeleted")
    // The sheet says it too, and says more when it was deleted from here.
    return sheet.isOpen ? null : (
      <Alert
        severity="info"
        sx={{ flexShrink: 0, borderRadius: 0 }}
        closeText={t("offer.close")}
        onClose={end(client.closeAccountDeleted)}
      >
        {t(deletedElsewhereKey(state))}
      </Alert>
    )
  if (!offer) return null

  const { kind, record, name, deletedHere } = offer
  return (
    <Alert
      severity="info"
      sx={{
        flexShrink: 0,
        borderRadius: 0,
        "& .MuiAlert-message": { overflowWrap: "anywhere" },
      }}
      action={
        <>
          <Button
            color="inherit"
            size="small"
            disabled={isRunning}
            onClick={end(() => client.restoreOffer({ kind, record }))}
          >
            {t("offer.restore")}
          </Button>
          <Button
            color="inherit"
            size="small"
            disabled={isRunning}
            onClick={end(() => client.closeOffer({ kind, record }))}
          >
            {t("offer.close")}
          </Button>
        </>
      }
    >
      {t(deletedHere ? "offer.deletedHere" : "offer.deletedElsewhere", {
        name,
      })}
    </Alert>
  )
}
