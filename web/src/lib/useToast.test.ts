import { expect, it } from "vitest"

const sources = import.meta.glob<string>("/src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
})

it("is the only way to show a message that can name something of a student", () => {
  const files = Object.entries(sources)
    .filter(([path]) => !/\.(test|stories)\.tsx?$|\/testing\//.test(path))
    .filter(([, source]) => /(?:from|import\()\s*["']sonner["']/.test(source))
    .map(([path]) => path)
  expect(files.toSorted()).toEqual([
    // The messages of the router, about the page itself.
    "/src/lib/toast.ts",
    "/src/lib/useToast.ts",
    // Takes them away when the visit is over.
    "/src/modules/account/business/useVisit.ts",
    // Only counts them, to stay above.
    "/src/modules/calendar/components/PersonalEvents/NewEventFabUI.tsx",
    "/src/router.tsx",
  ])
})
