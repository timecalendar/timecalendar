import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAction } from "../business/useAction"
import { readOffers, useClientList } from "../business/useClientList"
import { useAccount } from "../data/accountContext"

/** Texts that a deletion threw away. They stay here once their line is closed. */
export function OfferedTexts() {
  const { t } = useTranslation("account")
  const { client } = useAccount()
  const { isRunning, run } = useAction()
  const offers = useClientList(readOffers)
  if (offers.length === 0) return null
  return (
    <Stack component="ul" spacing={3} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {offers.map((offer) => {
        const { kind, record, name, deletedHere } = offer
        return (
          <Stack
            component="li"
            key={`${kind} ${record}`}
            spacing={1}
            sx={{ alignItems: "flex-start" }}
          >
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {t(deletedHere ? "offer.deletedHere" : "offer.deletedElsewhere", {
                name,
              })}
            </Typography>
            <AppButton
              variant="text"
              disabled={isRunning}
              onClick={() =>
                void run(() => client.restoreOffer({ kind, record }))
              }
            >
              {t("offer.restore")}
            </AppButton>
          </Stack>
        )
      })}
    </Stack>
  )
}
