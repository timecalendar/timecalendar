---
kind: roadmap
status: approved
---

# Roadmap

Two epics, five tickets, about five pull requests. No ticket depends on another, so all can start at once.

| Epic | Need, and why it is separate | Tickets |
| --- | --- | --- |
| [E01](epics/E01-ready-for-accounts/README.md) | v4.0 is ready for later versions. Worth it only if accounts are built one day | T01, T02 |
| [E02](epics/E02-safe-launch/README.md) | The launch is safe and true. Needed even if accounts are never built | T03, T04, T05 |

## Order

1. **Production stays on its present server until T03 is merged.**
2. T01 and T02 are merged before the commit of the v4 candidate is tagged. A candidate built earlier has to be built and
   checked again.
3. T04 joins the same server promotion if it is ready.
4. T05 begins first, because it can reveal a fault in the app.

T01 and T03 both change the privacy policy: the second one to merge rebases.

## After delivery

The owner does these, in this order:

1. **Count the calendars nobody opened for 365 days,** with one read-only query on production, and set
   `RETENTION_INACTIVE_CALENDARS_MAX` from it in the platform repository. The same query counts the calendars whose classes
   have random or missing ids, which [Cloud sync](../cloud-sync/roadmap.md) needs. 10 minutes.
2. **Promote the server and the website** to a version that contains T03, with
   `platform/docs/runbooks/timecalendar-production-promotion.md`. The privacy policy goes live with it.
3. **Launch v4.0** with the "v4 cutover" section of [mobile/RELEASES.md](../../../mobile/RELEASES.md).

[Cloud sync](../cloud-sync/README.md) starts after that.

## Approval

- Roadmap, with 2 epics and 5 tickets: approved by human (Samuel Prak), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `roadmap.md` body sha256
  `27a77ad73960`,
  files of `epics/` in order of path sha256 `f378c55a8db2`
