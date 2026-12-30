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
//  - "unset": nobody chose this value, a NOT NULL column holds a stand-in. Counts
//    only while the stand-in is there.
// A null column without a state was never set.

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
//  - `exam` ("forced" / "dismissed") is the mark the student put on this event. It
//    belongs to no class, so it has no row in `class_marks`.
//  - `repeat` is the rule of an event that repeats, and `partOf` the date of a series
//    that this event replaces, both as JSON. Any object is kept, also one of a later
//    version: the reading says whether it is understood (`client-core`, `events`).
//  - Two small indexes give the series and the dates they lost to an event of their
//    own, whatever the day: a series shows long after the day it is stored at.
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
    exam: text("exam"),
    fieldStates: text("field_states"),
    repeat: text("repeat"),
    partOf: text("part_of"),
  },
  (t) => [
    index("personal_events_range_idx").on(t.startsAt, t.endsAt),
    index("personal_events_repeat_idx")
      .on(t.uid)
      .where(sql`${t.repeat} is not null`),
    index("personal_events_part_of_idx")
      // Without a comma: drizzle-kit cuts an expression in two there.
      .on(sql`(${t.partOf} ->> 'event')`)
      .where(sql`${t.partOf} is not null`),
  ],
)

// The dates that a student took out of a series, or put back in it. A row is
// changed, never deleted.
//  - `id` is computed from the event and the day, so that two devices that hide the
//    same date write the same row.
//  - `event` and `day` name the date. Written once. The day is a name ("2027-01-14"):
//    the date can stand on another day.
export const dateMarks = sqliteTable("date_marks", {
  id: text("id").primaryKey(),
  event: text("event").notNull(),
  day: text("day").notNull(),
  hidden: integer("hidden", { mode: "boolean" }).notNull(),
  fieldStates: text("field_states"),
})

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
//  - `serverName` is the name every holder of this calendar shares. `name` is what
//    this student sees: the same, until an account keeps a name of their own. Null
//    for a calendar of an account that the server no longer has.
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
  subscriptionId: text("subscription_id").notNull().unique(),
  color: text("color"),
  serverName: text("server_name"),
  unavailableSince: text("unavailable_since"),
  // Flutter supplied the link and its date, but no classes for this phone.
  awaitingClasses: integer("awaiting_classes", { mode: "boolean" })
    .notNull()
    .default(false),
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
//  - Each supplying calendar keeps its own row for a school uid. Only when
//    different meetings share that uid do they need a separate display id.
//    Source order breaks ties between visible copies, as in the sync reply.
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
    uid: text("uid").notNull(),
    displayUid: text("display_uid"),
    sourceOrder: integer("source_order").notNull().default(0),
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
    isPreferred: integer("is_preferred", { mode: "boolean" })
      .notNull()
      .default(true),
  },
  (t) => [
    primaryKey({ columns: [t.uid, t.userCalendarId] }),
    index("calendar_events_range_idx").on(t.allDay, t.startsAt, t.endsAt),
    index("calendar_events_display_uid_idx")
      .on(t.displayUid)
      .where(sql`${t.displayUid} is not null`),
    index("calendar_events_exam_idx")
      .on(t.endsAt, t.startsAt)
      .where(sql`${t.type} = 'exam'`),
    index("calendar_events_title_idx").on(t.title),
    index("calendar_events_calendar_order_idx").on(
      t.userCalendarId,
      t.sourceOrder,
    ),
    index("calendar_events_preferred_title_idx")
      .on(t.title, t.color)
      .where(sql`${t.isPreferred} = 1`),
    index("calendar_events_preferred_range_idx")
      .on(t.allDay, t.startsAt, t.endsAt)
      .where(sql`${t.isPreferred} = 1`),
  ],
)

// The fourth real feature schema — Event checklists (ADR 024, Phase 05 Ship B).
// A small per-event to-do list a student attaches to a class or a personal event
// ("bring the lab coat"). An importer target with NO server backup — losing an
// item is permanent.
//
// Columns mirror the Flutter ChecklistItem.toMap() wire format, except its `order`,
// so the Phase-09 one-shot importer can write recovered `checklist_items` rows with no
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
//  - `content` / `isChecked` verbatim. `isChecked` is a boolean (SQLite has no
//    boolean — Drizzle `mode: "boolean"` stores 0/1).
//  - `createdAt` / `updatedAt` / `deletedAt` hold UTC ISO-8601 strings (ADR 011/D4
//    posture: TEXT over epoch-ms for importer round-trip fidelity). All three are
//    NULLABLE — the Flutter model's three dates are DateTime?. Canonicality is
//    guaranteed by the row↔domain mappers' toISOString().
//  - DELETE IS HARD, NOT SOFT (ADR 024 / decision 3 — verified against the Flutter
//    code): the repository's delete hard-removes the row, and `deletedAt` is NEVER
//    set or filtered on anywhere in Flutter. The `deletedAt` column is kept ONLY
//    for verbatim importer fidelity (an imported sembast record may carry a
//    non-null value the importer must round-trip); the app neither sets nor reads
//    it, and the read has NO `deletedAt IS NULL`. Do NOT add a soft-delete filter "for correctness" — it
//    would diverge from Flutter and silently change which items render.
//  - `owner` is the class or the personal event this task belongs to, as JSON (cloud
//    sync, D06), in the shape of the account: `{"class": …}` with a copy of the
//    class, `{"classId": …}` when only its old id is known, or
//    `{"personalEvent": …}`. Null for a task of the old app until the classes are
//    there: nothing says before which of the two its `eventUid` names. `eventUid`
//    keeps the id in every case.
//  - `position` is a short text that always leaves room between two others. It is
//    the order of the list, also in an account. The import of the old app makes it from
//    the integer `order` of Flutter.
//  - Index `event_uid` serves every per-event read and the window's progress read.
export const checklistItems = sqliteTable(
  "checklist_items",
  {
    uuid: text("uuid").primaryKey(),
    eventUid: text("event_uid").notNull(),
    content: text("content").notNull(),
    isChecked: integer("is_checked", { mode: "boolean" }).notNull(),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    deletedAt: text("deleted_at"),
    owner: text("owner"),
    position: text("position"),
    fieldStates: text("field_states"),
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
    index("activity_logs_created_at_id_idx").on(t.createdAt, t.id),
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
//    `@timecalendar/client-core/subjects`) absorbs the cosmetic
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
//    hash. Empty when a candidate was lost and the id is no longer safe to use.
//    Never sent to a server.
export const classMarks = sqliteTable("class_marks", {
  key: text("key").primaryKey(),
  class: text("class"),
  classUid: text("class_uid"),
  hidden: integer("hidden", { mode: "boolean" }),
  exam: text("exam"),
  fieldStates: text("field_states"),
})

// The texts of the old app that were turned into rows: its hidden classes. Each is read
// once. Here and not in MMKV, so that a kill cannot separate this from the rows it gave.
export const importedTexts = sqliteTable("imported_texts", {
  storageKey: text("storage_key").primaryKey(),
  importedAt: text("imported_at").notNull(),
})

// ---------------------------------------------------------------------------
// Cloud sync: what the storage of `client-core` (`sync/contract/storage.ts`) reads
// and writes beside the student's data. All these tables stay empty without an
// account, except for what was set aside. None holds a token of a session.
//
// `kind`, `record` and field names are those of the contract. They are plain text
// without a check: a newer version may have written a kind this one does not know,
// and it must stay.
// ---------------------------------------------------------------------------

// What the server has not received yet, by NAME (D03): a value is read from its
// row when a request is built. A `QueueRow` of the contract, one column each.
//  - `sequence` is the order of the queue. A row replaced under the same
//    `changeId` keeps its place.
//  - `fields`, `replaces` and `refused` are JSON lists.
//  - `at`: null for a repair, which nobody typed.
// No reference to the row it names: a deletion outlives it.
export const syncQueue = sqliteTable(
  "sync_queue",
  {
    sequence: integer("sequence").primaryKey({ autoIncrement: true }),
    changeId: text("change_id").notNull().unique(),
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    action: text("action").notNull(),
    fields: text("fields").notNull(),
    at: text("at"),
    seen: integer("seen").notNull(),
    replaces: text("replaces").notNull(),
    accepted: integer("accepted"),
    refused: text("refused").notNull(),
  },
  (t) => [index("sync_queue_record_idx").on(t.kind, t.record)],
)

// Where this device stands with its account: ONE row, `id = 1`. A missing row
// reads as "never had an account", like activity_state.
//  - `memory` and `download` are the `SyncMemory` and the `Download` of the
//    contract, as JSON. The engine always reads and writes them whole, so a name it
//    adds later needs no migration.
//  - `setAsideAt`: when the copy of `set_aside_rows` was made. Null without one.
export const syncState = sqliteTable("sync_state", {
  id: integer("id").primaryKey(),
  memory: text("memory"),
  download: text("download"),
  setAsideAt: text("set_aside_at"),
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

// The records of a full download, held beside the data until its last page is
// there. `content` is the record as received, whole: its version, its fields or
// its deletion, and what the server adds about a calendar.
export const syncDownloadRecords = sqliteTable(
  "sync_download_records",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    content: text("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record] })],
)

// Texts thrown away by a deletion, offered back for 30 days (D02). An
// `OfferedText` of the contract. A closed offer keeps its row, so that the same
// deletion received again opens no second one.
//  - `fields` is the item and `tasks` its tasks, as JSON.
//  - `deletedHere`: the deletion was made on this device.
//  - `restored`: the student brought it back, and the account has not answered.
//    Such a row is `closed` too.
export const offeredTexts = sqliteTable(
  "offered_texts",
  {
    kind: text("kind").notNull(),
    record: text("record").notNull(),
    fields: text("fields").notNull(),
    tasks: text("tasks").notNull(),
    deletedHere: integer("deleted_here", { mode: "boolean" }).notNull(),
    offeredAt: text("offered_at").notNull(),
    closed: integer("closed", { mode: "boolean" }).notNull().default(false),
    restored: integer("restored", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.kind, t.record] })],
)

// The data of the device before it joined an account, kept 30 days (D04): rows as
// JSON, under the name of the table they came from. One shape for every table, so
// a later column needs no change here.
export const setAsideRows = sqliteTable(
  "set_aside_rows",
  {
    tableName: text("table_name").notNull(),
    rowKey: text("row_key").notNull(),
    content: text("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tableName, t.rowKey] })],
)
