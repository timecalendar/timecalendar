---
kind: roadmap
status: approved
---

# Roadmap

Two epics, four tickets, about four pull requests. No ticket depends on another, so all can start at once.

| Epic | Need, and why it is separate | Tickets |
| --- | --- | --- |
| [E01](epics/E01-ready-for-accounts/README.md) | v4.0 carries the parts that accounts and sync need in an installed app | T01, T02 |
| [E02](epics/E02-safe-launch/README.md) | The launch is safe and true. Needed even if accounts are never built | T03, T04 |

## Order

1. T01 and T02 are merged before the commit of the v4 candidate is tagged. The candidate also waits for
   [Cloud sync](../cloud-sync/roadmap.md#after-delivery).
2. T03 joins the server promotion if it is ready.
3. T04 begins first, because it can reveal a fault in the app.

## After delivery

The owner does these, in this order:

1. **Count the calendars nobody opened for 365 days,** with one read-only query on production. Done, and the owner has
   seen the count. The daily job deletes them oldest first, with a nightly maximum, from 2026-12-24 at
   03:00 UTC. Setting `DATA_RETENTION_CRON` to an empty value in the platform repository switches
   the job off.
2. **Promote the server and the website** to a version that contains T01 and T03, with
   `platform/docs/runbooks/timecalendar-production-promotion.md`. The new sentence of the privacy policy goes live with it.
   Done: production runs `541e0f71a` since 2026-12-24, which contains #706, T01, T03 and the website part of T05.
3. **Launch v4.0** with the "v4 cutover" section of [mobile/RELEASES.md](../../../mobile/RELEASES.md), at the stage that
   [Cloud sync](../cloud-sync/roadmap.md#after-delivery) describes. 4.0.0 contains that project. One of its tickets, T05, is
   delivered here.

## Approval

- Roadmap, with 2 epics and 5 tickets: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `roadmap.md` body sha256
  `27a77ad73960`,
  files of `epics/` in order of path sha256 `f378c55a8db2`
- Amendment (the ticket about removing a calendar belongs to Cloud sync): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Amendment (4.0.0 contains Cloud sync and waits for it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
