---
kind: product
status: approved
decision: go
---

# Before version 4: goal

### P01. Version 4.0 is ready for what comes next

The first public version of the new app names itself in each request, and already holds the two native parts that sign-in
will use. A student sees no difference.

### P02. The launch is safe and true

What the store pages and the privacy policy say about v4.0 is what the server does. An imported link cannot reach our own
network, and the phone tests can be trusted.

## Constraints

- The three additions stay small. [Cloud sync](../cloud-sync/README.md) needs all three.
- No ticket of this project can hold the launch. The promotion of the server can, because v4.0 needs it, and
  [Cloud sync](../cloud-sync/README.md) does: 4.0.0 contains it.
- This project adds no account, no sign-in and no sync. The review notes that describe them come from Cloud sync.

## Approval

- Product: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `product.md` body sha256
  `65811f149723`
- Amendment (the ticket about removing a calendar belongs to Cloud sync): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Amendment (4.0.0 contains Cloud sync and waits for it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
