import type { SignOutList, SyncClient } from "@timecalendar/client-core/sync"

import { leaveData } from "./leaving"
import { leaveAsShown } from "./left"
import { openQuestion, type Question } from "./question"

/** Asks the student. `count` items of this phone are in no account. */
export type ConfirmPutBack = (count: number) => Promise<boolean>

/**
 * The copy set aside takes the place of what the phone shows, with nobody signed in.
 * It always asks first, also when nothing would be lost: this is one tap on a row, not
 * a choice in a sheet. Returns false when the student said no, or when it is over: the
 * answer is for the copy and the student of the moment of the tap.
 */
export async function putBackCopy(
  client: SyncClient,
  confirm: ConfirmPutBack,
): Promise<boolean> {
  const question = openQuestion(client)
  return goOn(client, question, confirm, await client.prepareSignOut())
}

async function goOn(
  client: SyncClient,
  question: Question,
  confirm: ConfirmPutBack,
  list: SignOutList,
): Promise<boolean> {
  if (!question.isStill() || !(await confirm(list.count))) return false
  const answer = await leaveAsShown("putBack", list, (revision) =>
    question.ifStill(() => leaveData(() => client.putBack(revision))),
  )
  if (answer?.step === "ask")
    return goOn(client, question, confirm, answer.list)
  return answer !== null
}
