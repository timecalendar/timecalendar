import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core"

export const legacyMigrationRun = sqliteTable(
  "legacy_migration_run",
  {
    id: integer("id").primaryKey(),
    state: text("state").notNull(),
    reportId: text("report_id").notNull().unique(),
    attemptCount: integer("attempt_count").notNull(),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    sourceVersion: integer("source_version"),
    sourceSizeBytes: integer("source_size_bytes"),
    sourceFingerprint: text("source_fingerprint"),
    sqliteCommitted: integer("sqlite_committed").notNull().default(0),
    preferenceProgress: text("preference_progress")
      .notNull()
      .default('{"version":1,"participants":{}}'),
    countersJson: text("counters_json").notNull().default("{}"),
    errorCodesJson: text("error_codes_json").notNull().default("[]"),
    terminalOutcome: text("terminal_outcome"),
  },
  (table) => [check("legacy_migration_singleton", sql`${table.id} = 1`)],
)

export const legacyMigrationReportOutbox = sqliteTable(
  "legacy_migration_report_outbox",
  {
    reportId: text("report_id").primaryKey(),
    payloadJson: text("payload_json").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: text("next_attempt_at"),
    deliveredAt: text("delivered_at"),
    createdAt: text("created_at").notNull(),
  },
)

// FIELD STATES (cloud sync, D02). For an account, a field that was never set and
// a field the student cleared are two different things, and a null column cannot
// tell them apart. `field_states` holds what the columns leave out, as a JSON
// object of field names (those of record-kinds.ts):
//  - "cleared": emptied on purpose. Counts only while the column is null.
//  - "unset": nobody chose this value. A NOT NULL column holds a stand-in.
// A null column without a state was never set. Null for every row of an older
// build: nothing to say.
//
// Columns added after version 1 of a table are nullable, because an older build
// can run on this database after an update is withdrawn, and does not fill them.

// The first real feature schema — Personal events (TIM-132 / ADR 011).
//
// Columns mirror the Flutter PersonalEvent.toMap() wire format verbatim so the
// Phase-09 one-shot importer can write recovered rows with no data loss and
// minimal transformation (importer fidelity is the load-bearing constraint):
//  - `uid` is the sembast record key (a UUID) and the identity/upsert key — the
//    explicit primary key, not a surrogate (the uid IS the identity in both the
//    Flutter store and the importer wire format).
//  - `color` holds the `#RRGGBB` hex string verbatim (ColorUtils.colorToHex,
//    alpha stripped) — TEXT-verbatim is the zero-transformation choice (D3).
//  - `startsAt` / `endsAt` / `exportedAt` hold UTC ISO-8601 strings (the exact
//    `DateTime.toUtc().toIso8601String()` shape). TEXT over epoch-ms for importer
//    fidelity AND because lexicographic order of canonical UTC ISO-8601 equals
//    chronological order, so the range query sorts/filters with a plain text
//    column (ADR 011 / D4). Canonicality is guaranteed by the row↔domain mappers.
//  - `kind` (EventKind.Personal) is a constant — not stored.
//
// This file imports drizzle-orm/sqlite-core (lint-banned outside src/db/**),
// which is why the schema lives in the @/db seam dir.
//  - Index `(starts_at, ends_at)` serves the calendar window's range scan.
export const personalEvents = sqliteTable(
  "personal_events",
  {
    uid: text("uid").primaryKey(),
    title: text("title").notNull(),
    color: text("color").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    exportedAt: text("exported_at").notNull(),
    location: text("location"),
    description: text("description"),
    fieldStates: text("field_states"),
  },
  (t) => [index("personal_events_range_idx").on(t.startsAt, t.endsAt)],
)

// The second real feature schema — Calendar identity persistence (ADR 018, the
// load-bearing ship: the token IS the user's identity, no server backup).
//
// Columns mirror the Flutter UserCalendar.toDbMap() wire format verbatim so the
// Phase-09 one-shot importer can write recovered `user_calendars` rows (carrying
// the irreplaceable token) with no data loss and minimal transformation — the
// same importer-fidelity posture ADR 011 set for `personal_events`:
//  - `id` is the sembast record key (`_store.record(calendar.id).put`) and the
//    identity/upsert key — the explicit primary key, NOT the token, NOT a
//    surrogate (verified against the Flutter repo + the §3.2 device JSONL dump).
//  - `token` is the irreplaceable subscription identity (the single most critical
//    sembast field per the migration-research doc) — not the PK, but the lookup
//    key for getByToken.
//  - `lastUpdatedAt` / `createdAt` hold UTC ISO-8601 strings (the exact
//    `DateTime.toUtc().toIso8601String()` shape — ADR 011/D4 posture: TEXT over
//    epoch-ms for importer fidelity AND because lexicographic order of canonical
//    UTC ISO-8601 equals chronological order). Canonicality is guaranteed by the
//    row↔domain mappers.
//  - `schoolName` / `schoolId` are nullable (null↔undefined at the mapper edge).
//  - `visible` is a boolean (SQLite has no boolean — Drizzle `mode: "boolean"`
//    stores 0/1); default true mirrors Flutter's `visible = true`.
//  - `subscriptionId` names this subscription in an account (cloud sync, D05). It
//    is random and made on the device. `id` stays the id of the server's calendar,
//    which can be replaced behind the same subscription.
//  - `unavailableSince`: when the server first answered that it no longer has this
//    calendar. Null while it has it.
export const userCalendars = sqliteTable("user_calendars", {
  id: text("id").primaryKey(),
  token: text("token").notNull(),
  name: text("name").notNull(),
  schoolName: text("school_name"),
  schoolId: text("school_id"),
  lastUpdatedAt: text("last_updated_at").notNull(),
  createdAt: text("created_at").notNull(),
  visible: integer("visible", { mode: "boolean" }).notNull().default(true),
  subscriptionId: text("subscription_id").unique(),
  color: text("color"),
  unavailableSince: text("unavailable_since"),
  fieldStates: text("field_states"),
})

// The third real feature schema — Calendar sync (ADR 021, building on ADR
// 011/018). The events a user sees come from POST /calendars/sync over the
// durable user_calendars tokens, dropped+replaced into this table each sync.
//
// Columns mirror the Flutter CalendarEvent.toDbMap() + the server
// CalendarEventForPublic DTO verbatim so the Phase-09 one-shot importer can write
// recovered `calendar_events` rows with no data loss — the same importer-fidelity
// posture ADR 011 set for `personal_events` and ADR 018 for `user_calendars`:
//  - `uid` is the sembast record key and the replace identity — the explicit
//    primary key, not a surrogate (the uid IS the identity, like personal_events).
//  - `color` / `groupColor` hold `#RRGGBB` hex strings verbatim (zero
//    transformation — ADR 011/D3).
//  - `startsAt` / `endsAt` / `exportedAt` hold UTC ISO-8601 strings (ADR 011/D4
//    posture: TEXT over epoch-ms for importer fidelity AND because lexicographic
//    order of canonical UTC ISO-8601 equals chronological order, so range filters
//    and ordered reads work on plain text columns). Canonicality is guaranteed by
//    the row↔domain mappers' toISOString().
//  - `location` / `description` are nullable (null↔undefined at the mapper edge).
//  - `allDay` is a boolean (SQLite has no boolean — Drizzle `mode: "boolean"`
//    stores 0/1, mirroring user_calendars.visible).
//  - `teachers` / `tags` / `fields` are the first non-scalar columns: plain TEXT
//    holding JSON (ADR 021 / D2 — NOT Drizzle `mode: "json"`). The pure mappers
//    own the JSON encode/decode so a corrupt/legacy value degrades to a safe
//    default ([] / null) rather than throwing the whole read — a `mode: "json"`
//    column cannot do that. `teachers`/`tags` are notNull (the DTO always
//    supplies arrays, possibly empty); `fields` is nullable (the DTO's
//    `fields: CalendarEventCustomFields | null`).
//  - `type` holds the EventTypeEnum value as a plain TEXT string VERBATIM — NOT a
//    checked Drizzle enum: importer fidelity requires that an unknown future
//    server value round-trip rather than throw a constraint. The domain narrows
//    it to the union with a cast at the mapper edge. (Note: the Flutter toDbMap()
//    does not persist `type`; we carry it from the DTO for richer rendering
//    parity — the importer supplies a safe default for recovered sembast rows;
//    recorded in ADR 021 so it is not flagged as a fidelity gap.)
//  - `userCalendarId` is the parent user_calendars.id, attached during the
//    flatten (Flutter `fromApi(e, userCalendarId: c.calendar.id)`). A SOFT
//    reference, NO FK constraint — drop+replace clears events independently of
//    the calendar table; a dangling id after a calendar removal is harmless and
//    the next sync reconciles fully.
//  - Index `(all_day, starts_at, ends_at)` serves the calendar window's range
//    scan, which always filters `all_day = 0` first.
export const calendarEvents = sqliteTable(
  "calendar_events",
  {
    uid: text("uid").primaryKey(),
    title: text("title").notNull(),
    color: text("color").notNull(),
    groupColor: text("group_color").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    exportedAt: text("exported_at").notNull(),
    location: text("location"),
    description: text("description"),
    allDay: integer("all_day", { mode: "boolean" }).notNull(),
    teachers: text("teachers").notNull(),
    tags: text("tags").notNull(),
    fields: text("fields"),
    type: text("type").notNull(),
    userCalendarId: text("user_calendar_id").notNull(),
  },
  (t) => [
    index("calendar_events_range_idx").on(t.allDay, t.startsAt, t.endsAt),
  ],
)

// The fourth real feature schema — Event checklists (ADR 024, Phase 05 Ship B).
// A small per-event to-do list a student attaches to a class or a personal event
// ("bring the lab coat"). An importer target with NO server backup — losing an
// item is permanent.
//
// Columns mirror the Flutter ChecklistItem.toMap() wire format verbatim so the
// Phase-09 one-shot importer can write recovered `checklist_items` rows with no
// data loss — the same importer-fidelity posture ADR 011/018/021 set:
//  - `uuid` is the sembast record key (`_store.record(item.uuid).put`) and the
//    identity — the explicit primary key, not a surrogate (the uuid IS the
//    identity, like personal_events.uid / calendar_events.uid).
//  - `eventUid` is the join key to EITHER event kind — it equals a
//    personal_events.uid OR a calendar_events.uid. It is a SOFT reference, NO FK
//    constraint — exactly like calendar_events.userCalendarId. The sync
//    replaceAll drops+re-inserts a synced event's calendar_events row each sync
//    (same uid); a hard FK would cascade-delete the checklist on every sync (data
//    loss!) or block the drop, so the soft ref is mandatory for survival across
//    sync. A dangling eventUid after a real deletion is harmless (its items are
//    simply unreachable). (ADR 024 / decision 2.)
//  - `content` / `isChecked` / `order` verbatim. `isChecked` is a boolean (SQLite
//    has no boolean — Drizzle `mode: "boolean"` stores 0/1). `order` is a 1-based
//    INTEGER (Flutter sets `length + 1` on add and re-numbers `i + 1` on reorder);
//    the read sorts on it ascending.
//  - `createdAt` / `updatedAt` / `deletedAt` hold UTC ISO-8601 strings (ADR 011/D4
//    posture: TEXT over epoch-ms for importer round-trip fidelity). All three are
//    NULLABLE — the Flutter model's three dates are DateTime?. Canonicality is
//    guaranteed by the row↔domain mappers' toISOString().
//  - DELETE IS HARD, NOT SOFT (ADR 024 / decision 3 — verified against the Flutter
//    code): the repository's delete hard-removes the row, and `deletedAt` is NEVER
//    set or filtered on anywhere in Flutter. The `deletedAt` column is kept ONLY
//    for verbatim importer fidelity (an imported sembast record may carry a
//    non-null value the importer must round-trip); the app neither sets nor reads
//    it, and the read filters by `eventUid` ordered by `order` with NO
//    `deletedAt IS NULL`. Do NOT add a soft-delete filter "for correctness" — it
//    would diverge from Flutter and silently change which items render.
//  - `ownerClass` is the copy of the class this task was written on, as JSON
//    (cloud sync, D06). Null for a task of a personal event, and for a task that
//    an older build wrote on a class. `eventUid` keeps the id in both cases.
//  - `position` is a short text that always leaves room between two others. It is
//    the order of the account. `order` follows it, for the readers that sort on it.
//  - Index `event_uid` serves every per-event read and the window's progress read.
export const checklistItems = sqliteTable(
  "checklist_items",
  {
    uuid: text("uuid").primaryKey(),
    eventUid: text("event_uid").notNull(),
    content: text("content").notNull(),
    isChecked: integer("is_checked", { mode: "boolean" }).notNull(),
    order: integer("order").notNull(),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    deletedAt: text("deleted_at"),
    ownerClass: text("owner_class"),
    position: text("position"),
  },
  (t) => [index("checklist_items_event_uid_idx").on(t.eventUid)],
)

// The fifth real feature schema — Activity history (TIM-396, Ticket 3 of the
// Activity revival). A device-local cache of the server's `calendar_log` rows so
// a student can read what changed in their timetable while offline.
//
// UNLIKE the four tables above, this is NOT a Phase-09 importer target. Flutter's
// `calendar_logs` store is rebuildable backend-bound data that the revival
// deliberately does not import, so the importer-fidelity constraint that shaped
// ADR 011/018/021/024 column-for-column DOES NOT apply here — do not read a
// Flutter wire format into these columns. The shape comes from the server
// CalendarLogGet DTO frozen by the Activity revival specification.
//
// It also does NOT inherit calendar_events' drop+replace: history is
// cursor-paginated, so a newest-page refresh that replaced the table would delete
// every older page the student had already backfilled. Rows are merged by log id.
//  - `id` is the server calendar_log id and the upsert identity — the explicit
//    primary key, not a surrogate (the server id IS the identity across pages,
//    which is what makes a repeated or overlapping page idempotent).
//  - `createdAt` / `updatedAt` hold UTC ISO-8601 strings (the ADR 011/D4 posture:
//    TEXT because lexicographic order of canonical UTC ISO-8601 equals
//    chronological order, so the newest-first read and the one-year age prune
//    both work on a plain text column with no date functions). Canonicality is
//    guaranteed by the mappers, which reject an unparseable timestamp rather than
//    admit a row whose text does not sort.
//  - `changeJson` is the CalendarChangeGet payload as plain TEXT holding JSON —
//    NOT Drizzle `mode: "json"` (ADR 021 / D2). The pure mapper owns the decode so
//    a corrupt row degrades to a skipped row rather than throwing the whole read.
//    Stored verbatim and never expanded into calendar_events.
//  - `calendarId` is the owning user_calendars.id. A SOFT reference, NO FK
//    constraint — like calendar_events.userCalendarId. Ownership is reconciled by
//    the repository's prune (rows for calendars the device no longer holds are
//    deleted on the next page write), not by a cascade.
//  - Two indexes: `created_at` serves the newest-first read and the age prune,
//    `calendar_id` serves the ownership prune.
export const activityLogs = sqliteTable(
  "activity_logs",
  {
    id: text("id").primaryKey(),
    calendarId: text("calendar_id").notNull(),
    calendarName: text("calendar_name").notNull(),
    changeJson: text("change_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("activity_logs_created_at_idx").on(t.createdAt),
    index("activity_logs_calendar_id_idx").on(t.calendarId),
  ],
)

// The device-local read watermark and pagination state for Activity — a SINGLETON
// row keyed `id = 1`. It is state about the cache, not a collection, so it is one
// row rather than a key/value table.
//
// No row is seeded by the migration and there is no CHECK (id = 1): a MISSING row
// reads as the documented defaults (lastReadAt null, unreadCount 0,
// lastSuccessfulRefreshAt null, olderPageCursor null, olderPageComplete false),
// matching the total-read posture @/storage already uses. A fresh install, a
// reset device, and a device whose state row was somehow lost then behave
// identically, with no migration-time seed to get wrong. The repository is the
// only writer and every write is an upsert on the constant id.
//  - `lastReadAt` is a SERVER-ISSUED time (the response `asOf`, or the newest
//    cached server `created_at` when the screen opened offline) — NEVER the device
//    clock. A device-clock watermark on a phone whose clock is set forward hides
//    every subsequent change permanently; set backward, it re-marks read history
//    as unread forever. Both failures are silent. See the Activity ADR.
//  - `lastSuccessfulRefreshAt` is a DIFFERENT value with a DIFFERENT clock: it
//    feeds the passive-freshness policy (Ticket 4), which compares elapsed LOCAL
//    time, so it is device time. Do not "fix" the inconsistency by unifying them.
//  - `olderPageCursor` / `olderPageComplete` are the backfill chain's position: a
//    stored cursor is preserved by a newest-page refresh and overwritten only by a
//    successful older-page write, so a partial backfill never restarts at page two.
//  - `olderPageComplete` is a boolean (SQLite has no boolean — Drizzle
//    `mode: "boolean"` stores 0/1, mirroring user_calendars.visible).
export const activityState = sqliteTable("activity_state", {
  id: integer("id").primaryKey(),
  lastReadAt: text("last_read_at"),
  unreadCount: integer("unread_count").notNull().default(0),
  lastSuccessfulRefreshAt: text("last_successful_refresh_at"),
  olderPageCursor: text("older_page_cursor"),
  olderPageComplete: integer("older_page_complete", { mode: "boolean" })
    .notNull()
    .default(false),
})

// Subject customization (F1-3) — a student's local rename / restyle of a synced
// course ("INF3042_GR2_TD_S1" → "💻 Algorithmique", in their own color, with a
// persistent note). Durable USER-AUTHORED data with no server backup, and NOT a
// Phase-09 importer target (Flutter has no equivalent store), so the column
// shape is free of the importer-fidelity constraint of the earlier tables.
//
// WHY the key is the normalized course TITLE (and not an event uid or a
// calendar-scoped id):
//  - calendar_events is DROPPED + REPLACED on every sync (ADR 021). A row-level
//    key (uid) would be a soft reference to rows that are rewritten every sync,
//    and university feeds (ADE / Hyperplanning / Celcat) do not promise stable
//    uids across exports. The title is the one value the feed repeats verbatim.
//  - A course is a RECURRING series: one title covers every occurrence of the
//    semester, so a single override restyles all of them, including occurrences
//    that arrive in a later sync. A uid key would style one occurrence only.
//  - The key is GLOBAL across calendars (no user_calendar_id in it): the same
//    course often appears in two imported calendars (a group feed and a promo
//    feed), and a calendar removed then re-imported gets a NEW id — a scoped key
//    would silently orphan the student's customization. Two genuinely different
//    codes ("…_GR1_…" vs "…_GR2_…") stay two subjects; the key never guesses.
//  - Normalization (NFC, trim, collapse whitespace, lowercase — see
//    features/subject-customization/data/normalize.ts) absorbs the cosmetic
//    drift feeds produce between exports (trailing spaces, double spaces,
//    case changes, decomposed accents) without merging distinct codes.
//
// Columns:
//  - `normalizedKey` is the identity and upsert key — the explicit primary key.
//  - `rawTitle` is one original title, kept for display in the manager when the
//    course has no occurrence left in calendar_events (an orphaned override is
//    still listed so the student can reset it).
//  - `customTitle` / `customColor` (`#RRGGBB`, ADR 011/D3 posture) / `emoji` /
//    `note` are each nullable: null means "keep the feed's value". A row whose
//    four fields are all null is never written — the repository deletes instead.
//  - `updatedAt` is a canonical UTC ISO-8601 string (ADR 011/D4 posture), the
//    last-writer-wins stamp a future cross-device sync would merge on.
//  - `exam` ("forced" / "dismissed") and `hidden` are the marks the student put on
//    every class of this name (cloud sync, D06).
//  - No FK and no index beyond the PK: the table is small (one row per course)
//    and is read whole.
export const subjectOverrides = sqliteTable("subject_overrides", {
  normalizedKey: text("normalized_key").primaryKey(),
  rawTitle: text("raw_title").notNull(),
  customTitle: text("custom_title"),
  customColor: text("custom_color"),
  emoji: text("emoji"),
  note: text("note"),
  updatedAt: text("updated_at").notNull(),
  exam: text("exam"),
  hidden: integer("hidden", { mode: "boolean" }),
  fieldStates: text("field_states"),
})

// The marks a student put on ONE class (cloud sync, D06): hidden, exam or not.
// A row is emptied, never deleted.
//  - `key` is the fingerprint of the class as it was when marked, or a key made
//    from its id alone when the class was no longer known.
//  - `class` is the copy of that class, as JSON. Written once.
//  - `classUid` is the plain id behind a key made from an id alone: the key is a
//    hash. Never sent to a server.
export const classMarks = sqliteTable("class_marks", {
  key: text("key").primaryKey(),
  class: text("class"),
  classUid: text("class_uid"),
  hidden: integer("hidden", { mode: "boolean" }),
  exam: text("exam"),
  fieldStates: text("field_states"),
})

// The blocks of text already turned into rows (hidden classes, exam marks), as
// they were read. The next start compares the block with this copy and applies
// only what an older build changed since. Here and not in MMKV, so that a kill
// cannot separate the copy from the rows it produced.
export const importedTexts = sqliteTable("imported_texts", {
  storageKey: text("storage_key").primaryKey(),
  content: text("content").notNull(),
  importedAt: text("imported_at").notNull(),
})

// ---------------------------------------------------------------------------
// Cloud sync. All these tables stay empty without an account, except
// `set_aside*` after a sign-out. None holds a token of a session.
//
// `kind`, `record` and field names are those of an account (records.ts). They are
// plain text without a check: a newer version may have written a kind this one
// does not know, and it must stay.
// ---------------------------------------------------------------------------

// What the server has not received yet, by NAME (D03): a value is read from its
// row when a request is built.
//  - `sequence` grows: the order of sending.
//  - `action`: "create" names all the fields of a new item in one row, "change"
//    names one field, "delete" names none.
//  - `at`: when the student did it, on the clock of the device. Null for a repair,
//    which nobody typed.
//  - `seen`: the account counter this device had reached.
//  - `replaces`: ids of the waiting changes this one took the place of, as JSON.
//  - `sentAt`: when a request first carried it. A deletion never sent can be taken
//    back; one that may have reached the server cannot.
//  - `acceptedVersion`: the row stays until the device has downloaded past it.
//  - `refusal`: JSON, a reason for each refused field. The row stays, and is not
//    sent again until the student edits the field.
//  - `account` and `server`: a row is never sent anywhere else.
// No reference to the row it names: a deletion outlives it.
export const syncQueue = sqliteTable(
  "sync_queue",
  {
    sequence: integer("sequence").primaryKey({ autoIncrement: true }),
    changeId: text("change_id").notNull().unique(),
    account: text("account").notNull(),
    server: text("server").notNull(),
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    action: text("action").notNull(),
    fields: text("fields").notNull().default("[]"),
    at: text("at"),
    seen: integer("seen").notNull(),
    replaces: text("replaces").notNull().default("[]"),
    sentAt: text("sent_at"),
    acceptedVersion: integer("accepted_version"),
    refusal: text("refusal"),
  },
  (t) => [index("sync_queue_record_idx").on(t.kind, t.record)],
)

// Where this device stands with its account: ONE row, `id = 1`. A missing row
// reads as "never signed in", like activity_state.
//  - `status`: "off", "on", or "kept" (signed out, data and queue kept).
//  - `session` grows at each sign-in and sign-out. Late work of a former session
//    compares it inside its own transaction, and stops.
//  - `epoch`, `position` and `restores` (JSON, as received) are those of the last
//    page applied (D11).
//  - `format`: the format of the app at its last full download. Another one asks
//    for a new download.
//  - `wantedDownload`: why everything must be downloaded again ("join", "update",
//    "restore", "count"). Survives a kill.
//  - `comparedCounts`: the last difference in number of items already compared, as
//    "here/there". It is not tried again until it changes.
//  - `stopReason` and `stoppedAt`: why sync stopped, for the screens. Also after an
//    account was deleted elsewhere, when `status` is no longer "on".
export const syncState = sqliteTable("sync_state", {
  id: integer("id").primaryKey(),
  status: text("status").notNull().default("off"),
  session: integer("session").notNull().default(0),
  account: text("account"),
  server: text("server"),
  epoch: text("epoch"),
  position: integer("position").notNull().default(0),
  restores: text("restores").notNull().default("[]"),
  format: integer("format"),
  wantedDownload: text("wanted_download"),
  comparedCounts: text("compared_counts"),
  lastSyncedAt: text("last_synced_at"),
  supportCode: text("support_code"),
  stopReason: text("stop_reason"),
  stoppedAt: text("stopped_at"),
})

// What a newer version wrote and this one cannot store in its own tables (D03).
//  - `whole` false: fields unknown here, of a record that has its own row.
//  - `whole` true: a record of an unknown kind, or one that lacks a field its table
//    needs. It counts as an item of the account.
export const syncUnknown = sqliteTable(
  "sync_unknown",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    fields: text("fields").notNull(),
    whole: integer("whole", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record] })],
)

// A full download, held beside the data until its last page is there. ONE row,
// `id = 1`: where it stands. A kill resumes it.
export const syncDownload = sqliteTable("sync_download", {
  id: integer("id").primaryKey(),
  account: text("account").notNull(),
  server: text("server").notNull(),
  epoch: text("epoch"),
  position: integer("position").notNull().default(0),
  restores: text("restores").notNull().default("[]"),
  count: integer("count"),
  isComplete: integer("is_complete", { mode: "boolean" })
    .notNull()
    .default(false),
  startedAt: text("started_at").notNull(),
})

// The records of that download. `content` is the record as received, whole: its
// fields, its deletion, and what the server adds about a calendar.
export const syncDownloadRecords = sqliteTable(
  "sync_download_records",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    version: integer("version").notNull(),
    content: text("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record] })],
)

// Values that differed when this device joined an account, for the list the
// student can open afterwards (D04). Values are JSON.
export const syncDifferences = sqliteTable(
  "sync_differences",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    field: text("field").notNull(),
    label: text("label"),
    deviceValue: text("device_value"),
    accountValue: text("account_value"),
    joinedAt: text("joined_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record, t.field] })],
)

// Texts thrown away by a deletion, offered back to the student (D02). A closed
// offer keeps its row, so that the same deletion received again opens no second
// one. The app removes a row 30 days after `createdAt`.
//  - `fields` is the item and `tasks` its tasks, as JSON.
//  - `typedHere`: this device typed the text, and the deletion came from elsewhere.
//  - `shownAt`: when the line was first on screen.
export const offeredTexts = sqliteTable(
  "offered_texts",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    fields: text("fields").notNull(),
    tasks: text("tasks").notNull().default("[]"),
    typedHere: integer("typed_here", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
    shownAt: text("shown_at"),
    closedAt: text("closed_at"),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record] })],
)

// The data of the device before it joined an account, kept 30 days (D04). Sync
// never reads it. `account` is the one it was joining.
export const setAsideCopies = sqliteTable("set_aside_copies", {
  id: text("id").primaryKey(),
  account: text("account"),
  createdAt: text("created_at").notNull(),
})

// The rows of a copy, as JSON, under the name of the table they came from. One
// shape for every table: a later column needs no change here.
export const setAsideRows = sqliteTable(
  "set_aside_rows",
  {
    copyId: text("copy_id").notNull(),
    tableName: text("table_name").notNull(),
    rowKey: text("row_key").notNull(),
    content: text("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.copyId, t.tableName, t.rowKey] })],
)
