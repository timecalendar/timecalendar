import type { SignOutList, SyncClient } from "@timecalendar/client-core/sync"

import { leaveData } from "./leaving"
import { leaveAsShown } from "./left"

/** Asks the student. `count` items of this phone are in no account. */
export type ConfirmPutBack = (count: number) => Promise<boolean>

/**
 * The copy set aside takes the place of what the phone shows, with nobody signed in.
 * It always asks first, also when nothing would be lost: this is one tap on a row, not
 * a choice in a sheet. Returns false when the student said no.
 */
export async function putBackCopy(
  client: SyncClient,
  confirm: ConfirmPutBack,
): Promise<boolean> {
  return goOn(client, confirm, await client.prepareSignOut())
}

async function goOn(
  client: SyncClient,
  confirm: ConfirmPutBack,
  list: SignOutList,
): Promise<boolean> {
  if (!(await confirm(list.count))) return false
  const answer = await leaveAsShown("putBack", list, (revision) =>
    leaveData(() => client.putBack(revision)),
  )
  return answer.step === "done" || goOn(client, confirm, answer.list)
}
