# Architectural decisions

ADRs explain current decisions that are costly to reverse. They are not release notes,
implementation diaries, or a place to record every feature choice. Keep each record short:
context, decision, consequences, and a concrete revisit condition. Amend an ADR when the
decision changes; use Git for its history.

## Active decisions

| ADR                                                                   | Decision                                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [001](./001-sdk-target.md)                                            | Use the latest stable Expo SDK at scaffold/upgrade time                                           |
| [002](./002-minimum-os.md)                                            | Support iOS 16.4+ and Android API 24+                                                             |
| [003](./003-coverage-threshold.md)                                    | Require 90% logic and 70% global test coverage                                                    |
| [006](./006-eas-distribution.md)                                      | Use fingerprint runtime versions (decision 2 superseded by 040)                                   |
| [007](./007-drop-web-target.md)                                       | Ship iOS and Android only                                                                         |
| [011](./011-personal-event-storage.md)                                | Store personal-event dates as UTC text and colors as hex text                                     |
| [013](./013-query-persister-and-policy.md)                            | Persist TanStack Query through the MMKV seam                                                      |
| [014](./014-layered-feature-module-pattern.md)                        | Organize features by explicit sublayers                                                           |
| [018](./018-user-calendar-storage.md)                                 | Store durable calendar identities in SQLite                                                       |
| [019](./019-calendar-rendering-adopt-calendar-kit.md)                 | Use calendar-kit behind an owned seam                                                             |
| [021](./021-calendar-event-storage-and-sync.md)                       | Cache synced events in SQLite with transactional replacement                                      |
| [023](./023-hidden-events-storage.md)                                 | Store hidden-event identities in MMKV and filter at the source seam                               |
| [024](./024-event-checklist-storage-and-surfacing.md)                 | Persist checklists in SQLite and share event details                                              |
| [026](./026-fcm-messaging-seam.md)                                    | Keep native FCM behind the Firebase seam                                                          |
| [027](./027-fcm-subscription-registration.md)                         | Treat local notification preferences as registration source of truth                              |
| [028](./028-fcm-tap-routing.md)                                       | Refetch on messages and navigate only on taps                                                     |
| [032](./032-calendar-kit-vendor-patch-live-anchor.md)                 | Patch calendar-kit's live scroll anchor                                                           |
| [033](./033-calendar-renderer-module-boundary.md)                     | Own the calendar renderer boundary inside the calendar feature                                    |
| [034](./034-settings-third-tab-identity.md)                           | Use Settings as the canonical third tab and secondary-destination hub                             |
| [035](./035-display-timezone-preference.md)                           | Resolve worldwide display-timezone intent at one seam                                             |
| [036](./036-native-onboarding-pager.md)                               | Use the native pager bridge for onboarding                                                        |
| [037](./037-self-hosted-ota-runtime.md)                               | Self-host signed OTA updates and apply them at foreground boundaries                              |
| [038](./038-isolate-maestro-flow-lifecycles.md)                       | Isolate each Maestro flow in a fresh CLI process                                                  |
| [039](./039-changelog-version-gating.md)                              | Gate bundled Changelog releases with an integer                                                   |
| [040](./040-local-store-builds-and-store-preview.md)                  | Build store binaries locally and distribute `preview` through stores                              |
| [041](./041-school-logo-theme-variants.md)                            | Keep a nullable dark school logo beside the required default logo                                 |
| [042](./042-iphone-ipad-portrait-contract.md)                         | Support iPhone and iPad in resizable portrait and landscape windows                               |
| [043](./043-backend-environment-reset.md)                             | Authorize backend choices explicitly and switch via journaled reset                               |
| [044](./044-jest-per-test-time-budget.md)                             | Set an explicit per-test time budget for the Jest harness                                         |
| [046](./046-activity-cache-merge-and-server-read-watermark.md)        | Merge the Activity cache by log id and read it against server time                                |
| [047](./047-ephemeral-calendar-import-draft.md)                       | Hold the calendar-import draft in an ephemeral, Stack-scoped context                              |
| [048](./048-activity-refresh-single-flight-and-token-precondition.md) | Deduplicate Activity refreshes in-module and never request with zero tokens                       |
| [049](./049-activity-trigger-edges-and-failure-isolation.md)          | Wire Activity's triggers as independent edges into one seam, and let none of them fail its caller |
| [050](./050-token-authorized-shared-calendar-rename.md)               | Authorize shared calendar rename by token possession                                              |
| [051](./051-path-level-v1-prefix-without-global-versioning.md)        | Version individual controllers by path                                                            |
| [052](./052-eventual-calendar-name-convergence-through-sync.md)       | Converge calendar names through a name-only sync write                                            |
| [053](./053-react-doctor-changed-code-gate.md)                        | Keep React Doctor advisory globally and blocking on changed code                                  |
| [054](./054-shared-root-page-semantics.md)                            | Share root-page semantics while keeping platform placement native                                 |
| [055](./055-native-e2e-daily-health-signal.md)                        | Run native E2E as a daily/manual health signal                                                    |
| [056](./056-compose-native-dialog-behind-chrome.md)                   | Compose divergent native dialogs behind the chrome seam                                           |
| [057](./057-three-journey-native-smoke-budget.md)                     | Limit daily native smoke to three durable business journeys                                       |
| [058](./058-activity-virtual-fragment-pagination.md)                  | Page Activity as stable byte-bounded virtual fragments                                            |
| [059](./059-calendar-import-finalization.md)                          | Finalize import above onboarding with checkpointed creation and serialized event sync             |
| [060](./060-platform-native-settings-composition.md)                  | Compose platform-native settings behind the chrome boundary                                       |
| [061](./061-calendar-conflict-pointer-and-assistive-targets.md)       | Separate Calendar conflict pointer and assistive targets                                          |
| [062](./062-calendar-windowed-native-scrollview-paging.md)            | Page the Calendar with a windowed native horizontal ScrollView                                    |
| [063](./063-platform-type-ramp.md)                                    | Resolve the type ramp per platform in the theme layer                                             |
| [064](./064-in-house-component-gallery.md)                            | Review components in an in-house on-device gallery, not Storybook                                 |
| [065](./065-icon-text-scaling.md)                                     | Make icons declare their text scaling, and draw Android glyphs in their own box                   |
| [066](./066-device-local-date-picker-seam-and-timezone-ci.md)         | Convert the Android date picker day in the chrome seam, and prove the suite in three time zones   |
| [067](./067-button-family.md)                                         | One `Button` family with closed variants and a layout-only style                                  |
| [068](./068-design-layer-barrel-and-gallery-entry.md)                 | Design primitives behind `@/design`, the gallery behind the developer-only `@/design/gallery`     |
| [069](./069-status-view.md)                                           | One `StatusView` for loading, empty and error states                                              |
| [070](./070-text-field.md)                                            | One `TextField` and a product-free `DateTimeField`                                                |
| [071](./071-native-e2e-runs-every-scheduled-day.md)                   | Run both native E2E platforms on every scheduled day, with no skip                                |
| [072](./072-native-list-seam.md)                                      | The native list seam is `NativeList*`, with no feature-owned row adapters                         |
| [073](./073-list-row-family.md)                                       | `ListRow` family for RN lists; Android `NativeListRow` semantics through a local Compose modifier |
| [074](./074-badge-and-color-dot.md)                                   | `Badge` with a closed tone and a required accessibility choice; a decorative `ColorDot`           |
| [075](./075-header-and-floating-actions.md)                           | `useHeaderActions` renders native header actions per platform; one M3 `FloatingAction`              |
| [076](./076-event-surface.md)                                        | `EventSurface` draws every event tile: theme-owned resolver, tint, clipped accent stripe          |
| [077](./077-visual-style-lint-ratchet.md)                            | Style literals, raw `Text`/`Modal` and DS import bans are lint gates with shrink-only allowlists; migrated screens are a grow-only contract |
| [078](./078-color-swatch-field.md)                                   | `ColorSwatchField` is the single-color choice; hand-built radio groups are a lint error           |
| [079](./079-thumbnail.md)                                            | `Thumbnail` leads image-led list rows: logo chip, monogram fallback, scheme-aware source          |
| [080](./080-native-design-foundation.md)                           | Inset-grouped surfaces via `RootPage surface`, route presets, platform-split `SheetHeader` / `HeaderToolbar` |
| [081](./081-oxlint-oxfmt.md)                                         | Oxlint + Oxfmt replace ESLint + Prettier; repo-local rules run as a JS plugin, boundaries by path |
| [082](./082-root-pnpm-workspace.md)                                  | One root pnpm 12 workspace (web, server, mobile, openapi) with the global virtual store |

> `045` is intentionally left free: the open source-recovery PR carries an ADR
> numbered `044` that collides with the merged one above and renumbers to `045`
> when it rebases. An ADR-number collision is invisible to git — two different
> filenames merge as two clean adds — so it only surfaces when someone reads this
> index. If that PR is closed unmerged, `045` is free to reuse.
>
> The import-draft ADR was authored as `045` and renumbered to `047` when its
> branch merged `main` and found the reservation above — the collision this note
> exists to catch, caught by reading the index rather than by git. It has since
> merged, so `047` is taken, not free. `048` skipped past both.
>
> `049` belongs to [PR #328](https://github.com/timecalendar/timecalendar/pull/328).
> Its open-PR reservation was detected before the calendar naming/import decisions
> took `050`–`052`, so all four records remain distinct after the branches meet.
>
> A filename census finds TAKEN numbers, but only this prose finds RESERVED ones.
> The reservation on `045` is invisible to `grep decisions/` because the PR holding
> it still carries its pre-renumber filename `044-…`. Before choosing a number,
> re-check open PRs with `gh pr diff <N> --name-only | grep decisions/` and read this
> note; do not assume the highest merged number plus one or reuse `045` while its PR
> remains open.

## Superseded or completed records

ADRs 004, 005, 008–010, 012, 015–017, 020, 022, 025, and 029–031 remain as
short historical pointers because migration documents link to them. They should not be
copied as current guidance; the topical pages above are authoritative.

Use [TEMPLATE.md](./TEMPLATE.md) only when the decision meets this policy.
