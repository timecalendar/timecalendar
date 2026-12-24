// The buttons that open Google and Apple keep the colours of each brand, not ours:
// https://developers.google.com/identity/branding-guidelines
// https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
export const SignInBrands = {
  google: {
    light: { background: "#FFFFFF", border: "#747775", text: "#1F1F1F" },
    dark: { background: "#131314", border: "#8E918F", text: "#E3E3E3" },
  },
  apple: {
    light: { background: "#000000", border: "#000000", text: "#FFFFFF" },
    dark: { background: "#FFFFFF", border: "#FFFFFF", text: "#000000" },
  },
} as const
