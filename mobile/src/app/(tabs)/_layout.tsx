import { AdaptiveWorkspaceShell } from "@/components/workspace/adaptive-workspace-shell"
import { ChangelogGate } from "@/features/changelog"
import { StartupTabsGate } from "@/features/legacy-migration"
import { FirstLaunchOnboardingGate } from "@/features/onboarding"

// The gates belong to the eligible tabs hierarchy, so onboarding siblings can
// never be covered by the automatic what's-new presentation, and the first-
// launch onboarding push only ever starts from the tabs (G3-C1).
export default function TabsLayout() {
  return (
    <StartupTabsGate>
      <ChangelogGate />
      <FirstLaunchOnboardingGate />
      <AdaptiveWorkspaceShell />
    </StartupTabsGate>
  )
}
