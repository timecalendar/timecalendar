import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import {
  isHiddenAddress,
  signInAddress,
  type DeletionLanguage,
} from "../constants"

export type DeletionStep = "confirm" | "apple"
export type DeletionProblem = "failed" | "otherPerson"

export type DeletionDialogUIProps = {
  lang: DeletionLanguage
  /** Whose account it is, for the step with Apple. */
  session: string
  /** Whose account it is, for the student to read. */
  address: string | null
  isOpen: boolean
  step: DeletionStep
  isAppleConfirmed: boolean
  isDeleting: boolean
  problem: DeletionProblem | null
  onCancel: () => void
  /** The first step is accepted. */
  onConfirm: () => void
  onSkipApple: () => void
}

/** Asks before deleting, then offers the confirmation with Apple. */
export function DeletionDialogUI({
  lang,
  session,
  address,
  isOpen,
  step,
  isAppleConfirmed,
  isDeleting,
  problem,
  onCancel,
  onConfirm,
  onSkipApple,
}: DeletionDialogUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  const isApple = step === "apple"
  const text = useRef<HTMLParagraphElement>(null)

  // Both steps have their red button in the same place: a key held down on the
  // first one must not press the second one.
  useEffect(() => {
    if (isApple) text.current?.focus()
  }, [isApple])

  return (
    <ResponsiveSheet
      open={isOpen}
      onClose={onCancel}
      dismissDisabled={isDeleting}
      closeLabel={t("dialog.close")}
      title={
        <span lang={lang}>
          {t(isApple ? "dialog.appleTitle" : "dialog.title")}
        </span>
      }
      actions={
        <Box lang={lang} sx={{ width: "100%" }}>
          <SheetAnswers
            cancel={
              <AppButton
                variant="text"
                onClick={onCancel}
                disabled={isDeleting}
              >
                {t("dialog.cancel")}
              </AppButton>
            }
          >
            {isApple && (
              <AppButton
                href={signInAddress(lang, session)}
                disabled={isDeleting}
              >
                {t("dialog.appleContinue")}
              </AppButton>
            )}
            <AppButton
              color="error"
              variant={isApple ? "outlined" : "contained"}
              startIcon={<DeleteOutlineRounded />}
              onClick={isApple ? onSkipApple : onConfirm}
              loading={isDeleting}
            >
              {t(isApple ? "dialog.appleSkip" : "dialog.confirm")}
            </AppButton>
          </SheetAnswers>
        </Box>
      }
    >
      <Stack lang={lang} spacing={4}>
        {problem && (
          <Alert severity="error">
            {t(problem === "failed" ? "result.failed" : "notice.otherPerson")}
          </Alert>
        )}
        {!isApple && isAppleConfirmed && !problem && (
          <Alert severity="info">{t("dialog.appleConfirmed")}</Alert>
        )}
        {address && (
          <Typography sx={{ overflowWrap: "anywhere" }}>
            {isHiddenAddress(address)
              ? t("dialog.accountWithApple")
              : t("dialog.account", { address })}
          </Typography>
        )}
        <Typography
          ref={text}
          tabIndex={-1}
          sx={{ color: "text.secondary", outline: "none" }}
        >
          {t(isApple ? "dialog.appleBody" : "dialog.body")}
        </Typography>
      </Stack>
    </ResponsiveSheet>
  )
}
