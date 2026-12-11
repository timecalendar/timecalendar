import { lyrolabFrontend } from "@lyrolab/frontend-shared/oxlint"
import { defineConfig } from "oxlint"

// The shared Lyrolab frontend preset (recommended + type-aware rules, React
// Query wrapper boundaries, react-hooks v7, Storybook) plus the jsx-a11y and
// import rules this site has always run. `i18n` stays off until the user-facing
// strings move to translation catalogs.
const preset = lyrolabFrontend({
  typeChecked: true,
  storybook: true,
  i18n: false,
  ignores: [
    "src/routeTree.gen.ts",
    ".output/",
    "dist/",
    ".tanstack/",
    ".nitro/",
    "storybook-static/",
    "test-results/",
    "playwright-report/",
  ],
})

export default defineConfig({
  ...preset,
  plugins: [...(preset.plugins ?? []), "jsx-a11y", "import"],
  env: { ...preset.env, node: true },
  rules: {
    ...preset.rules,
    // TanStack Router's control flow: loaders and guards throw `redirect()`
    // and `notFound()` results, which are not Error objects by design.
    "typescript/only-throw-error": [
      "error",
      {
        allow: [
          {
            from: "package",
            package: "@tanstack/router-core",
            name: ["Redirect", "NotFoundError"],
          },
        ],
      },
    ],

    // eslint-plugin-react `recommended` (jsx-runtime flavour).
    "react/display-name": "error",
    "react/jsx-key": "error",
    "react/jsx-no-comment-textnodes": "error",
    "react/jsx-no-duplicate-props": "error",
    "react/jsx-no-undef": "error",
    "react/no-children-prop": "error",
    "react/no-danger-with-children": "error",
    "react/no-direct-mutation-state": "error",
    "react/no-find-dom-node": "error",
    "react/no-is-mounted": "error",
    "react/no-render-return-value": "error",
    "react/no-string-refs": "error",
    "react/no-unescaped-entities": "error",
    "react/require-render-return": "error",

    "import/no-anonymous-default-export": "warn",

    "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
    "jsx-a11y/aria-props": "warn",
    "jsx-a11y/aria-proptypes": "warn",
    "jsx-a11y/aria-unsupported-elements": "warn",
    "jsx-a11y/role-has-required-aria-props": "warn",
    "jsx-a11y/role-supports-aria-props": "warn",
    // Oxlint enables these beyond the ESLint baseline. The error dialog's
    // autofocus is deliberate, MUI's Typography takes heading children through
    // props, and a list role on MUI's Grid keeps its layout.
    "jsx-a11y/no-autofocus": "off",
    "jsx-a11y/heading-has-content": "off",
    "jsx-a11y/prefer-tag-over-role": "off",
  },
  overrides: [
    ...(preset.overrides ?? []),

    // Temporary ratchet: files written before the shared preset was adopted.
    // Each entry is file-scoped so new files get the full rule set.
    {
      // TODO(harmonize): remove once refactored in Wave 2 (one component per file).
      files: [
        "src/design/components/BrandMark/BrandMark.tsx",
        "src/design/components/StatusBadge/StatusBadge.tsx",
        "src/modules/assistant/components/groups/SelectAssistant.tsx",
        "src/modules/calendar/components/AddCalendarDialog.tsx",
        "src/modules/calendar/components/CalendarList.tsx",
        "src/modules/calendar/components/CourseSearchDialog.tsx",
        "src/modules/calendar/components/EventDetailSheet.tsx",
        "src/modules/calendar/components/MobileDayView.tsx",
        "src/modules/calendar/components/SubjectEditorSheet.tsx",
        "src/modules/calendar/components/TimedCalendarGrid.tsx",
        "src/modules/calendar/components/WelcomeEmptyState.tsx",
        "src/modules/calendar/pages/CalendarWorkspacePage.tsx",
        "src/modules/mockups/calendar-confetti/CalendarConfettiPage.tsx",
        "src/modules/privacy-policy/components.tsx",
        "src/modules/public-calendar/components/PublicTimetableHeader.tsx",
        "src/modules/public-calendar/components/PublicTimetableStates.tsx",
        "src/modules/public-calendar/pages/PublicTimetablePage.tsx",
        "src/modules/school/components/SchoolCTA.tsx",
        "src/modules/school/components/SchoolHero.tsx",
        "src/modules/school/components/SchoolsGrid.tsx",
        "src/modules/school/components/SchoolsHero.tsx",
        "src/modules/shared/components/RouterLink.tsx",
        "src/modules/shared/components/ui/PageSection.tsx",
        "src/modules/support/SupportLayout.tsx",
      ],
      rules: { "react/no-multi-comp": "off" },
    },
    {
      // TODO(harmonize): remove once refactored in Wave 2 (move these React
      // Query calls into data/queries wrappers).
      files: [
        "src/modules/calendar/components/AddCalendarDialog.tsx",
        "src/modules/calendar/hooks/useCalendarSync.ts",
        "src/modules/public-calendar/data/usePublicCalendar.ts",
      ],
      rules: {
        "no-restricted-imports": "off",
        "@tanstack/query/no-unstable-deps": "off",
      },
    },
    {
      // TODO(harmonize): remove once refactored in Wave 2 (dead stores).
      files: [
        "src/modules/calendar/components/LinkifiedText.tsx",
        "src/modules/calendar/store/calendarStore.ts",
      ],
      rules: { "no-useless-assignment": "off" },
    },
    {
      // TODO(harmonize): remove once refactored in Wave 2 (`let` to `const`).
      files: ["src/modules/calendar/store/calendarStore.test.ts"],
      rules: { "prefer-const": "off" },
    },
  ],
})
