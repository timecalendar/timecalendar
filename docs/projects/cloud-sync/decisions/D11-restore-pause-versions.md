---
kind: decision
id: D11
status: approved
traces-to: [P02, P03, P06, P09]
---

# D11: Every device can heal the server, and sync can be paused without touching the app

## Context and evidence

- After a database restore, phones hold newer data than the server. A normal cursor would hide the
  difference for ever ([R10](../research/R10-gap-hunt.md), section 1.1).
- A device that repairs only missing items, and not single fields, loses a note it still holds as soon as another
  device touches that event ([V02](../research/V02-design-review-gpt.md), finding 1, [V03](../research/V03-design-review-gemini.md), finding 2).
- Restoring the same backup twice with a numbered generation gives the same number twice. A model
  showed a device missing changes for that reason ([A04](../research/A04-attack-independent.md),
  attack 5).
- Installed versions live for years. The Flutter app does not send its version. The new app does.
- An over-the-air update reaches every build whose native parts are the same. The app version is not
  part of that comparison. A public version without the queue, or reviewed by the stores without accounts, could therefore
  receive sign-in by an update. `fingerprint.config.js` can separate two versions on
  purpose, [measured on this project](../../v4-launch/research/N01-native-parts.md).
- No version of the new app is public yet.
- The provider restores by copying the whole cluster, shared by about 20 databases. Ours must then be
  extracted from the copy. No such restore was ever rehearsed, and no copy exists outside the provider
  ([R08](../research/R08-privacy-security-ops.md), section 5).

## Choice

**Restore.** Each account has an `epoch`, a random id, and the list of its restores. After any restore, before
opening to students, one command gives every account a new epoch, and adds one line to the list: the former epoch,
and the counter at that moment. The list comes with every download that starts from zero, the first sign-in included,
and each device keeps the last one it received. When it meets another epoch, the device:

1. compares both lists and finds the **common point**, the last version that it and the server both went through. With
   a single restore, this is the counter of the backup, or the device's own position if that is lower. The list
   makes it right for a device that missed several restores. If the two lists have no epoch in common, the common
   point is zero: missing items and fields are filled, and nothing is replaced;
2. downloads everything beside its own data;
3. **if it had gone further than the common point,** sends back what the server lost: each missing item, and each
   field whose value differs, cleared fields included. A field with a waiting or refused row is left to that row. These are repairs ([D02](D02-conflict-rules.md)) with `seen`
   set to the common point, so the server refuses them on any field written since;
4. takes the server's value for everything else. A device that had not gone past the common point does only this.

Changes still waiting on the device keep their id and their time, so they win over a value given back, even one typed
later (D02, loss 3). When their `seen` is above the common point, it becomes the common point, because versions above
it no longer mean the same thing.

A device learns about a restore at its next request, even when it has nothing to send. A student sees nothing. If a
device presents a counter higher than the server's, with the same epoch, the server
treats it as a forgotten restore and starts a new epoch.

**A daily encrypted dump of this database alone,** stored outside the cluster, makes a restore possible
without the provider's copy. A restore never overwrites the running database: it fills a new one, which
replaces the old. It is rehearsed before anybody outside the team signs in.

**Pause.** Three switches in the existing `feature_flag` table, effective within a minute:

| Switch | Off means |
| --- | --- |
| Sync | The server answers `503 SYNC_PAUSED`. Edits wait on the devices |
| Sign-in offered, one value for the phones and one for the website | The account entry disappears there for people who are signed out |
| New accounts | Existing accounts work. Nobody can start one |

Signing out, deleting the account and reading the timetable work in every case.

**Unknown answers mean "try later".** No answer except an explicit "deleted" or `invalid_grant` ever
changes the state of a device. Retries wait longer each time, with a random part.

**Versions.** Each request names the app, its version, platform and channel. Two rules:

- **Formats only grow.** New optional fields, new kinds. A device keeps and ignores what it does not
  know, and leaves waiting edits of an unknown kind alone. A field that exists never changes: not its type, its parts,
  its words, whether it can be emptied, or whether a creation needs it. `client-core/test/sync/format.test.ts` holds
  the names, the types and the required fields of each format.
- **Too old means no sync, never no app.** The server can require a minimum version for sync. The app
  then says "update to resume".

After an update that brings a new field or kind, the app downloads the whole account once.

**Public configuration.** `GET /v1/client-configuration` gives the switches and the minimum version. The
app keeps the last answer. Without an answer it does not offer sign-in.

**4.0.0 is the first public version of the new app, and it contains the queue of [D03](D03-device-memory.md).** An update
withdrawn later can then never leave an app that forgets edits. **No public build exists before every write of the student goes
through that queue:** the paths that do not yet are in one list, and CI refuses a public build or update while it is not empty.
The public configuration also gives the first version that may offer sign-in: the first one the stores reviewed with accounts.
Both versions are in a small table read like the switches, so a change also applies within a minute.
If a version had to be public before it contains the queue, a value in `extra` of `mobile/app.config.ts` separates the later ones from it.
`expo-secure-store` is set with `configureAndroidBackup: false`, because the app has its own backup rules.

**Phone migrations only add** tables and columns. The old blocks of text are never written again and
never deleted, so an older version with the same tables still starts. The first migration, `0000_first_release`, holds the
whole schema of 4.0.0: the versions tested before it were never public, and their data is not read.

**No older code on newer data.** A version that adds a migration or raises the sync format goes out through the stores, with a
runtime version of its own: both numbers are part of it. So no update, no rollback and no restored phone runs older code on newer
data, and the repair is always a new update forward. A rollback returns to the bundle built into the store app of each phone, and
a new phone restored from a backup starts with that bundle too, on the newer database: a check of the update before would not be enough.

- `mobile/app.config.ts` puts both numbers in `extra.storedData`, for preview and production. It throws without them, so
  the build, the publish and the rollback stop.
- `mobile/runtime-version.test.ts` reads the real fingerprint of both platforms, and wants another one for another number.
- `client-core/test/sync/format.test.ts` refuses another list of kinds or fields without another sync format.
- One limit: a new shape inside a value that exists already, such as a setting, changes neither number. Older code must be able
  to read it.

## Options considered

| Option | Why not |
| --- | --- |
| The provider's recovery only | Still loses the last minutes, which only devices hold, and disappears with the provider account |
| A number that grows at each restore | Two restores of one backup give the same number |
| Every device sends all its values after a restore, also those equal to the backup | An equal value does not say whether the student put it back or the device never saw the change. A device that missed the last change could then win with the old value |
| Block old versions | A student loses the timetable because of a feature they may not use |
| Ship sign-in by over-the-air update | Apple's rules forbid adding features that way |
| 4.0.0 without accounts, then a separate update channel for the version with accounts | Two channels to correct for months, and the students' data moves twice. The owner is in no hurry to publish 4.0.0 |
| Flipt for the switches | Installed, not enabled in production. The table works today |

## Tradeoffs and consequences

- An edit made only on the web in memory, after the backup and before the loss, cannot be healed. No
  device holds it.
- The list of restores and the repair field by field were not in the prototypes. The simulator proves them first,
  with one device that missed two restores.
- After a restore, when two devices hold different values of the same field, an older one can stay:
  [D02](D02-conflict-rules.md), loss 3. An item deleted after the backup can come back.
  A calendar removed and added again since the backup can lose its new name, or go away:
  [D02](D02-conflict-rules.md), losses 12 and 13.
- Two restores in the wrong order can lose a later value: D02, loss 3.
- 4.0.0 waits until every kind of data goes through the queue.
- The forgotten-restore check helps only until the counter catches up. The command stays mandatory and is part of the
  restore procedure, which checks it on a test account before the server opens. When it was forgotten, the server does
  not know the counter of the backup, so a device can replace a value written since the restore. Once the counter has
  caught up, what was typed between the backup and the restore can be lost too: [D02](D02-conflict-rules.md), loss 14.

## Approval

- D11: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D11-restore-pause-versions.md` body sha256 `8446fad9bd96`
- D11, amendment (sign-in switch has one value for the phones and one for the website): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1), 2026-12-23, verdict `approve_with_edits`, edit applied;
  mandate: "auto until the roadmap is approved"; evidence `D11-restore-pause-versions.md` body sha256 `c398a239cb93`
- D11, amendment (v4.0 carries the version header, secure storage and the sign-in address): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync":
  "yes it can carry three small additions"; evidence `D11-restore-pause-versions.md` body sha256 `cb762a949137`
- D11, amendment (no separate update channel, 4.0.0 contains the queue, minimum versions in a table): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D11, amendment (two restores in the wrong order): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-leaving-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  edits applied; mandate: "auto until the end"
- D11, amendment (a calendar removed and added again since the backup): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-restored-calendar-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D11, amendment (a removal can take away a copy that the student did not see): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-calendar-removal-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D11, amendment (values equal to the backup are not sent again): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-restore-same-value-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824 at `41072f4e`
- D11, amendment (a field never changes, an undo gives back what is unknown): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, edits applied; mandate: "auto until the end"; evidence `main` at `3accc13a3`, #875 at `9216bb361`
- D11, amendment (no older code on newer data): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-older-version-r1, round 1), 2026-12-25, verdict A held by the runtime version;
  mandate: "auto until the end"; evidence main at `065eaddc3`
- D11, amendment (a forgotten command can also lose what was typed before the restore): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-restore-forgotten-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `main` at `92b7923f7`, #923 at `79b3cef36`
