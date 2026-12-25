import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import type { DeleteAccount } from "../business/useDeleteAccount"
import { useAccount } from "../data/accountContext"

export type DeleteAccountQuestionProps = {
  deletion: DeleteAccount
  onClose: () => void
}

/** What is erased and what stays, then a step with Apple for who used it. */
export function DeleteAccountQuestion({
  deletion: { isRunning, problem, usesApple, erase },
  onClose,
}: DeleteAccountQuestionProps) {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  const [step, setStep] = useState<"question" | "apple">("question")
  const text = useRef<HTMLDivElement>(null)
  const needsApple = usesApple && session.arrival !== "appleConfirmed"

  // A second press of the same key must not skip the step and delete. And while
  // it runs no button can keep the focus, which must not leave the dialog.
  useEffect(() => {
    if (step === "apple" || isRunning) text.current?.focus()
  }, [step, isRunning])

  // The dialog cuts what is above its content: room for the focus frame.
  return (
    <Stack spacing={4} sx={{ pt: "4px" }}>
      <Stack ref={text} tabIndex={-1} spacing={2}>
        {step === "question" ? (
          <>
            <Typography>{t("delete.servers")}</Typography>
            <Typography>{t("delete.devices")}</Typography>
          </>
        ) : (
          <Typography>{t("delete.apple")}</Typography>
        )}
      </Stack>
      {problem && <Alert severity="error">{t(`delete.${problem}`)}</Alert>}
      <SheetAnswers
        cancel={
          <AppButton variant="text" disabled={isRunning} onClick={onClose}>
            {t("cancel")}
          </AppButton>
        }
      >
        {step === "apple" && (
          <AppButton href={session.appleHref} disabled={isRunning}>
            {t("signIn.with.apple")}
          </AppButton>
        )}
        {step === "question" && needsApple ? (
          <AppButton
            color="error"
            startIcon={<DeleteOutlineRounded />}
            onClick={() => setStep("apple")}
          >
            {t("delete.open")}
          </AppButton>
        ) : (
          <AppButton
            color="error"
            variant={step === "apple" ? "outlined" : "contained"}
            startIcon={<DeleteOutlineRounded />}
            loading={isRunning}
            onClick={erase}
          >
            {t(step === "apple" ? "delete.withoutApple" : "delete.open")}
          </AppButton>
        )}
      </SheetAnswers>
    </Stack>
  )
}
