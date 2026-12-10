export { HomeScreen as default } from "@/features/home/ui"

// The Home/"Accueil" tab — the today / next-up landing view (ADR 022). A thin
// entrypoint over the home feature's ui sub-barrel (route-structure rule; the
// screen's own test lives beside it). The `(home)` group's _layout wraps it in a
// nested Stack so the OS draws the native large-title bar; a group adds no URL
// segment, so the screen is still "/" (the startup-tab gate, `dismissTo("/")`
// and the cold-start deep link keep resolving).
