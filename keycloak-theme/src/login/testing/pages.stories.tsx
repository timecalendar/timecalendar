import type { Meta, StoryObj } from "@storybook/react-vite"
import { PagePreview } from "./PagePreview"

const meta = {
  title: "Sign-in pages",
  component: PagePreview,
  // French texts load after the first render: without this wait, the
  // accessibility check would look at an empty page.
  play: async ({ canvas }) => {
    await canvas.findByRole("heading", { level: 1 })
  },
} satisfies Meta<typeof PagePreview>

export default meta

type Story = StoryObj<typeof meta>

export const SignInFr: Story = { args: { state: "signIn", language: "fr" } }
export const SignInEn: Story = { args: { state: "signIn", language: "en" } }

export const SignInRefusedFr: Story = {
  args: { state: "signInRefused", language: "fr" },
}
export const SignInRefusedEn: Story = {
  args: { state: "signInRefused", language: "en" },
}

export const SignInLockedFr: Story = {
  args: { state: "signInLocked", language: "fr" },
}
export const SignInLockedEn: Story = {
  args: { state: "signInLocked", language: "en" },
}

export const SignInTooLateFr: Story = {
  args: { state: "signInTooLate", language: "fr" },
}
export const SignInTooLateEn: Story = {
  args: { state: "signInTooLate", language: "en" },
}

export const SignInAfterEmailFr: Story = {
  args: { state: "signInAfterEmail", language: "fr" },
}
export const SignInAfterEmailEn: Story = {
  args: { state: "signInAfterEmail", language: "en" },
}

export const SignInAfterResetFr: Story = {
  args: { state: "signInAfterReset", language: "fr" },
}
export const SignInAfterResetEn: Story = {
  args: { state: "signInAfterReset", language: "en" },
}

export const SignInAgainFr: Story = {
  args: { state: "signInAgain", language: "fr" },
}
export const SignInAgainEn: Story = {
  args: { state: "signInAgain", language: "en" },
}

export const SignInAgainWithoutPasswordFr: Story = {
  args: { state: "signInAgainWithoutPassword", language: "fr" },
}
export const SignInAgainWithoutPasswordEn: Story = {
  args: { state: "signInAgainWithoutPassword", language: "en" },
}

export const LinkWithPasswordFr: Story = {
  args: { state: "linkWithPassword", language: "fr" },
}
export const LinkWithPasswordEn: Story = {
  args: { state: "linkWithPassword", language: "en" },
}

export const RegisterFr: Story = { args: { state: "register", language: "fr" } }
export const RegisterEn: Story = { args: { state: "register", language: "en" } }

export const RegisterInvalidFr: Story = {
  args: { state: "registerInvalid", language: "fr" },
}
export const RegisterInvalidEn: Story = {
  args: { state: "registerInvalid", language: "en" },
}

export const RegisterTakenFr: Story = {
  args: { state: "registerTaken", language: "fr" },
}
export const RegisterTakenEn: Story = {
  args: { state: "registerTaken", language: "en" },
}

export const WaitForEmailFr: Story = {
  args: { state: "waitForEmail", language: "fr" },
}
export const WaitForEmailEn: Story = {
  args: { state: "waitForEmail", language: "en" },
}

export const WaitForLongAddressFr: Story = {
  args: { state: "waitForLongAddress", language: "fr" },
}
export const WaitForLongAddressEn: Story = {
  args: { state: "waitForLongAddress", language: "en" },
}

export const WaitForLinkFr: Story = {
  args: { state: "waitForLink", language: "fr" },
}
export const WaitForLinkEn: Story = {
  args: { state: "waitForLink", language: "en" },
}

export const ResetFr: Story = { args: { state: "reset", language: "fr" } }
export const ResetEn: Story = { args: { state: "reset", language: "en" } }

export const ResetInvalidFr: Story = {
  args: { state: "resetInvalid", language: "fr" },
}
export const ResetInvalidEn: Story = {
  args: { state: "resetInvalid", language: "en" },
}

export const NewPasswordFr: Story = {
  args: { state: "newPassword", language: "fr" },
}
export const NewPasswordEn: Story = {
  args: { state: "newPassword", language: "en" },
}

export const NewPasswordAgainFr: Story = {
  args: { state: "newPasswordAgain", language: "fr" },
}
export const NewPasswordAgainEn: Story = {
  args: { state: "newPasswordAgain", language: "en" },
}

export const ChangeAddressFr: Story = {
  args: { state: "changeAddress", language: "fr" },
}
export const ChangeAddressEn: Story = {
  args: { state: "changeAddress", language: "en" },
}

export const AddressMissingFr: Story = {
  args: { state: "addressMissing", language: "fr" },
}
export const AddressMissingEn: Story = {
  args: { state: "addressMissing", language: "en" },
}

export const AddressStillMissingFr: Story = {
  args: { state: "addressStillMissing", language: "fr" },
}
export const AddressStillMissingEn: Story = {
  args: { state: "addressStillMissing", language: "en" },
}

export const LinkAccountFr: Story = {
  args: { state: "linkAccount", language: "fr" },
}
export const LinkAccountEn: Story = {
  args: { state: "linkAccount", language: "en" },
}

export const ReplaceProviderFr: Story = {
  args: { state: "replaceProvider", language: "fr" },
}
export const ReplaceProviderEn: Story = {
  args: { state: "replaceProvider", language: "en" },
}

export const AddProviderFr: Story = {
  args: { state: "addProvider", language: "fr" },
}
export const AddProviderEn: Story = {
  args: { state: "addProvider", language: "en" },
}

export const ChooseWayFr: Story = {
  args: { state: "chooseWay", language: "fr" },
}
export const ChooseWayEn: Story = {
  args: { state: "chooseWay", language: "en" },
}

export const ConfirmAddressFr: Story = {
  args: { state: "confirmAddress", language: "fr" },
}
export const ConfirmAddressEn: Story = {
  args: { state: "confirmAddress", language: "en" },
}

export const AllSetFr: Story = { args: { state: "allSet", language: "fr" } }
export const AllSetEn: Story = { args: { state: "allSet", language: "en" } }

export const ConfirmLinkFr: Story = {
  args: { state: "confirmLink", language: "fr" },
}
export const ConfirmLinkEn: Story = {
  args: { state: "confirmLink", language: "en" },
}

export const AlreadyConfirmedFr: Story = {
  args: { state: "alreadyConfirmed", language: "fr" },
}
export const AlreadyConfirmedEn: Story = {
  args: { state: "alreadyConfirmed", language: "en" },
}

export const LinkExpiredFr: Story = {
  args: { state: "linkExpired", language: "fr" },
}
export const LinkExpiredEn: Story = {
  args: { state: "linkExpired", language: "en" },
}

export const AlreadyLinkedFr: Story = {
  args: { state: "alreadyLinked", language: "fr" },
}
export const AlreadyLinkedEn: Story = {
  args: { state: "alreadyLinked", language: "en" },
}

export const OtherStudentFr: Story = {
  args: { state: "otherStudent", language: "fr" },
}
export const OtherStudentEn: Story = {
  args: { state: "otherStudent", language: "en" },
}

export const FailedFr: Story = { args: { state: "failed", language: "fr" } }
export const FailedEn: Story = { args: { state: "failed", language: "en" } }

export const FailedAtProviderFr: Story = {
  args: { state: "failedAtProvider", language: "fr" },
}
export const FailedAtProviderEn: Story = {
  args: { state: "failedAtProvider", language: "en" },
}

export const ConfirmedInOtherTabFr: Story = {
  args: { state: "confirmedInOtherTab", language: "fr" },
}
export const ConfirmedInOtherTabEn: Story = {
  args: { state: "confirmedInOtherTab", language: "en" },
}

export const SignOutFr: Story = { args: { state: "signOut", language: "fr" } }
export const SignOutEn: Story = { args: { state: "signOut", language: "en" } }

export const SignedOutFr: Story = {
  args: { state: "signedOut", language: "fr" },
}
export const SignedOutEn: Story = {
  args: { state: "signedOut", language: "en" },
}

export const PageExpiredFr: Story = {
  args: { state: "pageExpired", language: "fr" },
}
export const PageExpiredEn: Story = {
  args: { state: "pageExpired", language: "en" },
}
