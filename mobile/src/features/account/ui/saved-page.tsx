import { accountRoute } from "./account-route"
import { SavedContent } from "./session/saved-content"

// T25. Behind [What is saved], before anybody signs in.
export const SavedPage = accountRoute(SavedContent)
