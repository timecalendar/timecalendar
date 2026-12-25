import type { DeepPartial } from "keycloakify/tools/DeepPartial"
import type { PageContext } from "../KcContext"
import type { I18n } from "../i18n"
import type { pages } from "../pages"

type MessageKey = Parameters<I18n["msgStr"]>[0]
type Text = [key: MessageKey, ...args: string[]]

type StateOf<PageId extends keyof typeof pages> = {
  pageId: PageId
  context?: DeepPartial<PageContext<PageId>>
  message?: { type: "success" | "warning" | "error" | "info"; text: Text }
  messageHeader?: Text
  /** Keycloak joins the errors of a field with a space. */
  fieldErrors?: Record<string, Text[]>
  /** What the pages before this one left in the tab. */
  waitedForEmail?: boolean
}

export type PageState = {
  [PageId in keyof typeof pages]: StateOf<PageId>
}[keyof typeof pages]

const ADDRESS = "lea.martin@example.test"
const LONG_ADDRESS = "marie-antoinette.de-la-rochefoucauld@etu.example.test"

/** Each page in each state that a student can meet. */
export const states = {
  signIn: { pageId: "login.ftl" },
  signInRefused: {
    pageId: "login.ftl",
    context: { login: { username: ADDRESS } },
    message: { type: "error", text: ["invalidUserMessage"] },
    fieldErrors: { username: [["invalidUserMessage"]] },
  },
  signInLocked: {
    pageId: "login.ftl",
    message: { type: "error", text: ["accountDisabledMessage"] },
  },
  signInTooLate: {
    pageId: "login.ftl",
    message: { type: "error", text: ["loginTimeout"] },
  },
  signInAfterEmail: {
    pageId: "login.ftl",
    context: { login: { username: ADDRESS } },
    message: { type: "error", text: ["loginTimeout"] },
    waitedForEmail: true,
  },
  signInAfterReset: {
    pageId: "login.ftl",
    context: { login: { username: ADDRESS } },
    message: { type: "success", text: ["emailSentMessage"] },
  },
  signInAgain: {
    pageId: "login.ftl",
    context: {
      hasPassword: true,
      usernameHidden: true,
      auth: {
        attemptedUsername: ADDRESS,
        showUsername: true,
        showResetCredentials: false,
      },
    },
    message: { type: "info", text: ["reauthenticate"] },
  },
  signInAgainWithoutPassword: {
    pageId: "login.ftl",
    context: {
      hasPassword: false,
      usernameHidden: true,
      auth: {
        attemptedUsername: ADDRESS,
        showUsername: true,
        showResetCredentials: false,
      },
    },
    message: { type: "info", text: ["reauthenticate"] },
  },
  linkWithPassword: {
    pageId: "login.ftl",
    context: {
      url: { loginAction: "#/login-actions/first-broker-login" },
      login: { username: ADDRESS },
      social: { providers: [] },
      auth: { showTryAnotherWayLink: true },
    },
    message: {
      type: "info",
      text: ["federatedIdentityConfirmReauthenticateMessage", "Google"],
    },
  },
  register: { pageId: "register.ftl" },
  registerInvalid: {
    pageId: "register.ftl",
    fieldErrors: { email: [["invalidEmailMessage"]] },
  },
  registerTaken: {
    pageId: "register.ftl",
    fieldErrors: { email: [["emailExistsMessage"]] },
  },
  waitForEmail: {
    pageId: "login-verify-email.ftl",
    context: { hasPassword: false, user: { email: ADDRESS } },
    message: { type: "warning", text: ["verifyEmailMessage"] },
  },
  waitForLongAddress: {
    pageId: "login-verify-email.ftl",
    context: { hasPassword: true, user: { email: LONG_ADDRESS } },
    message: { type: "error", text: ["emailVerifySendCooldown", "30"] },
  },
  waitForLink: {
    pageId: "login-idp-link-email.ftl",
    context: {
      idpAlias: "google",
      brokerContext: { username: ADDRESS },
      auth: { showTryAnotherWayLink: true },
    },
  },
  reset: { pageId: "login-reset-password.ftl" },
  resetInvalid: {
    pageId: "login-reset-password.ftl",
    fieldErrors: { username: [["missingUsernameMessage"]] },
  },
  newPassword: {
    pageId: "login-update-password.ftl",
    context: { hasPassword: false },
    message: { type: "warning", text: ["updatePasswordMessage"] },
  },
  newPasswordAgain: {
    pageId: "login-update-password.ftl",
    context: { hasPassword: true, isAppInitiatedAction: true },
    fieldErrors: {
      password: [["invalidPasswordMinLengthMessage", "8"]],
      "password-confirm": [["notMatchPasswordMessage"]],
    },
  },
  changeAddress: {
    pageId: "update-email.ftl",
    context: { isAppInitiatedAction: true },
  },
  addressMissing: { pageId: "idp-review-user-profile.ftl" },
  addressStillMissing: {
    pageId: "idp-review-user-profile.ftl",
    fieldErrors: {
      email: [["missingEmailMessage"], ["error-user-attribute-required"]],
    },
  },
  linkAccount: {
    pageId: "login-idp-link-confirm.ftl",
    context: { idpAlias: "google" },
    message: {
      type: "error",
      text: ["federatedIdentityConfirmLinkMessage", ADDRESS],
    },
  },
  replaceProvider: {
    pageId: "login-idp-link-confirm-override.ftl",
    context: { idpDisplayName: "Google" },
    message: {
      type: "error",
      text: [
        "federatedIdentityConfirmOverrideMessage",
        ADDRESS,
        "Google",
        "lea2@example.test",
        "Google",
        "lea1@example.test",
      ],
    },
  },
  addProvider: {
    pageId: "link-idp-action.ftl",
    context: { idpDisplayName: "Google" },
  },
  chooseWay: {
    pageId: "select-authenticator.ftl",
    context: {
      url: { loginAction: "#/login-actions/first-broker-login" },
      auth: {
        authenticationSelections: [
          {
            authExecId: "email",
            displayName: "idp-email-verification-display-name",
            helpText: "idp-email-verification-help-text",
          },
          {
            authExecId: "password",
            displayName: "idp-username-password-form-display-name",
            helpText: "idp-username-password-form-help-text",
          },
        ],
      },
    },
  },
  confirmAddress: {
    pageId: "info.ftl",
    context: { actionUri: "#confirm" },
    messageHeader: ["confirmEmailAddressVerificationHeader", ADDRESS],
    message: {
      type: "info",
      text: ["confirmEmailAddressVerification", ADDRESS],
    },
  },
  allSet: {
    pageId: "info.ftl",
    context: { messageHeader: "accountUpdatedTitle" },
    message: { type: "success", text: ["accountUpdatedMessage"] },
  },
  confirmLink: {
    pageId: "info.ftl",
    context: { actionUri: "#confirm" },
    messageHeader: ["confirmAccountLinking", "google"],
    message: {
      type: "info",
      text: ["confirmAccountLinkingBody", ADDRESS, "google"],
    },
  },
  alreadyConfirmed: {
    pageId: "info.ftl",
    messageHeader: ["emailVerifiedAlreadyMessageHeader"],
    message: { type: "info", text: ["emailVerifiedAlreadyMessage"] },
  },
  linkExpired: {
    pageId: "error.ftl",
    message: { type: "error", text: ["expiredActionTokenNoSessionMessage"] },
  },
  alreadyLinked: {
    pageId: "error.ftl",
    message: {
      type: "error",
      text: ["identityProviderAlreadyLinkedMessage", "Google"],
    },
  },
  otherStudent: {
    pageId: "error.ftl",
    message: {
      type: "error",
      text: ["differentUserAuthenticated", ADDRESS],
    },
  },
  failed: {
    pageId: "error.ftl",
    context: { traceId: "4bf92f3577b34da6a3ce929d0e0e4736" },
    message: { type: "error", text: ["internalServerError"] },
  },
  failedAtProvider: {
    pageId: "error.ftl",
    context: { client: { baseUrl: "https://timecalendar.app" } },
    message: {
      type: "error",
      text: ["identityProviderUnexpectedErrorMessage"],
    },
  },
  confirmedInOtherTab: {
    pageId: "error.ftl",
    context: { client: { baseUrl: "https://timecalendar.app" } },
    message: { type: "error", text: ["cookieNotFoundMessage"] },
    waitedForEmail: true,
  },
  signOut: { pageId: "logout-confirm.ftl" },
  signedOut: {
    pageId: "info.ftl",
    message: { type: "success", text: ["successLogout"] },
  },
  pageExpired: { pageId: "login-page-expired.ftl" },
} satisfies Record<string, PageState>

export type StateName = keyof typeof states
