import { ACCOUNT_SWITCHES_DEFAULT } from "config/constants"

/**
 * Attributes Flipt segments match on. Flipt reads the OFREP context as a
 * string map, so every attribute is a string. `targetingKey` identifies the
 * subject (a calendar, a device...): percentage rollouts hash it, and without
 * one Flipt draws a random key per evaluation.
 */
export type FeatureFlagContext = Readonly<
  { targetingKey?: string } & Record<string, string>
>

/** An on/off switch (`BOOLEAN_FLAG_TYPE` in Flipt). */
export type BooleanFeatureFlag = Readonly<{
  key: string
  /** Served when the flag is missing, or its source is unreachable. */
  defaultValue: boolean
}>

/**
 * A multi-variant flag (`VARIANT_FLAG_TYPE` in Flipt): evaluates to the key of
 * the matched variant. A variant key outside `variants` evaluates to the
 * default, so code never branches on a variant it does not know.
 */
export type VariantFeatureFlag<Variant extends string = string> = Readonly<{
  key: string
  variants: readonly Variant[]
  defaultValue: Variant
}>

/** On in local work, off everywhere else. */
const localSwitch = (key: string): BooleanFeatureFlag => ({
  key,
  defaultValue: ACCOUNT_SWITCHES_DEFAULT,
})

/**
 * Every flag the server evaluates, with the value it falls back to. Add new
 * flags here, create them in each Flipt environment (see the module README),
 * and evaluate them with `FeatureFlagService.isEnabled` / `getVariant`.
 *
 * With Flipt, only these keys are sent to it: any other key, including those
 * the anonymous GET /feature-flags/evaluate is asked for, evaluates to its
 * default without a request.
 */
export const FEATURE_FLAGS = {
  // Accounts and sync. Read them with `AccountSwitches` only.
  /** Off: every route of accounts and sync pauses, except leaving. */
  accountSync: localSwitch("account-sync"),
  /** Off: a phone that is signed out does not show the account. */
  accountSignInPhone: localSwitch("account-sign-in-phone"),
  /** Off: the same, on the website. */
  accountSignInWeb: localSwitch("account-sign-in-web"),
  /** Off: existing accounts work, and nobody can start one. */
  accountCreation: localSwitch("account-creation"),
  // Events that repeat. Read them with `RepeatSwitches` only.
  /** Off: the phone does not offer to repeat an event. A series shows anyway. */
  repeatPhone: localSwitch("repeat-phone"),
  /** Off: the same, on the website. */
  repeatWeb: localSwitch("repeat-web"),
} as const satisfies Record<string, BooleanFeatureFlag | VariantFeatureFlag>

export const REGISTERED_FLAGS: readonly (
  | BooleanFeatureFlag
  | VariantFeatureFlag
)[] = Object.values<BooleanFeatureFlag | VariantFeatureFlag>(FEATURE_FLAGS)

export const REGISTERED_FLAG_KEYS: ReadonlySet<string> = new Set(
  REGISTERED_FLAGS.map((flag) => flag.key),
)
