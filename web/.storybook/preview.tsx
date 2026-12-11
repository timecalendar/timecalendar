import "@timecalendar/design/fonts.css"
import type { Preview } from "@storybook/react-vite"
import { withAppTheme } from "./withAppTheme"

const preview: Preview = {
  decorators: [withAppTheme],
  globalTypes: {
    scheme: {
      description: "Colour scheme",
      toolbar: {
        title: "Scheme",
        icon: "mirror",
        items: [
          { value: "light", title: "Light", icon: "sun" },
          { value: "dark", title: "Dark", icon: "moon" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { scheme: "light" },
  parameters: {
    layout: "centered",
    a11y: { test: "error" },
    viewport: {
      options: {
        phone: {
          name: "Phone 390",
          styles: { width: "390px", height: "844px" },
          type: "mobile",
        },
      },
    },
  },
}

export default preview
