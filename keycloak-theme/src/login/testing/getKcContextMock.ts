import { createGetKcContextMock } from "keycloakify/login/KcContext"

const providers = ["google", "apple"].map((alias) => ({
  alias,
  loginUrl: `#${alias}`,
  providerId: "oidc",
  iconClasses: "",
  displayName: alias === "google" ? "Google" : "Apple",
}))

/** The data of Keycloak with the settings of the TimeCalendar realm. */
export const { getKcContextMock } = createGetKcContextMock({
  kcContextExtension: { themeName: "timecalendar" as const, properties: {} },
  kcContextExtensionPerPage: {
    "login.ftl": {},
    "login-verify-email.ftl": {},
    "login-update-password.ftl": { passwordPolicies: { length: 12 } },
    "error.ftl": {},
    "register.ftl": {
      social: { providers },
      url: { loginResetCredentialsUrl: "#reset" },
    },
  },
  overrides: {
    realm: { name: "timecalendar", registrationEmailAsUsername: true },
    url: {
      loginAction: "#action",
      loginUrl: "#login",
      loginRestartFlowUrl: "#restart",
    },
    locale: {
      supported: [
        { languageTag: "en", label: "English", url: "#en" },
        { languageTag: "fr", label: "Français", url: "#fr" },
      ],
    },
  },
  overridesPerPage: {
    "login.ftl": {
      social: { providers },
      url: { loginResetCredentialsUrl: "#reset", registrationUrl: "#register" },
    },
    "info.ftl": {
      actionUri: undefined,
      client: { baseUrl: undefined },
      messageHeader: undefined,
    },
    "error.ftl": { client: { baseUrl: undefined } },
    "logout-confirm.ftl": { client: { baseUrl: undefined } },
  },
})
