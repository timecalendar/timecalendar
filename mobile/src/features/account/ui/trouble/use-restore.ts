import type { NamedOffer, RecordRef } from "@timecalendar/client-core/sync"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo } from "react-native"

import { useAccount } from "@/features/account/data"
import { readListsAgain } from "@/features/account/data/use-client-list"
import { recordUnknownError } from "@/firebase"

export const isSameItem = (a: RecordRef, b: RecordRef) =>
  a.kind === b.kind && a.record === b.record

/** What did not go as the button says, about one text. */
export type RestoreProblem = {
  readonly offer: NamedOffer
  /** `left`: its event is gone, or another device already wrote a part of it. */
  readonly reason: "failed" | "left"
}

export function useRestore() {
  const { t } = useTranslation()
  const { client } = useAccount()
  const [problem, setProblem] = useState<RestoreProblem | null>(null)
  // A second press would come before the line is gone.
  const isRunning = useRef(false)

  const run = async (offer: NamedOffer, action: () => Promise<void>) => {
    if (isRunning.current) return
    isRunning.current = true
    setProblem(null)
    try {
      await action()
      readListsAgain()
    } catch (error) {
      recordUnknownError(error, "account/offered-text")
      setProblem({ offer, reason: "failed" })
    }
    isRunning.current = false
  }

  const restore = (offer: NamedOffer) =>
    run(offer, async () => {
      await client.restoreOffer({ kind: offer.kind, record: offer.record })
      const offers = await client.listOffers()
      if (offers.some((one) => isSameItem(one, offer)))
        setProblem({ offer, reason: "left" })
      else
        AccessibilityInfo.announceForAccessibility(
          t("account.trouble.offer.restored", { name: offer.name }),
        )
    })

  const close = (offer: NamedOffer) =>
    run(offer, () =>
      client.closeOffer({ kind: offer.kind, record: offer.record }),
    )

  return { problem, restore, close }
}

export function useOfferSentence(): (offer: NamedOffer) => string {
  const { t } = useTranslation()
  return ({ deletedHere, name }) =>
    t(
      deletedHere
        ? "account.trouble.offer.deletedHere"
        : "account.trouble.offer.deletedElsewhere",
      { name },
    )
}
