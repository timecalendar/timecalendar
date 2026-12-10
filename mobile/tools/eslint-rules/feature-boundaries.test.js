const path = require("node:path")

const rule = require("./feature-boundaries")
const { createRuleTester } = require("./rule-tester")

// Filenames resolve against mobile/, where the rule classifies src/ paths.
const ruleTester = createRuleTester("tsx", {
  cwd: path.resolve(__dirname, "..", ".."),
})

const at = (filename, code) => ({ filename, code })
const bad = (filename, code, messageId) => ({
  filename,
  code,
  errors: [{ messageId }],
})

ruleTester.run("feature-boundaries", rule, {
  valid: [
    // B-1: the data/ sublayer is the one that may reach the seams.
    at("src/features/agenda/data/repo.ts", `import { db } from "@/db"`),
    at(
      "src/features/agenda/data/api.ts",
      `import { getX } from "@/api/generated/schools/schools"`,
    ),
    // A barrel re-exporting its data/ sublayer is not a sublayer.
    at("src/features/agenda/index.ts", `export * from "./data"`),
    // B-2: a sibling's sub-barrel, or another feature's barrel, is fine.
    at(
      "src/features/agenda/ui/screen.tsx",
      `import { useAgenda } from "@/features/agenda/data"`,
    ),
    at(
      "src/features/agenda/ui/screen.tsx",
      `import { useSettings } from "@/features/settings"`,
    ),
    // B-3 exception: the root layout runs the startup migration runner.
    at("src/app/_layout.tsx", `import { runMigrations } from "@/db/migrate"`),
    // B-4: infra may import the settings prefs feature.
    at(
      "src/hooks/use-color-scheme.ts",
      `import { usePrefs } from "@/features/settings/prefs"`,
    ),
    // B-7: the design layer consumes shared seams.
    at(
      "src/design/button/button.tsx",
      `import { useTheme } from "@/theme"\nimport { Host } from "@/components/chrome"`,
    ),
    // Packages and files outside src/ are not classified.
    at("src/features/agenda/ui/screen.tsx", `import { db } from "drizzle-orm"`),
    at("scripts/tool.ts", `import { db } from "@/db"`),
  ],
  invalid: [
    bad("src/features/agenda/ui/screen.tsx", `import { db } from "@/db"`, "b1"),
    bad(
      "src/features/agenda/domain/rules.ts",
      `import type { School } from "@/api/generated/timeCalendar.schemas"`,
      "b1",
    ),
    bad(
      "src/features/agenda/ui/screen.tsx",
      `export { db } from "@/db/client"`,
      "b1",
    ),
    bad(
      "src/features/agenda/ui/screen.tsx",
      `const load = () => import("@/db")`,
      "b1",
    ),
    bad(
      "src/features/agenda/ui/screen.tsx",
      `import { useAgenda } from "@/features/agenda"`,
      "b2",
    ),
    bad(
      "src/features/agenda/data/hooks.ts",
      `import { useAgenda } from "@/features/agenda/index"`,
      "b2",
    ),
    bad("src/app/agenda.tsx", `import { db } from "@/db"`, "b3"),
    bad(
      "src/components/app-tabs.tsx",
      `import { getX } from "@/api/generated/schools/schools"`,
      "b3",
    ),
    bad(
      "src/components/chrome/native-tabs.tsx",
      `import { runMigrations } from "@/db/migrate"`,
      "b3",
    ),
    bad(
      "src/design/list/list-row.tsx",
      `import { useAgenda } from "@/features/agenda"`,
      "b7",
    ),
    bad(
      "src/design/list/list-row.tsx",
      `import { useAgenda } from "@/features/agenda/data"`,
      "b7",
    ),
    bad(
      "src/design/list/list-row.tsx",
      `import About from "@/app/about"`,
      "b7",
    ),
    bad("src/design/list/list-row.tsx", `import { db } from "@/db"`, "b7"),
  ],
})
