import { QueueService } from "@lyrolab/nest-shared/queue"
import { Inject, Injectable, Logger } from "@nestjs/common"
import {
  RETENTION_CLOSED_ACCOUNT_DAYS,
  RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS,
} from "config/constants"
import { subDays } from "date-fns"
import {
  ACCOUNT_DELETION_JOB,
  MAX_FAILURES_IN_A_ROW,
} from "modules/account/deletion/deletion.constants"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"
import type { DeleteAccountAnswer } from "modules/account/deletion/models/delete-account.model"
import { AppleAccess } from "modules/account/deletion/outside/apple-access"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import {
  describeSafely,
  OutsideError,
} from "modules/account/deletion/outside/outside-error"
import {
  AccountDeletionRepository,
  type AccountLogin,
} from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountException } from "modules/account/errors/account.exception"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import type { Login } from "modules/account/login-lock"
import type { ClosedAccount } from "modules/account/models/closed-account.entity"

/** The student waits this long for the record, then the job takes over. */
const RECORD_TIMEOUT_MS = 5000

/** What is done of a deletion, besides the content, which is always gone. */
export interface DeletionProgress {
  recordWritten: boolean
  loginErased: boolean
}

/**
 * Deletes an account in the order of D10: Apple, the content, the record, the
 * answer, and a job for what is left.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name)

  constructor(
    private readonly repository: AccountDeletionRepository,
    private readonly verifier: AccountTokenVerifier,
    private readonly apple: AppleAccess,
    private readonly records: DeletionRecords,
    private readonly logins: LoginAdmin,
    private readonly queue: QueueService,
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  /** `account` was read from the token, before any transaction. */
  async deleteOnRequest(
    account: AccountLogin,
    appleConfirmation: string | null,
  ): Promise<DeleteAccountAnswer> {
    if (
      appleConfirmation !== null &&
      !(await this.isFor(account, appleConfirmation))
    )
      throw new AccountException("OTHER_PERSON")

    const apple = await this.leaveApple(appleConfirmation)
    // Null: another request was faster.
    if (!(await this.deleteNow(account)))
      throw new AccountException("ACCOUNT_DELETED")
    return { apple }
  }

  /**
   * The deletion without a request of the student, for support: the content at
   * once, then the record, then the job. False: there was no such account.
   */
  async deleteNow(account: AccountLogin): Promise<boolean> {
    const closed = await this.repository.close(
      account,
      ({ id }) => id === account.id,
    )
    if (!closed) return false
    // The content is gone, so nothing below may fail the deletion.
    if (this.records.isConfigured)
      await this.writeRecord(closed, RECORD_TIMEOUT_MS).catch((error) =>
        this.logger.warn(
          `A deletion record waits for the job: ${describeSafely(error)}`,
        ),
      )
    await this.wakeJob()
    return true
  }

  /** Without waiting for its next turn. The job reads the table: no payload. */
  async wakeJob(): Promise<void> {
    if (!this.settings.hasDeletionJob) return
    try {
      await this.queue.add(
        ACCOUNT_DELETION_JOB,
        {},
        { removeOnComplete: true, removeOnFail: true },
      )
    } catch (error) {
      this.logger.warn(
        `The deletion job was not woken: ${describeSafely(error)}`,
      )
    }
  }

  /**
   * Tries again what is left of one deletion, now. For support: it is safe to
   * repeat. Null: no account with this id was deleted.
   */
  async finish(id: string): Promise<DeletionProgress | null> {
    const closed = await this.repository.findClosed(id)
    if (!closed) return null
    const isDone = (step: Promise<void>) =>
      step.then(
        () => true,
        (error: unknown) => {
          this.logger.warn(
            `A deletion is not finished: ${describeSafely(error)}`,
          )
          return false
        },
      )
    return {
      recordWritten: await isDone(this.writeRecord(closed)),
      loginErased: await isDone(this.eraseLogin(closed)),
    }
  }

  /**
   * Tries again what is left of every deletion, now. For support: the records
   * first, so a login server that is down costs none. Forgets nobody. Gives why
   * some failed, safe to print.
   */
  async finishEach(): Promise<string[]> {
    const unfinished = await this.repository.findUnfinished()
    const errors = [
      ...(await tryEach(unfinished, (closed) => this.writeRecord(closed))),
      ...(await tryEach(unfinished, (closed) => this.eraseLogin(closed))),
    ]
    return [...new Set(errors)]
  }

  /**
   * What the job does. It throws at the end when something failed. What is not
   * configured is not a failure: it waits, and the metric shows its age.
   */
  async finishAll(now = new Date()): Promise<void> {
    const unfinished = await this.repository.findUnfinished()
    const errors: string[] = []
    // The login does not wait for the record, nor the record for the login.
    if (this.records.isConfigured)
      errors.push(
        ...(await tryEach(unfinished, (closed) => this.writeRecord(closed))),
      )
    if (this.logins.issuer !== null)
      errors.push(
        ...(await tryEach(unfinished, (closed) => this.eraseLogin(closed))),
      )

    // The person is forgotten also when the record is still missing: it is then
    // written without the hash.
    await this.repository.forgetPeople(
      subDays(now, RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS),
    )
    await this.repository.forgetClosed(
      subDays(now, RETENTION_CLOSED_ACCOUNT_DAYS),
    )
    if (errors.length > 0)
      throw new OutsideError(
        `Some deletions are not finished. ${[...new Set(errors)].join(". ")}`,
      )
  }

  private async writeRecord(
    { id, issuer, subject, closedAt, recordWrittenAt }: ClosedAccount,
    timeoutMs?: number,
  ): Promise<void> {
    if (recordWrittenAt) return
    const person =
      issuer && subject ? this.records.hash({ issuer, subject }) : null
    await this.records.write({ account: id, closedAt, person }, timeoutMs)
    await this.repository.setRecordWritten(id)
  }

  private async eraseLogin({
    id,
    issuer,
    subject,
    loginErasedAt,
  }: ClosedAccount): Promise<void> {
    if (loginErasedAt || !issuer || !subject) return
    if (this.logins.issuer !== null && this.logins.issuer !== issuer)
      throw new OutsideError("The login belongs to another login server")
    await this.logins.eraseLogin(subject)
    await this.repository.setLoginErased(id)
  }

  private async leaveApple(
    confirmation: string | null,
  ): Promise<DeleteAccountAnswer["apple"]> {
    if (confirmation === null) return "skipped"
    return (await this.apple.withdraw(confirmation)) ? "withdrawn" : "failed"
  }

  /**
   * A refused token is refused here too: nothing shows that it is the same
   * person, and the screen asks again.
   */
  private async isFor(login: Login, token: string): Promise<boolean> {
    const confirmed = await this.verifier.verify(token)
    return (
      confirmed?.issuer === login.issuer && confirmed.subject === login.subject
    )
  }
}

/** One that fails does not stop the next ones. */
const tryEach = async (
  unfinished: ClosedAccount[],
  work: (closed: ClosedAccount) => Promise<void>,
): Promise<string[]> => {
  const errors: string[] = []
  let inARow = 0
  for (const closed of unfinished) {
    if (inARow === MAX_FAILURES_IN_A_ROW) break
    try {
      await work(closed)
      inARow = 0
    } catch (error) {
      errors.push(describeSafely(error))
      inARow += 1
    }
  }
  return errors
}
