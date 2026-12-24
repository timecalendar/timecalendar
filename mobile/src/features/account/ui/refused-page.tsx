import { accountRoute } from "./account-route"
import { RefusedContent } from "./trouble/refused-content"

// T30. Behind [View], on the account screen.
export const RefusedPage = accountRoute(RefusedContent)
