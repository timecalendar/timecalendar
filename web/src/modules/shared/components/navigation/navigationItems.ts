export type NavigationItem = {
  /** Key of the link's label in the `common` namespace. */
  labelKey: `navigation.items.${"home" | "calendar" | "schools" | "about" | "support"}`
  to: "/" | "/app" | "/ecoles" | "/about" | "/support"
}

export const navigationItems: readonly NavigationItem[] = [
  { labelKey: "navigation.items.home", to: "/" },
  { labelKey: "navigation.items.calendar", to: "/app" },
  { labelKey: "navigation.items.schools", to: "/ecoles" },
  { labelKey: "navigation.items.about", to: "/about" },
  { labelKey: "navigation.items.support", to: "/support" },
]
