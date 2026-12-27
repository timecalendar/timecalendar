const NAMES: Record<string, string> = { google: "Google", apple: "Apple" }

// The word alone, never a part of an address.
const ALONE = /(?<=^|\s)(google|apple)(?=\s|\.(?:\s|$)|$)/g

/** Some pages of Keycloak only give the short name of the realm settings. */
export const providerName = (alias: string) => NAMES[alias] ?? alias

/** The same short names, in the middle of a text that Keycloak wrote. */
export const nameProviders = (text: string) => text.replace(ALONE, providerName)
