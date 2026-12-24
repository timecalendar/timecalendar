import react from "@vitejs/plugin-react"
import { keycloakify } from "keycloakify/vite-plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    dedupe: [
      "react",
      "react-dom",
      "@mui/material",
      "@emotion/react",
      "@emotion/styled",
    ],
  },
  plugins: [
    react(),
    keycloakify({
      themeName: "timecalendar",
      accountThemeImplementation: "none",
      keycloakVersionTargets: {
        "22-to-25": false,
        "all-other-versions": "timecalendar-keycloak-theme.jar",
      },
      kcContextExclusionsFtl: "./src/login/page-context.ftl",
    }),
  ],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/testSetup.ts"],
    // A page takes a few seconds on a busy computer.
    testTimeout: 20_000,
    include: ["src/**/*.test.{ts,tsx}"],
  },
})
