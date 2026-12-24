import type { QueueService } from "@lyrolab/nest-shared/queue"
import { AppleAccess } from "modules/account/deletion/outside/apple-access"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import type { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import {
  findAccount,
  isConfirmed,
  noAccount,
  type SupportCommand,
  type SupportTools,
} from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"

/**
 * The service without the server around it. `deleteNow` and `finish` read no
 * token, and without the job they never use the queue: a command connects to no
 * Redis.
 */
const createService = ({ dataSource, settings }: SupportTools) => {
  const withoutJob = { ...settings, hasDeletionJob: false }
  return new AccountDeletionService(
    new AccountDeletionRepository(dataSource),
    undefined as unknown as AccountTokenVerifier,
    new AppleAccess(withoutJob),
    new DeletionRecords(withoutJob),
    new LoginAdmin(withoutJob),
    undefined as unknown as QueueService,
    withoutJob,
  )
}

const finish = async (
  { print }: SupportTools,
  service: AccountDeletionService,
  id: string,
) => {
  const progress = await service.finish(id)
  if (!progress) throw new SupportError("No account with this id was deleted")
  const { recordWritten, loginErased } = progress
  print("Content erased: yes")
  print(`Deletion record written: ${recordWritten ? "yes" : "no"}`)
  print(`Login erased: ${loginErased ? "yes" : "no"}`)
  if (!recordWritten || !loginErased)
    throw new SupportError(
      "The deletion is not finished. The job of the server tries again, and so does finish-deletion.",
    )
  print("The deletion is finished.")
}

export const deleteAccount: SupportCommand = {
  help: "deletes an account for a person who cannot do it in the app",
  needs: ["account"],
  takes: ["confirm"],
  run: async (tools, options) => {
    const account = await findAccount(tools, options.account!)
    const isGo = isConfirmed(tools, options, [
      `Deletes for good this account of ${account.liveRecords} live items, and its login. Nothing can bring them back.`,
      "Its devices sign out. Phones keep their data, browsers erase it.",
      "Access given with Sign in with Apple stays: the person removes it in the settings of their Apple account.",
    ])
    if (!isGo) return
    const service = createService(tools)
    if (!(await service.deleteNow(account))) throw noAccount()
    await finish(tools, service, account.id)
  },
}

/** Not the id of an account: this command is about all of them. */
const WRITE = "write"

export const missingRecords: SupportCommand = {
  help: "before a restore, the server stopped: counts the deletions without their record, and writes these with --confirm write",
  needs: [],
  takes: ["confirm"],
  run: async (tools, { confirm }) => {
    if (confirm !== undefined && confirm !== WRITE)
      throw new SupportError(
        `--confirm takes the word ${WRITE}. Nothing was changed.`,
      )
    const repository = new AccountDeletionRepository(tools.dataSource)
    const errors = confirm
      ? await createService(tools).writeMissingRecords()
      : []
    const { length } = await repository.findWithoutRecord()
    tools.print(`Deletions without their record: ${length}`)
    if (length === 0) return
    if (confirm)
      throw new SupportError(
        `Some records are still missing. ${errors.join(". ")}`,
      )
    tools.print(`Nothing was changed. To write them, add: --confirm ${WRITE}`)
  },
}

export const finishDeletion: SupportCommand = {
  help: "tries again now what is left of a deletion that stopped",
  needs: ["account"],
  takes: ["confirm"],
  run: async (tools, options) => {
    const isGo = isConfirmed(tools, options, [
      "Writes the deletion record and erases the login of this deleted account, if one of them is still to do.",
    ])
    if (isGo) await finish(tools, createService(tools), options.account!)
  },
}
