import { lyrolabFrontend } from "@lyrolab/frontend-shared/oxlint"
import { defineConfig } from "oxlint"

const base = lyrolabFrontend({ typeChecked: true, ignores: ["coverage/"] })

export default defineConfig({
  ...base,
  overrides: [
    ...(base.overrides ?? []),
    {
      files: ["src/**"],
      rules: {
        "no-restricted-properties": [
          "error",
          {
            property: "toSorted",
            message:
              "The JavaScript engine of the phone app (Hermes) does not have it. Sort a copy.",
          },
        ],
      },
    },
  ],
})
