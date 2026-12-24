import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"

/** What is erased and what stays, then a step with Apple for who used it. */
export function DeleteAccountQuestion({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("account")
  const { client, session, sheet } = useAccount()
  const { isRunning, run } = useAction()
  const [step, setStep] = useState<"question" | "apple">("question")
  const [hasFailed, setHasFailed] = useState(false)
  const appleStep = useRef<HTMLParagraphElement>(null)
  const usesApple = session.identity?.method === "apple"
  const needsApple = usesApple && session.arrival !== "appleConfirmed"

  // A second press of the same key must not skip the step and delete.
  useEffect(() => {
    if (step === "apple") appleStep.current?.focus()
  }, [step])

  const erase = () =>
    void run(async () => {
      setHasFailed(false)
      const answer = await session.deleteAccount().catch(() => null)
      if (!answer) {
        setHasFailed(true)
        return
      }
      sheet.end({ kind: "deleted", apple: usesApple ? answer.apple : null })
      await client.accountDeleted()
      await session.end()
    })

  return (
    <Stack spacing={4}>
      {step === "question" ? (
        <Stack spacing={2}>
          <Typography>{t("delete.servers")}</Typography>
          <Typography>{t("delete.devices")}</Typography>
        </Stack>
      ) : (
        <Typography ref={appleStep} tabIndex={-1} sx={{ outline: "none" }}>
          {t("delete.apple")}
        </Typography>
      )}
      {hasFailed && <Alert severity="error">{t("delete.failed")}</Alert>}
      <Stack spacing={2}>
        {step === "apple" && (
          <AppButton href={session.appleHref}>
            {t("signIn.with.apple")}
          </AppButton>
        )}
        {step === "question" && needsApple ? (
          <AppButton color="error" onClick={() => setStep("apple")}>
            {t("delete.open")}
          </AppButton>
        ) : (
          <AppButton
            color="error"
            variant={step === "apple" ? "outlined" : "contained"}
            loading={isRunning}
            onClick={erase}
          >
            {t(step === "apple" ? "delete.withoutApple" : "delete.open")}
          </AppButton>
        )}
        <AppButton variant="text" disabled={isRunning} onClick={onClose}>
          {t("cancel")}
        </AppButton>
      </Stack>
    </Stack>
  )
}
