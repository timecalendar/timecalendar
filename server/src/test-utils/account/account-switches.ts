import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { featureFlagFactory } from "modules/feature-flag/factories/feature-flag.factory"

const SWITCHES = {
  sync: FEATURE_FLAGS.accountSync,
  signInPhone: FEATURE_FLAGS.accountSignInPhone,
  signInWeb: FEATURE_FLAGS.accountSignInWeb,
  newAccounts: FEATURE_FLAGS.accountCreation,
  repeatPhone: FEATURE_FLAGS.repeatPhone,
  repeatWeb: FEATURE_FLAGS.repeatWeb,
}

/**
 * Writes the rows of `feature_flag`, on unless said otherwise. Every table
 * is emptied before a test, and without a row a switch is off.
 */
export const setAccountSwitches = (
  values: Partial<Record<keyof typeof SWITCHES, boolean>> = {},
) =>
  Promise.all(
    Object.entries(SWITCHES).map(([name, { key }]) =>
      featureFlagFactory().create({
        key,
        enabled: values[name as keyof typeof SWITCHES] ?? true,
      }),
    ),
  )
