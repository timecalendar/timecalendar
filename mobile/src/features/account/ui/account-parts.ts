import type { AccountPart } from "./account-part"
import { accountDeletedPart } from "./parts/account-deleted"
import { copySetAsidePart } from "./parts/copy-set-aside"
import { deleteAccountPart } from "./parts/delete-account"
import { identityPart } from "./parts/identity"
import { joiningFailedPart, joiningPart } from "./parts/joining"
import { joiningDifferencesPart } from "./parts/joining-differences"
import { lastSyncPart } from "./parts/last-sync"
import { offeredTextsPart } from "./parts/offered-texts"
import { otherDevicesPart } from "./parts/other-devices"
import { signOutPart } from "./parts/sign-out"
import { signedOutPart } from "./parts/signed-out"
import { syncStoppedPart } from "./parts/sync-stopped"

/**
 * The account screen from top to bottom, as in docs/projects/cloud-sync/screens.md.
 * Nobody needs to edit this list: each part belongs to the ticket named in its
 * file, which also says in which states it shows.
 *
 * | Ticket | Translation keys    | Also owns                                  |
 * | ------ | ------------------- | ------------------------------------------ |
 * | T25    | `account.session.*` | `data/account-context.ts`                  |
 * | T27    | `account.sync.*`    |                                            |
 * | T28    | `account.joining.*` | `joining-sheet.tsx`, `differences-page.tsx` |
 * | T29    | `account.leaving.*` | `sign-out-sheet.tsx`, `delete-sheet.tsx`   |
 * | T30    | `account.trouble.*` |                                            |
 *
 * A page of its own (the list of differences, the refused items) is one more
 * file in `src/app/account/`, wrapped in `accountRoute`.
 */
export const ACCOUNT_PARTS: readonly AccountPart[] = [
  accountDeletedPart,
  joiningFailedPart,
  copySetAsidePart,
  signedOutPart,
  identityPart,
  joiningPart,
  joiningDifferencesPart,
  syncStoppedPart,
  lastSyncPart,
  offeredTextsPart,
  signOutPart,
  otherDevicesPart,
  deleteAccountPart,
]
