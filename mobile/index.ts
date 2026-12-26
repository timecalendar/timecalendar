// The entry file of the app. The order matters: iOS and Android can start the app for
// a message, without a screen, so the background handler comes before the router.
import "@/features/background-refresh/start"
import "expo-router/entry"
