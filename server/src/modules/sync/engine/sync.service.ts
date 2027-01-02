import { randomUUID } from "node:crypto"
import { Injectable } from "@nestjs/common"
import type { FullDownloadReason } from "config/observability/account-metrics"
import { whyRefused } from "modules/account/access/why-refused"
import { AccountException } from "modules/account/errors/account.exception"
import type { Login } from "modules/account/login-lock"
import { Account } from "modules/account/models/account.entity"
import {
  type KnownCalendar,
  loadLinkedCalendars,
} from "modules/sync/calendars/calendar-links"
import {
  type AppliedChange,
  ChangeApplier,
  type OpenKind,
} from "modules/sync/engine/change-applier"
import {
  type ReadRequest,
  readRequest,
  type SyncChange,
  type UnreadableChange,
} from "modules/sync/engine/read-request"
import { withoutContent } from "modules/sync/engine/sync-database-error"
import type { SyncItem } from "modules/sync/engine/sync-item"
import { describeWith, SyncPage } from "modules/sync/engine/sync-page"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import { SyncWork } from "modules/sync/engine/sync-work"
import { SYNC_RULES } from "modules/sync/kinds/sync-rules"
import type { SyncAnswer } from "modules/sync/models/sync-message.model"
import { SyncMetrics } from "modules/sync/report/sync-metrics.service"
import type { EntityManager } from "typeorm"

/**
 * The ids of changes that one request may make the server remember, the
 * replaced ones included. A device sends a few. Without it, 1 MB of short ids
 * would write 127,000 rows.
 */
export const CHANGE_IDS_PER_REQUEST = 5000

interface Done {
  answer: SyncAnswer
  fullDownload?: FullDownloadReason
}

/**
 * One sync, in the eight steps of docs/projects/cloud-sync/design.md. Only the
 * daily cleanup, and support when it brings an item back, write `sync_record`
 * and `sync_accepted` besides it.
 */
@Injectable()
export class SyncService {
  constructor(
    private readonly store: SyncRepository,
    private readonly metrics: SyncMetrics,
  ) {}

  /**
   * Answers one request of this person. When a guard already loaded `Account`,
   * warm no-op polls reuse it without a second unlocked read, and warm
   * downloads enter a `REPEATABLE READ READ ONLY` snapshot directly; writes,
   * epoch restarts, and requests needing a daily `markUsed()` update still
   * serialize under the account write lock. The body is what a device sent. A
   * test may call this without a server, with a clock of its own.
   */
  async sync(
    person: Login,
    body: unknown,
    now = new Date(),
    preloadedAccount?: Account,
  ): Promise<SyncAnswer> {
    const request = readRequest(body)
    const preloaded =
      preloadedAccount ?? (person instanceof Account ? person : undefined)
    try {
      const { answer, fullDownload } =
        (request.changes.length === 0
          ? await this.answerReadOnlyOrNoOp(person, request, now, preloaded)
          : null) ??
        (await this.store.inTransaction((manager) =>
          this.answerLocked(manager, person, request, now),
        ))
      this.metrics.record(request, answer, fullDownload)
      return answer
    } catch (error) {
      throw withoutContent(error)
    }
  }

  /**
   * Answers read-only requests (`changes: []`) without acquiring a `FOR UPDATE`
   * write lock when the account does not need a daily `markUsed()` activity
   * update. Returns null when `position > account.version` (to serialize
   * starting a single new epoch) or when `lastUsedAt` is stale (so activity
   * updates stay serialized with unused-account deletion under the account
   * lock).
   */
  private async answerReadOnlyOrNoOp(
    person: Login,
    request: ReadRequest,
    now: Date,
    preloaded?: Account,
  ): Promise<Done | null> {
    const hasValidPreloaded =
      preloaded !== undefined &&
      preloaded.id === request.account &&
      preloaded.issuer === person.issuer &&
      preloaded.subject === person.subject &&
      !preloaded.blockedAt &&
      !isOfAnotherEpoch(request, preloaded)

    if (hasValidPreloaded) {
      if (request.position > preloaded.version) return null
      if (this.store.needsMarkUsed(preloaded, now)) return null
      if (request.position === preloaded.version) {
        const page = new SyncPage(
          preloaded.epoch,
          restoresFor(request, preloaded),
          none,
        )
        return {
          answer: page.answer({
            position: request.position,
            count: preloaded.liveRecords,
          }),
        }
      }
      // `request.position < preloaded.version`: enter the REPEATABLE READ
      // snapshot directly, where `findAccount` still catches a deletion between
      // the route guard and sync.
    } else {
      const { manager } = this.store
      const found = await this.store.findAccount(manager, person)
      const account = await this.checkAccount(manager, person, request, found)
      if (isOfAnotherEpoch(request, account))
        return { answer: restart(account), fullDownload: "other_epoch" }
      if (request.position > account.version) return null
      if (this.store.needsMarkUsed(account, now)) return null
      if (request.position === account.version) {
        const page = new SyncPage(
          account.epoch,
          restoresFor(request, account),
          none,
        )
        return {
          answer: page.answer({
            position: request.position,
            count: account.liveRecords,
          }),
        }
      }
    }

    return this.store.inReadOnlyTransaction(
      async (manager): Promise<Done | null> => {
        const found = await this.store.findAccount(manager, person)
        const account = await this.checkAccount(manager, person, request, found)
        if (isOfAnotherEpoch(request, account))
          return { answer: restart(account), fullDownload: "other_epoch" }
        if (request.position > account.version) return null
        if (this.store.needsMarkUsed(account, now)) return null

        if (request.position === account.version) {
          const page = new SyncPage(
            account.epoch,
            restoresFor(request, account),
            none,
          )
          return {
            answer: page.answer({
              position: request.position,
              count: account.liveRecords,
            }),
          }
        }

        const isFromStart = request.position === 0 && account.version > 0
        let linkedCalendars: Map<string, KnownCalendar> | null = null
        const page = new SyncPage(
          account.epoch,
          restoresFor(request, account),
          (item) =>
            item.kind === "calendar"
              ? {
                  calendar: linkedCalendars?.get(item.recordId)?.shown ?? null,
                }
              : undefined,
        )

        let last = request.position
        for await (const item of this.store.itemsAbove(
          manager,
          account.id,
          request.position,
        )) {
          if (
            item.kind === "calendar" &&
            !item.deletedAt &&
            linkedCalendars === null
          ) {
            linkedCalendars = await loadLinkedCalendars(manager, account.id)
          }
          if (!page.tryAdd(item)) {
            return {
              answer: page.answer({ position: last, count: null }),
              ...(isFromStart && { fullDownload: "from_start" }),
            }
          }
          last = item.version
        }

        return {
          answer: page.answer({
            position: account.version,
            count: account.liveRecords,
          }),
          ...(isFromStart && { fullDownload: "from_start" }),
        }
      },
    )
  }

  /** The account of the token, when this request may use it. */
  private async checkAccount(
    manager: EntityManager,
    person: Login,
    request: ReadRequest,
    account: Account | null,
  ): Promise<Account> {
    if (
      !account ||
      account.id !== request.account ||
      account.issuer !== person.issuer ||
      account.subject !== person.subject
    )
      throw new AccountException(
        await whyRefused(manager, person, request.account),
      )
    if (account.blockedAt) throw new AccountException("SYNC_PAUSED")
    return account
  }

  /** Everything may have changed while waiting for the lock: it checks again. */
  private async answerLocked(
    manager: EntityManager,
    person: Login,
    request: ReadRequest,
    now: Date,
  ): Promise<Done> {
    const locked = await this.store.lockAccount(
      manager,
      request.account,
      person,
    )
    const account = await this.checkAccount(manager, person, request, locked)
    if (isOfAnotherEpoch(request, account))
      return { answer: restart(account), fullDownload: "other_epoch" }
    if (request.position > account.version)
      return {
        answer: await this.startNewEpoch(manager, account),
        fullDownload: "position_ahead",
      }

    await this.store.markUsed(manager, account, now)
    const isFromStart = request.position === 0 && account.version > 0
    const work = new SyncWork(manager, this.store, account, now)
    return {
      answer: await this.applyChanges(work, account, request),
      ...(isFromStart && { fullDownload: "from_start" }),
    }
  }

  /** The database was restored, and nobody told the accounts (D11). */
  private async startNewEpoch(manager: EntityManager, account: Account) {
    const { id, epoch, version, restores } = account
    const changed = {
      epoch: randomUUID(),
      restores: [...restores, { epoch, position: version }],
    }
    await manager.update(Account, { id }, changed)
    return restart(Object.assign({}, account, changed))
  }

  private async applyChanges(
    work: SyncWork,
    account: Account,
    request: ReadRequest,
  ): Promise<SyncAnswer> {
    const { position, sentAt } = request
    const changes = firstChanges(request.changes)
    const kinds = await openKinds(work, changes.filter(isReadable))
    const page = new SyncPage(
      account.epoch,
      restoresFor(request, account),
      describeWith(kinds),
    )

    let last = position
    for await (const item of this.store.itemsAbove(
      work.manager,
      work.accountId,
      position,
    )) {
      // Not the last page: the changes wait for it on the device.
      if (!page.tryAdd(item))
        return page.answer({ position: last, count: null })
      work.remember([item])
      last = item.version
    }

    const applier = new ChangeApplier(work, kinds, sentAt)
    for (const change of changes) {
      const { result, shown } = isReadable(change)
        ? applier.apply(change)
        : refuseUnreadable(change, kinds)
      const items = [
        ...work.changed,
        ...shown
          .map(({ kind, recordId }) => work.find(kind, recordId))
          .filter((item): item is SyncItem => item !== null),
      ]
      if (page.tryAddAll(items, result)) {
        work.keep()
        continue
      }
      // The page is full. This change is left for the next request, unless it
      // is alone: then it fills more than one page by itself.
      if (page.isEmpty) {
        work.keep()
        const position = page.addWhatFits(items, result)
        await this.save(work, kinds)
        return page.answer({ position, count: null })
      }
      await this.save(work, kinds)
      return page.answer({
        position: work.kept.counters.version,
        count: null,
      })
    }

    await this.save(work, kinds)
    const { version, liveRecords } = work.kept.counters
    const isDone = changes.length === request.changes.length
    return page.answer({
      position: version,
      count: isDone ? liveRecords : null,
    })
  }

  private async save(work: SyncWork, kinds: ReadonlyMap<string, OpenKind>) {
    const { manager, accountId, now } = work
    const { items, accepted, counters } = work.kept
    await this.store.saveAccepted(manager, accountId, accepted, now)
    if (items.length === 0) return
    await this.store.saveItems(manager, accountId, items)
    for (const [kind, { actions }] of kinds)
      await actions.save?.(items.filter((item) => item.kind === kind))
    await manager.update(Account, { id: accountId }, counters)
  }
}

const none = () => undefined

const isReadable = (
  change: SyncChange | UnreadableChange,
): change is SyncChange => change.isReadable

/** The others wait on the device, as when the page is full. Never none. */
const firstChanges = (changes: ReadRequest["changes"]) => {
  let ids = 0
  const firstLeft = changes.findIndex((change) => {
    ids += 1 + (change.isReadable ? change.replaces.length : 0)
    return ids > CHANGE_IDS_PER_REQUEST
  })
  return firstLeft === -1 ? changes : changes.slice(0, Math.max(1, firstLeft))
}

const isOfAnotherEpoch = ({ epoch }: ReadRequest, account: Account) =>
  epoch !== null && epoch !== account.epoch

const restoresFor = ({ position }: ReadRequest, account: Account) =>
  position === 0 ? account.restores : null

const restart = ({
  epoch,
  restores,
}: Pick<Account, "epoch" | "restores">): SyncAnswer => ({
  epoch,
  restart: true,
  restores,
  results: [],
  records: [],
  position: 0,
  more: false,
  count: null,
})

const refuseUnreadable = (
  { id, kind }: UnreadableChange,
  kinds: ReadonlyMap<string, OpenKind>,
): AppliedChange => ({
  result: {
    id,
    status: "refused",
    refused: [
      {
        field: null,
        reason: kind === null || kinds.has(kind) ? "invalid" : "unknown_kind",
      },
    ],
  },
  shown: [],
})

/** Loads what the changes name, then what each kind needs for them. */
const openKinds = async (
  work: SyncWork,
  changes: readonly SyncChange[],
): Promise<Map<string, OpenKind>> => {
  await work.loadAccepted(
    changes.flatMap(({ id, replaces }) => [id, ...replaces]),
  )
  await work.load(
    changes.map(({ kind, record }) => ({ kind, recordId: record })),
  )
  // A merged item is shown with the one that stays.
  await work.load(
    changes.flatMap(({ id, kind, record }) =>
      [work.findAccepted(id)?.result.into, work.find(kind, record)?.mergedInto]
        .filter((into) => typeof into === "string")
        .map((recordId) => ({ kind, recordId })),
    ),
  )
  const kinds = new Map<string, OpenKind>()
  for (const [name, rules] of SYNC_RULES) {
    const ofKind = changes.filter(({ kind }) => kind === name)
    kinds.set(name, {
      rules,
      actions: (await rules.open?.(work, ofKind)) ?? {},
    })
  }
  return kinds
}
