// The bugs of `client-core/test/sync/simulator/bugs.ts` that are in the server,
// planted in the one that ships. Each text must be there exactly once.
const APPLIER = "modules/sync/engine/change-applier.ts"
const TASK_RULES = "modules/sync/kinds/task.rules.ts"
const REPOSITORY = "modules/sync/repositories/sync.repository.ts"
const WHY_REFUSED = "modules/account/access/why-refused.ts"

module.exports.SERVER_BUGS = {
  zero: [
    [
      APPLIER,
      "(change.at === null || present.typed > typed)",
      "present.typed > typed",
    ],
  ],
  noProof: [
    [
      APPLIER,
      "const replaced = change.replaces.map((id) => {",
      "const replaced = ([] as string[]).map((id) => {",
    ],
  ],
  noIds: [
    [
      APPLIER,
      "const first = this.work.findAccepted(id)\n    if (first) {",
      "const first = this.work.findAccepted(`${id} is forgotten`)\n    if (first) {",
    ],
    [
      REPOSITORY,
      '"written" jsonb)`',
      '"written" jsonb) ON CONFLICT DO NOTHING`',
    ],
  ],
  alsoServer: [
    [
      APPLIER,
      "for (const id of change.replaces)\n",
      "for (const id of [] as string[])\n",
    ],
  ],
  replacedIsOlder: [
    [
      APPLIER,
      'const isGone = change.isDeletion || outcome.status === "gone"',
      "const isGone = change.isDeletion",
    ],
  ],
  oldEpoch: [
    [
      "modules/support/new-epoch.ts",
      'WHERE "epoch" <> ${EPOCH}',
      'WHERE false AND "epoch" <> ${EPOCH}',
    ],
  ],
  tasks: [
    [
      APPLIER,
      "const along = kind.actions.deletedWith?.(record) ?? []",
      "const along: SyncItem[] = []",
    ],
  ],
  movedTask: [
    [APPLIER, '[...offeredBack, "owner"]', "offeredBack"],
    [APPLIER, "change.shownTasks?.has(item.recordId) === false", "false"],
  ],
  movedToDeleted: [
    [
      TASK_RULES,
      "if (!isOnDeletedEvent(winning)) return null",
      "if (winning) return null",
    ],
  ],
  losingMove: [
    [
      TASK_RULES,
      "if (!isOnDeletedEvent(winning)) return null",
      "if (!isOnDeletedEvent(fields)) return null",
    ],
  ],
  moveNotOffered: [
    [
      TASK_RULES,
      "discarded,\n          written: Object.keys(winning),",
      "written: Object.keys(winning),",
    ],
  ],
  goneFlagIgnored: [
    [TASK_RULES, "if (!isWithEvent || ", "if (isWithEvent || !isWithEvent || "],
  ],
  shownTasksIgnored: [
    [
      APPLIER,
      "change.shownTasks?.has(item.recordId) === false",
      "change.shownTasks?.has(item.recordId) === null",
    ],
  ],
  marker: [
    [APPLIER, "!present && this.work.hasRoomForAnItem()", "false as boolean"],
  ],
  sameRequest: [[APPLIER, "this.work.lastWrittenHere(item, field)", "0"]],
  replacedAccount: [
    [
      WHY_REFUSED,
      "const isOpen = await manager.existsBy(Account, { id: named })",
      "const isOpen = await manager.existsBy(Account, [{ id: named }, { issuer, subject }])",
    ],
  ],
  closedLogin: [
    [
      WHY_REFUSED,
      "manager.findOneBy(ClosedAccount, { id: named })",
      "manager.findOneBy(ClosedAccount, [{ id: named }, { issuer, subject }])",
    ],
  ],
}
