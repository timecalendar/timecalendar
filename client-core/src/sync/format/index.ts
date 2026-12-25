/**
 * The last format of the contract. It grows with a new field or kind.
 *
 * No import here: the configuration of the phone app reads this file.
 */
export const SYNC_FORMAT = 2

/**
 * What each app sends as `format`: the last one of which it has a place for every
 * field and kind. Until then it keeps the rest as it came. Another number makes the
 * device download the account again, once.
 *
 * The one of the phone is a part of the runtime version of its app, so another number
 * needs a new store build.
 */
export const PHONE_SYNC_FORMAT = 1
export const WEBSITE_SYNC_FORMAT = 1
