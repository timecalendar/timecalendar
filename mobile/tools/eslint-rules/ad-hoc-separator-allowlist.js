// Files that still draw a hairline separator by hand, each with the
// design-system slice that removes it. ad-hoc-separator-allowlist.test.js fails on a stale
// entry and on growth past its ceiling: remove an entry when its file is migrated.
const adHocSeparatorAllowlist = []

module.exports = { adHocSeparatorAllowlist }
