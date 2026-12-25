import { Account } from "modules/account/models/account.entity"
import {
  findAccount,
  isConfirmed,
  noAccount,
  type SupportCommand,
} from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"
import { IsNull, Not } from "typeorm"

// `blockedAt` is read at each request, and again under the lock of the account:
// both commands count from the next one.

export const block: SupportCommand = {
  help: "stops the sync of one account, whose apps then show a pause",
  needs: ["account"],
  takes: ["confirm"],
  run: async (tools, options) => {
    const { id, blockedAt } = await findAccount(tools, options.account!)
    if (blockedAt)
      throw new SupportError(
        `This account is blocked since ${blockedAt.toISOString()}`,
      )
    const isGo = isConfirmed(tools, options, [
      "Blocks this account: its devices keep their data and send nothing until it is unblocked.",
      "Reading the account, signing out and deleting still work.",
    ])
    if (!isGo) return
    const { affected } = await tools.dataSource.manager.update(
      Account,
      { id, blockedAt: IsNull() },
      { blockedAt: new Date() },
    )
    if (affected === 0) throw noAccount()
    tools.print("The account is blocked.")
  },
}

export const unblock: SupportCommand = {
  help: "lets a blocked account sync again",
  needs: ["account"],
  takes: ["confirm"],
  run: async (tools, options) => {
    const { id, blockedAt } = await findAccount(tools, options.account!)
    if (!blockedAt) throw new SupportError("This account is not blocked")
    const isGo = isConfirmed(tools, options, [
      `Unblocks this account, blocked since ${blockedAt.toISOString()}: its devices send what they kept.`,
    ])
    if (!isGo) return
    const { affected } = await tools.dataSource.manager.update(
      Account,
      { id, blockedAt: Not(IsNull()) },
      { blockedAt: null },
    )
    if (affected === 0) throw noAccount()
    tools.print("The account is unblocked.")
  },
}
