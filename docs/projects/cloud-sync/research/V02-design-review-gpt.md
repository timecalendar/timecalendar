# Verdict

Not sound.
Restore, queue retries and the account boundary need changes before the first sync format ships.

## Findings

1. **Blocker. Restore can erase a field which a device still holds.** design.md:212–218, D11:28–32, D02:89.
   1. The backup at version 10 has event E with description “old” and colour blue. Phones A and B have both.
   2. A changes the description to “Bring the signed form”, uploads at version 11 and downloads through 11. Its queue is empty. B still has version 10.
   3. The server restores version 10 and changes epoch. B reconnects first, downloads, and changes only the colour to green. E is now version 11 on the new server.
   4. A downloads. E exists, so the design's absent-record repair does nothing. A, B and the server settle on “old” and green. Nobody wrote a competing description. X06's ids-client.ts:229–245 also skips the description because the *record* is newer than the backup. Its oracle explicitly excuses this at oracle.ts:205–209 and can excuse a value held by just one device at :255–266.

   Fix: keep each applied field's version and history on the device and expose them on the wire. Compare with the restored history per field, including clears. Repair the description while leaving green in place. Never treat a version reused after a restore as the same write. Require this result from the judge, including a device that misses two restores. With that fix, approve the P02 restore correction naming the allowed return of deleted items.

2. **Blocker. A stale browser tab can submit one student's queue to another student's account.** D08:29–47, D04:78–79, design.md:246–247.
   1. Alice leaves an unsent note in a trusted tab. The tab is suspended with a queued send and the old session number in memory. Alice signs out in another tab.
   2. Bob signs in in the second tab. The server now has Bob's session and the browser shares Bob's cookie. Alice's old tab wakes and runs its send before processing the sign-out signal.
   3. The web server forwards Alice's note with Bob's token. It matches Bob's account and can create a record there. Ignoring the old answer cannot undo the write. A Web Lock only orders sends and the tab can have been opened by the student, so script-driven closing is no guarantee.

   Fix: each account request carries the session generation the local store was bound to. The web server compares it with the authenticated cookie session before forwarding. Apply the same precondition to downloads. Invalidate the generation on sign-out and test a suspended, manually opened tab while another user signs in.

3. **Blocker. A confirmed account deletion can be undone by restore.** D10:43–56, 76–77, edge-cases.md:82, P05.
   1. A and B hold the account, and a backup holds the account and its notes. A deletes it, sees success and keeps its phone copy.
   2. The database fails before the job writes the deletion to the backup store. B has not opened the app. The Keycloak user and its sessions can still exist.
   3. An operator restores the backup and replays every entry in the deletion record. There is no entry. B's next sync can read and write the restored account. The same account and text are live again.

   Fix: fence the account against reads, sync and new starts when deletion begins. Record the intent durably outside the database being restored before reporting success, using the planned deletion bucket. Resume pending deletions after failure and replay them before serving traffic. P02's proposed exception can cover an item. P05 still requires the account to stay deleted.

4. **Blocker. Replacing a queue row can drop fields that the student never changed again.** design.md:205–211, D03:37–48, D02:41.
   1. A and the server have event E with title “Appointment” and no description. Offline A changes both in one save, to “Dentist” and “Bring the referral”. One queue row C covers both. A backup copy B inherits C and the text.
   2. A changes just the title again, to “Dentist Friday”. By the literal replacement rule it drops C and sends title-only C2 with `replaces: [C]`. The server accepts C2 and records C as replaced.
   3. B reconnects and sends C, which the server skips as a whole. B and the server have no description. A either diverges or loses the description when the server record is applied. The same issue covers the all-fields creation row. Keeping that row and rereading its values can send different bodies for C on A and B.

   Fix: before first send, freeze the field values, typing times and IDs of the operations being sent. Persist them through a crash and reuse them on retry. Coalesce only unsent fields independently. A supersession suppresses just the same field of the old operation, or an entire operation only if its replacement covers every field. Specify how a complete creation and its later patches are sent.

5. **Major. An acknowledged overlay can hide the final value on a later page.** design.md:174–188, 205–211, D03:45–48.
   1. A uploads title “Lab” at v3. Its response acknowledges the edit but ends at v2 because another record fills the first page. A keeps the acknowledged row.
   2. B pulls v3, changes the title to “Lab moved” at v4, and keeps that value. A's next page contains E at v4, the only surviving server version of E.
   3. If the retained row still masks the title when A applies that page, A advances to v4 and drops the row while showing “Lab”. Counts match. Polling sees no changes. The specification never says when a retained row stops masking a field.

   Fix: separate a retained receipt from an unacknowledged overlay. Settle results by operation and field, retire the mask before applying a page at or beyond its settled version, and keep only newer queued edits or an explicit refused draft on top.

6. **Major. Expiry of a merge receipt can bring back a removed calendar.** D05:35–39, design.md:75–77, 182–186.
   1. The server and A have subscription C. Offline B imported the same feed as subscription U. B sends the creation, the server merges it into C, and the reply is lost. B still holds U and its waiting change.
   2. A deletes C. The server keeps a tombstone for C. After 180 days it can forget that U was merged.
   3. B reconnects and sends the same creation. U has no marker and no live subscription matches the address, so it can be created. A later downloads U. No one added the calendar again after removal.

   Fix: keep an account-scoped alias from U to C for as long as a tombstone would live. A retry or late edit to U must resolve through C's deletion. A deliberate re-add uses a fresh ID. Define what happens to individual fields of a merged creation, including a custom name when C has never had one, before acknowledging the change.

7. **Major. The deletion recovery offer can miss the person who typed the text.** D02:61–75, design.md:185–186, screens.md:192–204, P02.
   1. A goes offline with event E. B adds “Bring both copies” to E, syncs and moves its cursor past the edit.
   2. A deletes E, syncs once and receives the only recovery offer under D02. A then closes its temporary web session. B next receives a tombstone, and its acknowledged edit no longer has a queue row.
   3. The server deletes the retained text after 30 days. B never gets the offer P02 requires on the device where the text was typed.

   Fix: carry enough information with the tombstone for B to recognise and save its unseen-by-deleter text before applying the deletion. Persist the recovery offer in the same transaction. Specify the same rule for cascaded tasks. The deleting device can also offer recovery.

8. **Major. Joining can discard text from two distinct personal events.** D04:50–66, screens.md:122–159, D09:61–62.
   1. A has an event “Révision” in the account. B, before joining, creates a different event with the same title, time and place, and the description “Bring Lina's notes”.
   2. A's event has its own description. B taps “Add” under “Nothing is deleted”, and both devices and the server keep only A's description. B's original is erased when the reserved copy expires, even if both devices remain in use.

   Fix: combine personal events only by stable ID. For conflicting fields under the same ID, state how D02 applies on first join, including values without trustworthy typing times. Keep any local text that falls outside the approved loss rules recoverable until the student dismisses it. Show which values need that action.

9. **Major. The delayed legacy delete still removes another person's calendar.** D05:41–53, edge-cases.md:90, P08.
   1. Two signed-out installs A and B hold the same anonymous token. A removes the calendar. The server adds a deletion request. B is away for 121 days.
   2. The new job deletes the row. B can no longer fetch its calendar even though it would be inside the ordinary 365-day retention. The deletion was caused by A.

   Fix: have the legacy route return successful removal for the caller without shortening retention on the shared row. Remove the new request column and 120-day branch. Keep ordinary expiry and the account-link exemption. The only behaviour lost is early cleanup driven by a token holder.

10. **Major. The empty fast path can hide a restore from the one device that can repair it.** design.md:166–175, D11:28–32, 90–91.
    1. A is fully synced at v12 and holds a new note. B holds v10. The server rolls back to v10 and changes epoch.
    2. A sends no changes, and no server records are above position 12. The fast path can return before checking the epoch. B has no new note to repair. A keeps sending the same request, leaving the server and B without the note.
    Fix: a single consistent read must validate account state, epoch and cursor bounds before returning an empty answer. An ahead cursor in the same epoch goes through the locked restore check. The empty path can still avoid a lock for a current account.

11. **Major. Class marks for separate calendars share one key.** D06:26–38, 50–54, 80–82, design.md:85–91.
    1. A and B share two subscriptions. Calendar C has class ID `1` for Maths. Calendar D has ID `1` for French, at a different time and place. A marks Maths as an exam. The server records it.
    2. B hides French. The same mark key now needs a different class copy, so D06 clears the older exam mark. After sync A loses its Maths mark, or a stale file can bind the shared record differently.
    Fix: scope class marks and lookup by stable subscription ID and imported class ID. Keep the subscription ID on link replacement. Remap its marks when two subscriptions merge and keep an ambiguous legacy mark unattached. These two classes are individually identifiable.

12. **Major. The 30-second limit defeats the 10-second return requirement.** design.md:63–66, P01.
    1. A syncs at 09:00:00 and leaves the app. B's new task commits at 09:00:04.
    2. A returns at 09:00:05. The foreground trigger is suppressed. A can stay open without editing and still lack the task at 09:00:15.
    Fix: on each return start or join a check that delivers already committed edits within ten seconds on a normal connection. Use a short debounce for duplicate lifecycle events and keep the empty read cheap.

13. **Major. The proposed P02 winner is stated more strongly than the rule can deliver.** D02:20–28, 39–53, 83–89, X06-disputed-rules.md:157.
    1. With steady clocks, A edits a title a short moment before B edits the same title. A sends immediately but its normal network trip takes longer than B's by more than the gap between the edits.
    2. Both devices had the old title. The server estimates each edit time as receipt time minus device age. It can rank A later, and both devices converge on A's earlier title. X06 reports “2 of 1,001 fields on a normal mobile network.”
    Fix the proposed P02 sentence before approval. “For concurrent edits to the same field, we normally keep the change estimated to have been made later. A clock change or uneven network delay can change which one wins.” Keep the separate rule that a change made after seeing a value can replace it.

14. **Major. The long phone session is missing the settings the Keycloak test depended on.** D07:36–51, D11:63–67, X04-keycloak-spike.md:115–121, 309–338.
    The test says `openid email` leaves a browser session, while `openid email offline_access` does not. Its tested settings are explicitly `offline_session_idle_timeout` and `offline_session_max_lifespan_enabled`. The current platform app-realm module configures `sso_session_idle_timeout` and `sso_session_max_lifespan` at main.tf:25–28. Implementing D07 as a change to those settings alone does not implement the tested flow.

    Fix: require phone `offline_access` and configure the realm's offline idle limit to 400 days with the offline maximum disabled. State the web setting and enforce its unticked 12-hour cap on the app server. Cap repeat uses of a refresh token at two transport retries, as X04:94–98 requires. Resolve D07:94–98 and design.md:408–409 by proceeding with shared security upgrades and pausing Apple sign-in on incompatibility. Treat an email-only opening as requiring the approved product fallback.

15. **Major. Sign-out can erase refused text after promising that it is in the account.** D03:47, D04:72–74, screens.md:229–259, P05.
    A types a long note. The server returns a valid response refusing its field. B and the server still hold the old text. A has no sendable rows, so a flush can succeed. The remove dialog says the data stays in the account and A confirms. Its only copy is erased, with no warning specific to the note.

    Fix: warn before confirming removal on phone or web if any queued, refused, or local-only edits will be erased, even after a successful flush. “This device still has 1 change the account could not save. If you remove the data, that change will be lost.” Replace “without overwriting anything” at screens.md:176–183 with “When you sign in again, TimeCalendar will send your changes and apply updates from your other devices.”

16. **Major. The calendar creation and repair messages omit the required proof of access.** design.md:83–95, 119–146, 212–214, D05:29–37.
    A imports a school calendar while signed out and has its token. A confirms joining an empty account and needs to create subscription C. The calendar match route stores nothing and returns no match. The sync field list offers only name, visibility and colour, so the server cannot prove the link. B can never download C if the server refuses that write. The same hole appears when a device repairs a subscription missing after restore.

    Fix: add an explicit calendar link operation to the sync contract. It carries the token as proof, outside the stored record fields. Verify it and create or recover the link and subscription in the same transaction. Return the canonical ID plus the link result. Define what the device does when an existing server calendar can no longer be linked.

17. **Major. A phone away for more than a day can miss the account deletion message forever.** D10:48–54, D07:56, edge-cases.md:149, P05.
    A deletes the account while B is offline. The job deletes the Keycloak user and the closed row expires. B reopens with an expired access token. X04-keycloak-spike.md:205–210 reports `invalid_grant` and “Offline user session not found” on refresh. B has no usable token left to receive the deletion result. It can only show a generic expired-session screen. Signing in via the same provider may get a new subject.

    Fix: give each enrolled device an opaque account-status credential, scoped to learning that its previous account was deleted. Keep a minimal deletion marker for as long as that credential is supported. A positive result must detach the old queue without erasing the phone's content. Define the UI when a device can no longer verify that status.

18. **Minor. Two descriptions of today's code are too broad.** design.md:10–12, 21.
    At TimeCalendar `02f4ed27`, screenshot-seed.ts:50–74 says “if (!isDevVariant()) return false” and inserts into userCalendars, personalEvents and checklistItems directly. Name this development-only writer among the bypasses. The reference CI workflow at ci-build-deploy.yml:463–469 does push images “without waiting for tests”, but is scoped. Platform's promotion runbook at :68–71 says “mobile-only merge publishes no main-<sha> at all”. Say preprod automatically picks up eligible server and web images before all checks finish, with no promise for every merge.

## What I tried to break and could not

- With matching epoch and IDs, an exact retry before receipt expiry and a late create for a deleted ID are covered by receipt deduplication and the tombstone. An empty device carries no implicit deletes.
- A locked account counter plus a consistent snapshot per page can keep committed versions in order. Separate pages need the cursor and overlay rules above.
- The reference worktree confirms token-only immediate deletion on main (calendar-v1.controller.ts:67–81), full-row personal event writes (personal-events/data/repository.ts:53–84), and the web's one-blob write with a silent storage fallback (workspacePersistence.ts:251–264). The platform's desired production tag predates #706.
- The proposed P03 correction fits both named surfaces. Approve it for the signed-in sidebar storage line and the existing signed-in deletion dialog. Keep the signed-out sidebar local-only and keep D12's placement test.

## What I did not check

This was a static review. I did not run the prototype, deploy, inspect live infrastructure, or test real providers, devices, browser storage, generated clients or release builds. The exact Apple, Expo and Keycloak behaviour beyond the checked sources still needs the described preprod and device tests.
