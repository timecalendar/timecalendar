import { lyrolabFrontend } from "@lyrolab/frontend-shared/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig(
  lyrolabFrontend({ typeChecked: true, ignores: ["coverage/"] }),
)
