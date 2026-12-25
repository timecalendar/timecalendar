// Files that still fill a view with a raw event color, each with the
// design-system slice that removes it. raw-event-color-allowlist.test.js fails on a stale
// entry and on growth past its ceiling: remove an entry when its file is migrated.
const rawEventColorAllowlist = [
  "src/features/calendar/ui/event-details-parts.tsx", // 5.8 title color and TagPill
]

module.exports = { rawEventColorAllowlist }
