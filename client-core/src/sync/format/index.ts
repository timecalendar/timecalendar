/**
 * The last format of the contract. It grows with a new field or kind.
 *
 * Both apps send it as `format`: each has a place for every field and kind. An app that
 * has none yet for those of a next format needs a constant of its own here, with the
 * number before, and keeps the rest as it came. Another number makes a device download the
 * account again, once. It is a part of the runtime version of the phone app, so it needs a
 * new store build.
 *
 * No import here: the configuration of the phone app reads this file.
 */
export const SYNC_FORMAT = 2
