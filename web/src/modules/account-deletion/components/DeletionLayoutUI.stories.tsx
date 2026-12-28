import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { DeletionEffectUI } from "./DeletionEffectUI"
import { DeletionLayoutUI } from "./DeletionLayoutUI"
import { SignInToDeleteUI } from "./SignInToDeleteUI"
import { WriteToSupportUI } from "./WriteToSupportUI"

// The page without its actions, which need the server.
const meta = {
  title: "Account deletion/Page",
  component: DeletionLayoutUI,
  args: { lang: "fr", isOffered: true },
  parameters: { layout: "fullscreen" },
  // The link to the other language needs a router.
  decorators: [
    (Story) => (
      <RouterProvider
        router={createRouter({
          routeTree: createRootRoute({ component: Story }),
          history: createMemoryHistory(),
        })}
      />
    ),
  ],
  render: ({ lang, isOffered }) => (
    <DeletionLayoutUI lang={lang} isOffered={isOffered}>
      {isOffered && (
        <>
          <SignInToDeleteUI lang={lang} />
          <DeletionEffectUI lang={lang} />
        </>
      )}
      <WriteToSupportUI lang={lang} isAlone={!isOffered} />
    </DeletionLayoutUI>
  ),
} satisfies Meta<typeof DeletionLayoutUI>

export default meta
type Story = StoryObj<typeof meta>

export const French: Story = {}
export const English: Story = { args: { lang: "en" } }
export const OnlyByEmail: Story = { args: { isOffered: false } }
export const Phone: Story = {
  args: { lang: "en" },
  globals: { viewport: { value: "phone" } },
}
