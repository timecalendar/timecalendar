# Local vs. Cloud Sync & Sharing Strategy

Status: Locked for Release 1 (standalone local-only) and blueprint for v2 validation.
Codebase baseline: verified against `origin/main` (including PR #692 backend calendar rename on Web and PR #693 `@timecalendar/design` and `web/src/app/` refactor).

## 1. Current Data Inventory (Mobile vs. Web vs. Server)

TimeCalendar currently operates without user accounts. Every client stores its own calendar tokens and personal overlays locally, while the NestJS / PostgreSQL backend stores upstream school calendar feeds, parsed event snapshots, change logs, and device-bound push notification subscriptions.

### 1.1 Student Data Matrix

| Data type | Mobile (`mobile/`) | Web (`web/`) | Server (`server/`) | Notes |
|---|---|---|---|---|
| **Calendar subscriptions & tokens** | SQLite `user_calendars` in `timecalendar.db` (`id`, `token`, `name`, `schoolName`, `schoolId`, `lastUpdatedAt`, `createdAt`, `visible`) | `localStorage` key `tc_web_workspace_v1` (`calendars[]`: `id`, `token`, `name`, `color`, `visible`, `schoolId`, `schoolName`, `lastSyncedAt`; `MAX_CALENDARS = 12`) | PostgreSQL `Calendar` (`id`, `token`, `name`, `url`, `schoolId` relation ID, `schoolName`, `customData`, `lastUpdatedAt`, `syncPlannedAt`, `lastAccessedAt`, `createdAt`, `updatedAt`, `deletedAt` soft delete) | Both Mobile (`rename.ts`) and Web (`renameCalendarFn`, PR #692) call `PATCH /v1/calendars/:token` and converge `name` on sync. `visible` (Mobile & Web) and `color` (Web) are client-only. |
| **Synced events cache** | SQLite `calendar_events` (transactionally cleared and reinserted on `POST /calendars/sync`; soft-references `user_calendar_id`) | `tc_web_workspace_v1.eventCache` (map keyed by `token`; on `localStorage` quota overflow, retries saving without `eventCache`, and keeps the workspace in memory only for that visit if storage remains unavailable) | PostgreSQL `CalendarContent` (JSON `events[]`) + `CalendarSubject` (default feed colors per `Calendar`) | Fully rebuildable from the server via `POST /calendars/sync`. |
| **Subject customization** | SQLite `subject_overrides` (`normalizedKey`, `rawTitle`, `customTitle`, `customColor`, `emoji`, `note`, `updatedAt`) | `tc_web_workspace_v1.subjects` (map keyed by `normalizeSubjectKey(rawTitle)`: `rawTitle`, `customTitle`, `customColor`, `emoji`, `note`; no `updatedAt` yet) | None | Local-only user data. Both clients use the same `normalizeSubjectKey` algorithm (NFC, strip zero-width `U+200B`/`U+200C`/`U+2060`/`U+FEFF`, collapse whitespace, trim, lowercase). |
| **Tri-state exam overrides** | MMKV `examOverrides.set` JSON (`forcedUids`, `dismissedUids`, `forcedSubjects`, `dismissedSubjects`) | `tc_web_workspace_v1.examOverrides` (same four arrays and precedence: occurrence > subject > auto) | None | Local-only user data. Survives synced event drop+replace. |
| **Hidden events** | MMKV `hiddenEvents.set` JSON (`uidHiddenEvents`, `namedHiddenEvents`) | Not yet implemented (planned on Web's independent parity track) | None | Local-only user data. No server backup. |
| **Personal events** | SQLite `personal_events` (`uid` UUID PK, `title`, `color`, `startsAt`, `endsAt`, `exportedAt`, `location`, `description`) | Not yet implemented (planned on Web's independent parity track) | None | Local-only user data. Timestamps stored as canonical UTC ISO-8601 text. |
| **Event checklists** | SQLite `checklist_items` (`uuid` PK, `eventUid` soft ref, `content`, `isChecked`, `order`, `createdAt`, `updatedAt`, `deletedAt`) | Not yet implemented (planned on Web's independent parity track) | None | Local-only user data. Hard-deleted on Mobile (`deletedAt` is retained only for legacy Flutter import fidelity). Soft `eventUid` survives `calendar_events` drop+replace. |
| **Activity logs & read state** | SQLite `activity_logs` (cached `CalendarLog` rows by server `id`) + singleton `activity_state` (`lastReadAt` server clock, `unreadCount`, `lastSuccessfulRefreshAt` device clock, `olderPageCursor`, `olderPageComplete`) | Not yet implemented | PostgreSQL `CalendarLog` (queried via `POST /v1/calendar-logs/search`, pruned after 1 year by `PruneCalendarLogJob`); no server-side read state | Log history is rebuildable from server within the 1-year retention window. Read watermark (`lastReadAt`) and unread badge state live only on Mobile. |
| **Push notification subscriptions** | MMKV `notifications.frequency`, `notifications.nbDaysAhead`, `notifications.isActive`, `notifications.sync.dirty`, `notifications.sync.generation`, `notifications.permissionRequested` | Not applicable | PostgreSQL `NotificationSubscription`, `FcmNotificationChannel` (unique `token`), `calendar_notification_subscription` join table (updated via `PUT /notification-subscription`), plus fan-out pipeline tables (`NotifyFanoutCursor`, `SubscriberCalendarLog`) | Strictly device-bound to one FCM registration token. |
| **Local class reminders** | MMKV `classReminders.prefs.v1` JSON (`enabled` false by default, lead times, evening briefing settings, `onboardingPromptDismissed`) | Not applicable | None | Scheduled strictly on-device from local synced/personal events, exam overrides, and checklists. |
| **UI, search, assistant & onboarding prefs** | MMKV `settings.*` (theme, language, timezone, lastManualTimezone, showWeekends, calendarView, calendarZoomPixelsPerHour), `navigation.startupTab`, `changelogSeenVersion`, `onboarding.*`, `schoolSelection.*`, `search.recentQueries`, `feedback.lastEmail`, caches (`rq.schoolSelection.cache`, `exportGuides.lkg.v1`), dev controls (`backendEnvironment.*`), plus SQLite `legacy_migration_run` / `legacy_migration_report_outbox` | `tc_web_workspace_v1.preferences` (`view`, `sidebarOpen`), `localStorage` `AssistantContextData` (export assistant session), `sessionStorage` dismissal flag for `OpenInAppBar` | None (except one-time anonymous v3-to-v4 migration telemetry in `MigrationReport`) | Mix of device-local UI prefs, ephemeral caches, and migration bookkeeping. |

### 1.2 Clarification: `"backend-bound"` in Mobile Storage Does Not Mean Cloud-Synced

In `mobile/src/storage/index.ts`, every MMKV key in `STORAGE_KEY_CLASSIFICATION` is tagged as `"environment-independent"`, `"reset-control"`, or `"backend-bound"`. Similarly, `mobile/src/db/reset.ts` (`resetBackendDatabaseWith`) clears all seven operational SQLite tables (`checklist_items`, `activity_logs`, `activity_state`, `calendar_events`, `user_calendars`, `subject_overrides`, `personal_events`).

`"backend-bound"` means **cleared when a developer switches backend environments** (production, preproduction, local) so schedule data from one environment does not bleed into another. It does **not** mean "synced to or backed up on the server." Irreplaceable local-only keys (`hiddenEvents.set`, `examOverrides.set`) and local-only SQLite tables (`personal_events`, `checklist_items`, `subject_overrides`) are included in that reset because they reference calendars belonging to the active environment, even though no server copy exists.

### 1.3 How the Server Models `Calendar` and `token`

- **One token per import, no URL deduplication:** `POST /calendars` (`CalendarSyncService.createCalendar` in `server/src/modules/calendar-sync/services/calendar-sync.service.ts`) mints a brand-new `nanoid()` token and inserts a distinct `Calendar` row every time, without deduplicating on `url`. Two devices importing the exact same school iCal URL receive two independent `Calendar` rows and two independent tokens.
- **Token possession grants rename authority:** `PATCH /v1/calendars/:token` (`CalendarV1Controller.renameCalendar` in `server/src/modules/calendar/controllers/calendar-v1.controller.ts`) updates `calendar.name` with token possession as the sole authorization (last write wins).
- **Downstream coupling with Activity and sync:** `calendar.name` is projected into `CalendarLog` / Activity responses (`CalendarLogService`) and returned by `POST /calendars/sync`. Both Mobile and Web converge their displayed calendar name to the server value on sync (wired on Web in PR #692).
- **Single-device safety boundary:** Mutating `calendar.name` via token possession is safe **only** while each `Calendar.token` stays owned by a single user/device. Sharing a raw `Calendar.token` with another person (such as through Web's existing `/c/:token` route and share-link actions in `web/src/modules/calendar/` and `web/src/modules/public-calendar/`) lets any recipient overwrite `calendar.name` for everyone holding that token and leaks renames into the owner's Activity history.

---

## 2. Locked Product Principles & Release Strategy

These product decisions are locked and govern both Release 1 shipping scope and future v2 design:

1. **Release 1 ships standalone and local-only.**
   Ship Mobile and Web as standalone, single-device, local-only apps first. Hide every share and sync UI surface (copy-share-link menu actions, shared-calendar import tabs, and `/app#import=<token>` entry points) and disable the raw-token `/c/:token` public share route until v2 sharing and sync are validated and built on dedicated read-only tokens. Keeping raw `Calendar.token` unshared ensures token-authorized `PATCH /v1/calendars/:token` remains strictly single-device owned.
2. **Mobile and Web evolve on independent tracks.**
   Full Web feature parity (hidden events, personal events, checklists) is planned on Web's own roadmap and does **not** block the Mobile release.
3. **Anonymous, local-first forever.**
   Never require Sign in with Apple, Sign in with Google, or any mandatory account creation to use TimeCalendar. All core scheduling, customization, and offline features remain usable anonymously on-device.
4. **OS-native backup instead of manual `.json` file export.**
   For same-OS phone replacement, rely on iOS iCloud Device Backup and Android Auto Backup rather than building manual `.json` export/import flows. (Before Mobile GA, verify Android `allowBackup` / backup rules and confirm `timecalendar.db` and MMKV storage are included cleanly while excluding rebuildable caches where appropriate.) Native cloud stores (Apple CloudKit, Google Drive `appDataFolder`) or an optional TimeCalendar Workspace can be evaluated later as needed.
5. **Standard server storage (no E2EE) when cloud sync ships.**
   When optional cloud sync launches in v2, use standard server storage: TLS in transit, encrypted-at-rest PostgreSQL, explicit opt-in, and 1-click cloud deletion. Avoiding client-managed E2EE prevents irreversible lockout from lost keys and enables clean server-assisted merging and recovery.
6. **Opt-in privacy for all future sharing.**
   Personal events, checklists, and subject notes are **off by default** in every share flow and must never be leaked silently. Any future share flow that allows including personal layers must require explicit opt-in checkboxes paired with a clear recipient preview so users can intentionally share those layers with partners, close friends, or family.

---

## 3. Simulated Student Research Hypotheses & Real-User Validation Plan

> **Important methodological caveat:** The points below summarize convergent hypotheses and tensions surfaced across two rounds of 3-model simulated student interviews. They are **simulated hypotheses, not empirical evidence**. No v2 sync or sharing backend should be built until these hypotheses are validated with real TimeCalendar users.

### 3.1 Convergent Hypotheses and Product Tensions

1. **Sharing vs. syncing conflation (Job A vs. Job B):**
   Students appear to separate two fundamentally different jobs: **Job A** (sharing availability or a clean class schedule with *other people*) and **Job B** (keeping *their own* devices in sync, such as phone + laptop or phone + tablet). Using one "share link" mechanism for both creates privacy anxiety and confuses what recipients can see or edit.
2. **The browser storage trap:**
   Copy such as "Stocké localement" / "Stored locally" is easily misread as "available offline" rather than "ephemeral browser storage that disappears if site data is cleared." Students routinely clear cookies and site data to fix broken ENT/Moodle/CAS logins, or switch between personal laptops and university/library machines, risking silent wipeout of `tc_web_workspace_v1`.
3. **The iCloud misconception:**
   Many Apple users assume iCloud automatically keeps their iPhone and iPad in live sync. In reality, standard iOS iCloud Device Backup only restores data onto a replacement device during OS setup; it does not synchronize ongoing edits across two active Apple devices (which requires CloudKit or an app sync backend).
4. **Manual recovery codes fail in student workflows:**
   Signal-style 16-character recovery codes create onboarding friction and fail at recovery time. Simulated personas consistently predicted screenshotting the code, deleting the screenshot during routine storage cleanup (or losing it alongside a lost phone), and abandoning recovery.
5. **Sharing splits into three distinct jobs with conflicting rules:**
   - **Free/Busy ICS for alternants and parents:** Apprentices (alternants) and parents often want an external calendar feed (Outlook, Google Calendar, Apple Calendar) showing when the student is busy or in class, without university course codes, room clutter, or personal details.
   - **Forkable or live promo template for délégués:** Class representatives (délégués) want to share renamed subjects and clean colors with classmates. However, they hesitate to broadcast exam dates unless exam layers are explicitly opt-in and clearly attributed ("marked by creator, not official university feed") due to fear of blame if a date or room changes.
   - **Explicit opt-in personal sharing for partners, close friends, or family:** Close contacts sometimes want to see personal events, checklists, or notes alongside classes, which only works safely with explicit opt-in toggles and a preview of exactly what the recipient will see.

### 3.2 10-Minute Real-Student Interview Guide (5 to 8 Users)

Run 5 to 8 short interviews (10 minutes each) with current TimeCalendar students before designing or building v2 sync/sharing APIs. Aim for a mix of iOS and Android users, at least 2 desktop/Web users, at least 1 or 2 alternants or tablet+phone users, and 1 délégué if reachable.

| Time | Focus | Core questions |
|---|---|---|
| **0:00-1:00** | Context & devices | Which devices do you check your timetable on during a normal week (phone, laptop, tablet, work PC)? Which one do you customize on? |
| **1:00-4:00** | Multi-device sync & loss (H1, H4) | Have you ever changed phones or switched between phone and laptop with TimeCalendar? What happened to your renamed subjects, hidden classes, or personal events? If you lost your only phone or switched between iOS and Android with no second device handy, what would you expect to recover? Separately, if you could link your phone and laptop without creating an account, what feels natural (QR scan, 6-digit code, something else)? |
| **4:00-6:00** | Browser storage & backup mental model (H2) | Show the Web app banner/settings state: if it says your schedule is "stored locally in this browser," what do you expect to happen if you clear cookies for ENT/Moodle or open TimeCalendar on another browser? On iPhone/Android, what do you think iCloud / Google backup does for your app data? |
| **6:00-9:00** | Sharing jobs & privacy boundaries (H3) | Think of the last time someone asked for your schedule (classmate, partner, parent, manager). How did you send it (screenshot, copy link, Outlook)? What would you *never* want them to see? If a délégué shared a cleaned-up timetable, would you want their exam flags automatically or opt-in? |
| **9:00-10:00** | Priority check | Between (a) syncing phone and laptop automatically, (b) sharing a clean timetable with classmates, and (c) exporting Free/Busy to Outlook/Google Calendar, which one would you actually use this semester? |

#### Validation Criteria Before Starting v2 Engineering

- **H1 (Cross-device sync demand):** Confirm which device pairs dominate (e.g., iPhone <-> Windows/Mac browser vs. iPhone <-> iPad) and whether users customize on both devices (requiring real merge) or mainly view on one.
- **H2 (Web storage fragility):** Confirm whether Web users actually lose `localStorage` data or misunderstand "local storage," informing how aggressively Web should warn before v2 sync exists.
- **H3 (Sharing job priority):** Confirm which sharing variant (Free/Busy ICS, promo template, or close-circle personal sharing) has real pull first, rather than building all three simultaneously.
- **H4 (Anonymous trust & pairing):** Confirm that zero-account QR / 6-digit pairing feels intuitive and trustworthy, and measure whether users expect any recovery path when a single device is lost or switched cross-OS (iOS <-> Android).

---

## 4. Future v2 Architecture Blueprint (Sync & Sharing)

This blueprint defines the target architecture once real-user interviews validate v2 scope.

### 4.1 Three-Bucket Data Classification

| Bucket | Owning Entity | Contents | Sync & Sharing Policy |
|---|---|---|---|
| **1. Must stay device-local** | Client device only | FCM push token & `NotificationSubscription` binding; local OS class reminder schedules & permission flags; offline `calendar_events` and `activity_logs` caches; Activity device-clock `lastSuccessfulRefreshAt` and pagination cursors; dev backend environment selector/reset journal; legacy Flutter migration tables; transient UI state (`sidebarOpen`, banner dismissals, onboarding prompts, zoom/density). | Never synced across devices; never shared. Each device registers its own push channel and schedules its own local reminders from synced workspace data. |
| **2. Syncable user-workspace state** | New `Workspace` entity (never `Calendar`) | Subscribed calendar list (tokens, per-workspace alias, color, visibility); `subject_overrides` (normalized key, custom title/color/emoji/note, `updatedAt`); tri-state `exam_overrides`; `hidden_events` (`uidHiddenEvents`, `namedHiddenEvents`); `personal_events`; `checklist_items`; optionally Activity `lastReadAt` (server clock) and portable prefs (`showWeekends`). | Synced across the user's paired devices only when the user explicitly opts in. Personal layers stay private unless explicitly opted in through a dedicated `CalendarShare`. |
| **3. Shared institutional calendar state** | Server `Calendar` & catalog entities | Upstream iCal URL (`Calendar.url`, which may contain private or credential-bearing student URLs), `CalendarContent` parsed events, `CalendarSubject` default feed colors, `CalendarLog` change history, `CalendarFailure` sync diagnostics, `School` / `SchoolGroup` metadata. | Managed by the server sync pipeline and decoupled from private workspace overlays. `Calendar.url` is treated as confidential source metadata: never exposed in share projections and never deduplicated across different users. |

**Why user state must attach to `Workspace`, never to `Calendar`:**
1. `Calendar` represents one upstream iCal subscription and its server-side fetch cache. Personal events, checklists, and global subject overrides span multiple calendars and survive removing or re-importing a school feed.
2. Attaching personal overrides to `Calendar` would leak private data if a calendar reference is ever shared or reused.
3. Moving per-user display aliases onto `Workspace` also decouples user renames from `Calendar.name`, eliminating last-write-wins rename collisions if a feed is ever shared.

### 4.2 Recommended v2 Sync Model

- **Anonymous `Workspace` on NestJS / PostgreSQL:** Opt-in creation with standard TLS in transit, encrypted-at-rest database storage, and a 1-click "Delete my cloud workspace" action that purges server-side workspace data while leaving local device data intact (or optionally resetting locally).
- **Zero-account QR / 6-digit pairing:** To link a second device (especially phone <-> laptop or phone <-> work PC), the primary device displays a short-lived QR code and a 6-digit fallback pairing code. Because a 6-digit code gates personal events, notes, and checklists, the fallback must enforce: short expiry (2 to 5 minutes), single-use redemption, strict rate limiting with bounded online attempts before invalidation, and explicit confirmation on the already-paired device (identifying the requesting device/browser) before issuing a revocable per-device workspace session token.
- **Optional cross-OS recovery:** Same-OS phone replacement continues to work via OS-native device backup. For cross-OS moves (iOS <-> Android) or browser-only users, evaluate an optional anonymous Passkey (stored in Apple Passwords / Google Password Manager / 1Password) or a strictly optional recovery method tucked inside advanced settings, never forced during onboarding.
- **Additive, reversible first-time merge:** When pairing two previously independent devices that both already hold local data, preview and merge safely instead of silently overwriting one side:
  1. **Auto-deduplicate identical school feeds conservatively:** Match subscriptions within the same user's pairing flow using conservative URL normalization (preserving query tokens or auth parameters that identify a student's feed) resolved server-side from each device's token. Keep one canonical `Calendar.token` for the workspace (preferring the Mobile device's active token when present so existing FCM push subscriptions and Activity log continuity stay intact, or migrating the `NotificationSubscription` onto the kept token).
  2. **Additive union with lossless conflict preservation:** Combine distinct `personal_events` (by `uid`), `checklist_items` (by `uuid`), and `hidden_events` sets so no unique item is dropped. Resolve `personal_events` collisions first: if the same `uid` appears on both devices with different content (for example after an OS backup restore, regardless of equal or missing `updatedAt`), preserve both as separate copies by assigning a new UUID to the incoming device's event and remapping `checklist_items.eventUid` from that same incoming device before comparing checklists. Next, compare `checklist_items` by `uuid`: if two entries share a `uuid` with different content or now point to different `eventUid` parents, assign a new `uuid` to the incoming checklist so both copies remain attached to their respective events. Note that first-time merge between two independent stores cannot infer prior local deletes (an item deleted on one device before pairing may reappear if still present on the other); explicit delete tombstones take effect once both devices are paired.
  3. **Prompt on exam override conflicts:** Ask the user explicitly only when device A forces an exam and device B dismisses the exact same UID or normalized subject key.
  4. **Coarse choice for conflicting subject styles:** When both devices customized the same subject differently, offer a coarse resolution ("Keep Phone styles", "Keep Web styles", or "Keep most recently edited" using the timestamp precedence defined in Section 4.3) rather than forcing field-by-field conflict resolution across dozens of courses.
  5. **Genuinely reversible full undo:** Persist local pre-merge snapshots on both devices and a server-side pre-merge workspace revision (including prior `NotificationSubscription` calendar bindings) before committing the first merge. Triggering undo executes one full rollback: restore the server workspace revision and any migrated `NotificationSubscription` binding, mark the newly paired device's session as `merge_undone` (blocking any further writes immediately), and restore the initiating device to its pre-merge state. If the other device was offline when undo ran, its next sync attempt receives the `merge_undone` status so it automatically restores its local pre-merge snapshot and clears its sync credentials. Undo is complete server-side once the revision and bindings are restored and the session is marked `merge_undone`, and complete on each device once its local snapshot is restored.

### 4.3 Migration Hygiene During Standalone Web Parity

While Web builds hidden events, personal events, and checklists independently of v2 sync, both clients must follow four schema rules so future sync can adopt existing local stores with zero destructive migrations:

1. **Identical domain shapes:** Keep field names, nullable semantics, and `#RRGGBB` uppercase hex colors aligned between Mobile (`mobile/src/db/schema.ts`, `mobile/src/storage/index.ts`) and Web (`web/src/modules/calendar/store/workspacePersistence.ts`).
2. **Standard UUID identifiers with safe handling of existing IDs:** Generate RFC 4122 UUIDs for all newly created user-authored entities (`personal_events.uid`, `checklist_items.uuid`, `SavedCalendar.id`) on both platforms. Because Web currently falls back to `cal-...` IDs when `crypto.randomUUID` is unavailable, future migrations must either preserve existing client IDs as opaque strings or remap parent IDs and soft references (such as `checklist_items.eventUid`) atomically together.
3. **Single canonical `normalizeSubjectKey` behavior:** Mobile (`mobile/src/features/subject-customization/data/normalize.ts` and `mobile/src/features/calendar/data/exam-overrides.ts`) and Web (`web/src/modules/calendar/business/subjectOverrides.ts`) currently duplicate the same normalization function. Keep them bit-for-bit identical (NFC, strip `U+200B`/`U+200C`/`U+2060`/`U+FEFF`, collapse whitespace, trim, lowercase) or extract them into a shared workspace package.
4. **Canonical UTC ISO-8601 `updatedAt` timestamps with deterministic fallback:** Mobile stores non-null UTC ISO-8601 `updatedAt` on `subject_overrides` and nullable `updatedAt` on `checklist_items` (nullable for legacy Flutter import fidelity), whereas Mobile `personal_events`, Web `SubjectRule`, and both clients' `examOverrides` / `hiddenEvents` blobs do not yet track per-entry `updatedAt`. Add canonical UTC ISO-8601 `updatedAt` fields as Web parity entities are introduced (and when touching existing records, including `personal_events`), and introduce explicit delete tombstones once bidirectional sync activates. For timestamp-based resolution (keyed `subject_overrides` under "Keep most recently edited" and post-pairing incremental sync, while first-time colliding personal events and checklists always preserve both copies per Section 4.2), a valid `updatedAt` beats a missing/null `updatedAt`, and equal or dual-missing timestamps fall back deterministically to the user's selected primary device.

### 4.4 Future Sharing Separation

When sharing returns in v2, completely decouple sharing tokens from calendar sync tokens and workspace sync tokens:

- **Dedicated revocable `CalendarShare` entity:** Each share link mints its own read-only, revocable `shareToken` referencing the source calendar (and optional snapshot or live projection of selected workspace layers), never exposing the owner's raw `Calendar.token` or `Workspace` credentials. Revoking or rotating a share link never breaks the owner's sync, push notifications, or Activity feed.
- **No write authority for recipients:** Recipients can view or fork/import the shared timetable into their own workspace, never mutate the owner's `Calendar.name` or workspace state.
- **Custom share title:** Let the owner set a recipient-facing share title independent of their private calendar label.
- **Explicit opt-in layer toggles + recipient preview:** Default every share to school classes only. Subject customizations (clean names/colors), attributed exam flags, personal events, checklists, and subject notes each require explicit opt-in toggles, with personal events, checklists, and subject notes always **off by default** and verified through a live recipient preview before link creation.
- **Purpose-built share formats:** Keep the `CalendarShare` model extensible for distinct outputs validated by interviews: a read-only web view, a forkable promo template, or a Free/Busy `.ics` subscription feed for external calendar apps (Outlook, Google Calendar, Apple Calendar).
