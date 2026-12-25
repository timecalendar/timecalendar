import { Account } from "modules/account/models/account.entity"
import { ClientVersionLimit } from "modules/client-configuration/models/client-version-limit.entity"
import { REGISTERED_FLAG_KEYS } from "modules/feature-flag/feature-flags"
import { FeatureFlag } from "modules/feature-flag/models/entities/feature-flag.entity"
import type { SupportCommand } from "modules/support/support-command"
import { IsNull, Not } from "typeorm"

const LIMITS = ["repeat", "signIn", "sync"]

/**
 * What a restored copy forgets: it comes from before the last block, or before
 * a switch was turned off. In a fixed order, so that two outputs can be
 * compared line by line.
 */
export const safeguards: SupportCommand = {
  help: "for a restore: the blocked accounts, the switches and the lowest versions of this database. Run it on the old one and on the copy, and compare",
  needs: [],
  run: async ({ dataSource: { manager }, print }) => {
    const blocked = await manager.find(Account, {
      select: { id: true },
      where: { blockedAt: Not(IsNull()) },
      order: { id: "ASC" },
    })
    print(`Blocked accounts: ${blocked.length}`)
    for (const { id } of blocked) print(`Blocked: ${id}`)

    const flags = new Map(
      (await manager.find(FeatureFlag)).map(({ key, enabled }) => [
        key,
        enabled ? "on" : "off",
      ]),
    )
    for (const key of [
      ...new Set([...REGISTERED_FLAG_KEYS, ...flags.keys()]),
    ].sort())
      print(`Switch ${key}: ${flags.get(key) ?? "no row"}`)

    const limits = new Map(
      (await manager.find(ClientVersionLimit)).map((limit) => [
        limit.name as string,
        limit.minimumVersion,
      ]),
    )
    for (const name of [...new Set([...LIMITS, ...limits.keys()])].sort())
      print(`Lowest version ${name}: ${limits.get(name) ?? "no row"}`)
  },
}
