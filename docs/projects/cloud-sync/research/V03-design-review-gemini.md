# V03: Independent design review (Gemini)

## Verdict

**Sound with corrections.**
The core sync model, conflict rules, and rollout order are solid, but four blockers and seven majors in deletion, restore, Keycloak 26 sessions, web sign-out, and cross-document contradictions must be fixed before building.

## Proposed corrections to `product.md`

1. **P02, accepted loss:** Needs one addition. "The change made last" fixes the mismatch with D02, but `D02`:87-89 also accepts the earlier value winning after a clock jump, slow network race, or server restore. Under `product.md`:342 ("a typed text is lost in a case this document does not accept"), add: "In rare cases of a moved clock, a slow network, or a server restore, the earlier change can stay."
2. **P02, restore:** Sound once Finding 2 is fixed. "That a device still holds" already covers web-in-memory edits.
3. **P03, allowed places:** Sound, if it also covers notices on a synced item and the one-time notice after another device deletes the account (`screens.md`:172,196,306). Two more corrections are needed unless the design changes: `product.md`:91 (Finding 8b) and `product.md`:145-146 (Finding 8c).

## Findings

### 1. [blocker] Other devices never see `410 ACCOUNT_DELETED` after 5 minutes
**Where:** `D10`:46-54, `D07`:43,56, `design.md`:170,195, `product.md`:145-146, `screens.md`:306.
**Sequence:** Phone B last synced 10 min ago, so its 5-min access token is expired (`D07`:43). At T=0, Phone A deletes the account (`DELETE /v1/account`); the server keeps a `closed` row for 24h, and the job deletes the Keycloak user at T+1s (`D10`:48-50). At T+5m, Phone B wakes up, tries to refresh at Keycloak first, and gets `400 invalid_grant` ("Offline user session not found", `X04` 3.7). Per `D07`:56, Phone B treats this as "Session ended" and never reaches `POST /v1/sync`. Home shows "Synchronisation en pause" with `[Se reconnecter]` instead of signing out and saying the account is gone. Tapping `[Se reconnecter]` with Google or Apple creates a new Keycloak user and an empty account. On the web, step 3 deletes Redis sessions immediately, so signed-in browsers also never see `410`.
**Fix:** Issue an opaque `statusToken` to signed-in clients and store only its keyed hash in a `closed_account` table for 40 days (same window as `D10`:39). When refresh fails with `invalid_grant` (or a persisted browser's Redis session is gone), call a rate-limited `POST /v1/account/status` with `statusToken`; if `deleted`, sign out, keep local data on phones, and show "Ce compte a été supprimé." State in P05 that devices offline over 40 days fall back to "session ended."

### 2. [blocker] Server restore loses edits to existing items, and `base` has no client rule
**Where:** `design.md`:74,152,212-215, `D02`:49-54, `D11`:28-32.
**Sequence:** Backup runs at server `version=10` (Event E `title="Math"`, `version=8`). Phone A edits `title="Room 204"`, syncs (`version=11`), advances `position=11`, and drops its queue row (`D03`:43). Server restores to `version=10` (`epoch=E2`, `base=10`). Phone A downloads from position 0. `design.md`:213 only re-sends "an item absent on the server". Event E is present, so Phone A overwrites `"Room 204"` with `"Math"`. Even if an implementer compares fields, `base` is never used in any rule: without checking `oldPosition > base` and sending `seen = base`, a stale device (`oldPosition <= base`) revives old values, or a second ahead device overwrites the first device's repair (if `seen = currentPosition`, `stored.version > change.seen` is false).
**Fix:** Add to `design.md`:213 and `D11`:29: "On an `epoch` change, keep `oldPosition` before downloading. Queue absent non-deleted items as repairs (`at: null, seen: 0`). If `oldPosition > base`, also queue any field of an existing item that differs from the download as a repair with `at: null, seen: base`. If `oldPosition <= base`, accept the server value for existing items."

### 3. [blocker] `D07` omits `offline_access`, misstates Keycloak 26 limits, and risks a shared-PC SSO leak
**Where:** `D07`:41-42, `D08`:33-45.
**Proof:** In Keycloak 26 (Keycloak Server Administration Guide, Session and Token Timeouts), standard SSO sessions always enforce `ssoSessionMaxLifespan` (default 10h) and have no "no absolute limit" option; only **offline sessions** (`scope=offline_access`) have `offlineSessionIdleTimeout` and `offlineSessionMaxLifespanEnabled=false`. `D07`:41-42 never mentions `offline_access`. Worse, if unticked web sign-in ("Rester connecté" off) requests `openid email` without `offline_access`, `X04` 3.3 showed Keycloak leaves a live `KEYCLOAK_IDENTITY` browser cookie. On a library computer left open (or with Chrome tab/session-cookie restore), once TimeCalendar's 12h Redis session expires or Redis resets, the next user clicking Sign In is silently signed into the previous student's account by Keycloak.
**Fix:** Specify in `D07`:41-42 and `D08`:33 that mobile and web (both ticked and unticked) request `offline_access` (leaving no `KEYCLOAK_IDENTITY` cookie, `X04` 3.3), set realm `offlineSessionIdleTimeout=400d` and `offlineSessionMaxLifespanEnabled=false`, set `client_offline_session_idle_timeout=30d` on `app`, and enforce the 12h cap and revocation in Redis.

### 4. [blocker] Apple deletion re-auth can delete the wrong account, and revocation wiring is missing
**Where:** `D07`:69-72, `design.md`:269-286.
**Sequence:** On a shared iPad, Student A (`sub=A`) taps Delete, then `[Continuer avec Apple]`. Because mobile uses `offline_access`, there is no Keycloak browser session (`X04` 3.3). Apple's sheet authenticates Student B (`sub=B`) and returns a valid Keycloak token for `B`. Sending that token to `DELETE /v1/account` deletes Account B instead of A.
**Proof (missing config):** Apple's `POST https://appleid.apple.com/auth/oauth2/v2/revoke` (developer.apple.com) requires `client_id` and a `client_secret` JWT signed with the Apple `.p8` private key. Reading the Apple token via Keycloak `/realms/{realm}/broker/apple/token` requires `store_token=true`, client role `broker/read-token`, and `--features=identity-brokering-api:v2`. None of these four appear in `D07` or `design.md`:269-286 (`server/` has no `.p8` key).
**Fix:** Require the client to check `newToken.sub === currentSession.sub` before calling `DELETE /v1/account`. Add `store_token=true`, `broker/read-token`, `--features=identity-brokering-api:v2`, and the sealed `.p8` key for `server/` to `D07` and `design.md`.

### 5. [major] Web sign-out cannot "close other tabs", and open tabs block IndexedDB deletion
**Where:** `D08`:44-45, `product.md`:141.
**Proof:** Per HTML Living Standard / MDN (`Window.close()`), scripts can only close tabs opened via `window.open()`. Per W3C IndexedDB 3.0 (`IDBFactory.deleteDatabase`), `deleteDatabase()` fires `blocked` and does not complete while any other tab holds an open handle. On a shared PC with two open tabs, signing out in Tab 1 leaves Tab 2 showing the timetable and prevents erasing the account's IndexedDB database.
**Fix:** Replace "closes other tabs" in `D08`:44 with: "broadcasts sign-out via `BroadcastChannel` (with `localStorage` fallback) so other tabs wipe memory, close their Dexie handles (also on `onversionchange`), and render the signed-out screen before deleting IndexedDB."

### 6. [major] `sign-out-others` breaks with `logoutUser` and lacks Redis access from `server/`
**Where:** `design.md`:38-42,126,279, `D07`, `D08`, `D10`:48.
**Proof:** Keycloak `POST /admin/realms/{realm}/users/{id}/logout` (`logoutUser` in `X04` 3.3) ends every session, including the caller's. In Keycloak 26 Admin REST API, keeping the caller signed in requires reading `sid` from the caller's token, listing `GET /users/{id}/sessions` and `GET /users/{id}/offline-sessions/{clientUuid}` per client, and deleting each other session via `DELETE /sessions/{id}` (`?isOffline=true` for offline). Also, in `platform` `timecalendar-production/values.yaml`, `frontend` has no `REDIS_URL`, and `design.md`:38-42 has no link from `server/` to web sessions in Redis.
**Fix:** Specify `sid` extraction, per-session Keycloak deletion, `REDIS_URL` on `web/`, and a shared Redis `sub -> sessionIds` index for both `sign-out-others` and `D10`:48.

### 7. [major] Keeping `closed_at` on `account` breaks schema-enforced cascade deletion
**Where:** `design.md`:74,255, `D10`:46-50.
**Proof:** `design.md`:255 states that deletion is enforced by foreign-key `ON DELETE CASCADE`. Because `D10`:46 keeps the `account` row for 24h (setting `closed_at`), `ON DELETE CASCADE` does not run during step 2; any future table referencing `account(id)` keeps user data for 24h or until a stuck job finishes.
**Fix:** Store closed markers in a separate `closed_account` table so step 2 runs `DELETE FROM account` immediately and `ON DELETE CASCADE` actually enforces erasure.

### 8. [major] Direct contradictions across documents and `product.md`
- **(a) Apple extension vs Keycloak upgrades:** `design.md`:409 says "Apple sign-in is switched off, not the upgrade"; `D07`:94 says "Apple sign-in waits, and so does the upgrade." Pick one, and note that removing the JAR while the `apple` IdP remains in the realm breaks Keycloak startup unless removed in Terraform first.
- **(b) Empty device + empty account:** `product.md`:91 ("A device with nothing on it asks nothing") and `D04`:36 ("The device holds nothing the account lacks -> Joins without a question") contradict `screens.md`:120 ("The device is empty, and so is the account -> 'Ce compte est vide' sheet") and `product.md`:124. Fix `D04`:36 to "The account already exists and the device holds nothing it lacks", and update `product.md`:91.
- **(c) Web account deletion data:** `product.md`:145-146 ("Each device keeps its own copy") and `D10`:53 contradict `screens.md`:308 ("On the web, the data of the browser is removed with the account"), and leave another persisted browser unspecified when deletion happens on a phone. Clarify both and amend P05 if web always removes.

### 9. [major] Paused-sync screen falsely promises "without overwriting anything"
**Where:** `screens.md`:177-184.
**Proof:** The screen tells students edits will be sent on reconnect "sans rien écraser" / "without overwriting anything." Under `D02`, a later edit on this phone overwrites an earlier edit to the same field made on another device, and a deletion wins.
**Fix:** Replace with "Vos modifications restent sur ce téléphone et seront fusionnées quand vous vous reconnecterez." / "Your changes stay on this phone and will merge when you sign in again."

### 10. [major] `expo-secure-store` collides with Android backup plugin, and 30-day copy leaks into backups
**Where:** `D04`:64, `D11`:66, `mobile/plugins/with-android-backup.js`:24-27, `mobile/app.config.ts`:199-203.
**Proof:** `with-android-backup.js` sets custom `fullBackupContent` and `dataExtractionRules` allowing `file:SQLite/` and `file:mmkv/`. Per Expo docs (`docs.expo.dev/versions/latest/sdk/securestore/`), `expo-secure-store`'s default `configureAndroidBackup: true` edits those manifest attributes and conflicts with custom backup rules. Also, both iOS iCloud (`Documents/SQLite`, `Documents/mmkv`, no `NSURLIsExcludedFromBackupKey`) and Android Auto Backup copy SQLite and MMKV, so saving the 30-day "copy set aside" there violates `D04`:64 ("never in a system backup").
**Fix:** Configure `["expo-secure-store", { "configureAndroidBackup": false }]` in `app.config.ts`, and store the 30-day copy outside SQLite/MMKV (Android `no_backup/`, iOS `Library/Application Support` with `NSURLIsExcludedFromBackupKey`).

### 11. [major] Dismissed exam mark returns after two school-feed ID changes
**Where:** `D06`:38,50-54.
**Sequence:** Class `Math` (`UID-1`) is marked `exam="marked"` (`classMark[UID-1]`). Feed recreates it as `UID-2`; `UID-1` matches by Rule 2/3. Student dismisses exam; app writes `classMark[UID-2] = { exam: "dismissed" }`, leaving `UID-1` untouched. Feed recreates it as `UID-3`. Both `UID-1` and `UID-2` match `UID-3` by the same rule; tie-breaker `D06`:38 ("smaller key") picks `UID-1` and revives the dismissed exam.
**Fix:** Extend `D06`:52-53 so changing or clearing `exam` updates or clears every `classMark` matching that class, not only unhiding.

### 12. [minor] Code mismatches and unspecified implementation details
- **1 MB body limit (`design.md`:108):** `server/src/config/configure-main-app.ts`:16-23 has no global body-size raise, so Express defaults to 100 kB. Mount `json({ limit: "1mb" })` on `POST /v1/sync`.
- **First screen (`product.md`:106, `D12`:26 vs `screens.md`:29):** `mobile/src/app/onboarding/index.tsx` opens `WelcomeScreen` (carousel), not `SchoolPickerScreen`. Align the text to say "school picker of first launch."
- **Calendar rename (`edge-cases.md`:93 vs `D05`:28):** Marked `Impossible` ("changes for nobody else"), false for unsigned-in users and v4.0/web today (`mobile/.../rename.ts`:14 and `web/.../calendarServerFns.ts`:104 call `PATCH /v1/calendars/:token`). Change to `Covered (signed-in only)` and state whether unsigned-in clients still call `PATCH`.
- **Phone calendar migration (`design.md`:223 vs `mobile/src/db/schema.ts`:101):** Lists 3 phone data moves but omits separating `subscription_id` from `server_calendar_id` (still needed for push and activity logs) and preserving web `color` on `user_calendars`.
- **24-month inactivity email (`D10`:34 vs `design.md`:74,278):** `account` stores no email and `server/` has no documented Keycloak email fetch or `mail.timecalendar.app` SES sender wiring (required for Apple Private Relay).
- **Restoring the 30-day copy (`D04`:64 vs `screens.md`:247):** Unclear whether "Remettre les données d'avant le 12 mars" clears `lastAccountId`/`position` (otherwise re-signing in silently merges it) or warns about unsent edits.

## What I tried to break and could not

- **Drizzle SQLite OTA rollback (`D11`:70):** Checked `mobile/src/db/migrate.ts` and `drizzle-orm` `sqlite-core/dialect.js`:660; `lastDbMigration.created_at < folderMillis` safely skips older migrations when migrations only add.
- **Pre-registration email takeover (`D07`:39):** Verified against Keycloak 26.7+ email-first registration (`X04` 3.4); attacker cannot set a password before verification.
- **Calendar hard-delete rollout order (`D05`:45):** Verified in `platform` `timecalendar-production/values.yaml` that production runs `main-c7e9d910` (before `#706`), so shipping delayed delete first protects installed apps.
- **Per-account cursor monotonicity (`D01`:35-38):** Locking the `account` row (`FOR UPDATE`) with `REPEATABLE READ` prevents gaps and concurrent cursor inversions.
- **iOS `ASWebAuthenticationSession` cookies:** `expo-web-browser` defaults `preferEphemeralSession: false` (shares Safari cookies); `screens.md`'s manual-return path safely covers separate-browser mail links too.

## What I did not check

- Live production/preprod databases, Keycloak cluster, Postgres version, or support mailboxes.
- Real Google/Apple consoles, the Apple extension JAR on Keycloak 26.8.4, or physical iOS/Android devices.
- Running the spike/simulator code in `research/X01-X06`, or `roadmap.md` and `epics/`.
