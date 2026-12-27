import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ProviderButton,
  SheetAnswers,
} from "@timecalendar/design/components"
import type { DeleteAccount } from "../business/useDeleteAccount"
import { useAccount } from "../data/accountContext"
import { IdentityLineUI } from "./IdentityLineUI"
import { WhatIsDeletedUI } from "./WhatIsDeletedUI"

export type DeleteAccountQuestionProps = {
  deletion: DeleteAccount
  onClose: () => void
}

/** What is erased and what stays, then a step with Apple for who used it. */
export function DeleteAccountQuestion({
  deletion: { isRunning, problem, usesApple, erase },
  onClose,
}: DeleteAccountQuestionProps) {
  const { t } = useTranslation(["account", "accountDeletion"])
  const { session } = useAccount()
  const [step, setStep] = useState<"question" | "apple">(
    problem === "otherPerson" ? "apple" : "question",
  )
  const text = useRef<HTMLDivElement>(null)
  const isConfirmed = session.arrival === "appleConfirmed"
  const needsApple = usesApple && !isConfirmed

  // A second press of the same key must not skip the step and delete. And while
  // it runs no button can keep the focus, which must not leave the dialog.
  useEffect(() => {
    if (step === "apple" || isRunning) text.current?.focus()
  }, [step, isRunning])

  // The dialog cuts what is above its content: room for the focus frame.
  return (
    <Stack spacing={4} sx={{ pt: "4px" }}>
      {isConfirmed && !problem && !isRunning && (
        <Alert role="status" severity="success">
          {t("dialog.appleConfirmed", { ns: "accountDeletion" })}
        </Alert>
      )}
      <Stack ref={text} tabIndex={-1} spacing={2}>
        {step === "question" ? (
          <>
            {session.identity && <IdentityLineUI identity={session.identity} />}
            <WhatIsDeletedUI />
            <Typography
              variant="body2"
              sx={{ color: "text.secondary", textAlign: "center" }}
            >
              {t("delete.final")}
            </Typography>
          </>
        ) : (
          <Typography sx={{ color: "text.secondary", textAlign: "center" }}>
            {t("delete.apple")}
          </Typography>
        )}
      </Stack>
      {problem && (
        <Alert severity="error">
          {problem === "otherPerson"
            ? t("notice.otherPerson", { ns: "accountDeletion" })
            : t(`delete.${problem}`)}
        </Alert>
      )}
      <SheetAnswers
        stacked
        cancel={
          <AppButton variant="text" disabled={isRunning} onClick={onClose}>
            {t("cancel")}
          </AppButton>
        }
      >
        {step === "apple" && (
          <ProviderButton
            provider="apple"
            href={session.appleHref}
            disabled={isRunning}
          >
            {t("signIn.with.apple")}
          </ProviderButton>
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
