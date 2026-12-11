export type NavigationItem = {
  label: string
  to: "/" | "/ecoles" | "/about" | "/support"
}

export const navigationItems: readonly NavigationItem[] = [
  { label: "Accueil", to: "/" },
  { label: "Établissements", to: "/ecoles" },
  { label: "À propos", to: "/about" },
  { label: "Aide", to: "/support" },
]
