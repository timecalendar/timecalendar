import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, waitFor } from "storybook/test"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import type { KeptAccountAnswer } from "@/modules/sync/session/accountSession"
import type { KeptAccountQuestion } from "../data/accountSource"
import {
  AccountStory,
  checkLayout,
  inEnglishDark,
  onPhone,
  playPath,
  storyDefaults,
} from "../testing/accountStories"
import { makeQuestion } from "../testing/fakeAccount"

const REMOVE = ["keptAccount.remove"]
const ANYWAY = ["signOut.anyway"]
const never = () => new Promise<never>(() => undefined)
const answers = (answer: KeptAccountAnswer) => () => Promise.resolve(answer)
const asks = (question: Partial<KeptAccountQuestion> = {}) => ({
  page: { question: makeQuestion(question) },
  path: [],
})

const meta = {
  ...storyDefaults,
  title: "Account/Kept account",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

/** Somebody signs in while this browser keeps the account of somebody else. */
export const Asks: Story = { args: asks() }
export const AsksEnglishDark = inEnglishDark(Asks)
export const AsksPhone = onPhone(Asks)

export const HiddenAddress: Story = {
  args: asks({ identity: IDENTITIES.appleHidden }),
}
export const HiddenAddressEnglishDark = inEnglishDark(HiddenAddress)

export const LosesOne: Story = { args: asks({ unsent: 1 }) }
export const LosesOneEnglishDark = inEnglishDark(LosesOne)

export const LosesSeveral: Story = { args: asks({ unsent: 3 }) }
export const LosesSeveralEnglishDark = inEnglishDark(LosesSeveral)
export const LosesSeveralPhone = onPhone(LosesSeveral)

/** Our storage could not say how many. */
export const LosesUnknown: Story = { args: asks({ unsent: null }) }
export const LosesUnknownEnglishDark = inEnglishDark(LosesUnknown)
export const LosesUnknownPhone = onPhone(LosesUnknown)

/** Another tab changed something meanwhile: nothing was removed. */
export const AsksAgain: Story = {
  args: {
    ...asks({ remove: answers({ status: "ask", unsent: 2 }) }),
    path: REMOVE,
  },
  play: async (context) => {
    await playPath(context)
    const warning = await screen.findByRole("alert")
    await waitFor(() =>
      expect(document.activeElement).toContainElement(warning),
    )
    await checkLayout()
  },
}
export const AsksAgainEnglishDark = inEnglishDark(AsksAgain)

export const Removing: Story = {
  args: { ...asks({ unsent: 3, remove: never }), path: ANYWAY },
  play: async (context) => {
    await playPath(context)
    for (const button of screen.getAllByRole("button"))
      await expect(button).toBeDisabled()
  },
}
export const RemovingEnglishDark = inEnglishDark(Removing)

export const Cancelling: Story = {
  args: { ...asks({ cancel: never }), path: ["cancel"] },
  play: Removing.play,
}
export const CancellingEnglishDark = inEnglishDark(Cancelling)

const playProblem: Story["play"] = async (context) => {
  await playPath(context)
  await screen.findAllByRole("alert")
  await checkLayout()
}

export const Failed: Story = {
  args: { ...asks({ remove: answers({ status: "failed" }) }), path: REMOVE },
  play: playProblem,
}
export const FailedEnglishDark = inEnglishDark(Failed)
export const FailedPhone = onPhone(Failed)

/** The removal stopped halfway. */
export const NotCleaned: Story = {
  args: {
    ...asks({ unsent: 3, remove: answers({ status: "notCleaned" }) }),
    path: ANYWAY,
  },
  play: playProblem,
}
export const NotCleanedEnglishDark = inEnglishDark(NotCleaned)
export const NotCleanedPhone = onPhone(NotCleaned)
