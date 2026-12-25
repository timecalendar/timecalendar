import "@timecalendar/design/fonts.css"
import type { Preview } from "@storybook/react-vite"
import { withAppTheme } from "./withAppTheme"

const preview: Preview = {
  decorators: [withAppTheme],
  // Before a story renders: a font that comes later moves what a story measures.
  loaders: [
    async () => {
      await Promise.all(Array.from(document.fonts, (font) => font.load()))
    },
  ],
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
    language: {
      description: "Language",
      toolbar: {
        title: "Language",
        icon: "globe",
        items: [
          { value: "fr", title: "Français" },
          { value: "en", title: "English" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { scheme: "light", language: "fr" },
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
        smallPhone: {
          name: "Small phone 320",
          styles: { width: "320px", height: "568px" },
          type: "mobile",
        },
      },
    },
  },
}

export default preview
