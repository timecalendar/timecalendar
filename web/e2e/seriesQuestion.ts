import type { Page } from "@playwright/test"

/**
 * A question about a series takes no answer for its first half second: a second press was
 * for the page before. Nothing shows it on screen, so this waits as long as a student who
 * reads the question.
 */
export const readTheQuestion = (page: Page) => page.waitForTimeout(700)
