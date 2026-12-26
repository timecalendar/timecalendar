import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useRepeatWords } from "@/modules/calendar/business/useRepeatWords"
import { useAction } from "../business/useAction"
import { readOffer } from "../business/unsentItems"
import { readOffers, useClientList } from "../business/useClientList"
import { useAccount } from "../data/accountContext"

/**
 * Texts that a deletion threw away. They stay here once their line is closed. One
 * event can have two lines, which only their texts tell apart.
 */
export function OfferedTexts() {
  const { t, i18n } = useTranslation("account")
  const { client } = useAccount()
  const { isRunning, run } = useAction()
  const offers = useClientList(readOffers)
  const repeatWords = useRepeatWords()
  if (offers.length === 0) return null
  return (
    <Stack component="ul" spacing={3} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {offers.map((offer) => {
        const { kind, record, name, deletedHere } = offer
        const { text } = readOffer(offer, {
          repeatWords,
          language: i18n.language,
        })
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
            {text && (
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  overflowWrap: "anywhere",
                  whiteSpace: "pre-line",
                }}
              >
                {text}
              </Typography>
            )}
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
