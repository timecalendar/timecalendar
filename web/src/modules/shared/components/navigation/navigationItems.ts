export type NavigationItem = {
  label: string
  to: "/" | "/app" | "/ecoles" | "/about" | "/support"
}

export const navigationItems: readonly NavigationItem[] = [
  { label: "Accueil", to: "/" },
  { label: "Calendrier", to: "/app" },
  { label: "Établissements", to: "/ecoles" },
  { label: "À propos", to: "/about" },
  { label: "Aide", to: "/support" },
]
