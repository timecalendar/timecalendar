import type { ComponentType } from "react"
import type { KcContext, PageProps } from "../KcContext"
import type { I18n } from "../i18n"
import { AddProviderPage } from "./AddProviderPage"
import { ChooseWayPage } from "./ChooseWayPage"
import { EmailAddressPage } from "./EmailAddressPage"
import { ErrorPage } from "./ErrorPage"
import { InfoPage } from "./InfoPage"
import { LinkAccountPage } from "./LinkAccountPage"
import { LinkByEmailPage } from "./LinkByEmailPage"
import { LoginPage } from "./LoginPage"
import { PageExpiredPage } from "./PageExpiredPage"
import { RegisterPage } from "./RegisterPage"
import { ReplaceProviderPage } from "./ReplaceProviderPage"
import { ResetPasswordPage } from "./ResetPasswordPage"
import { SignOutPage } from "./SignOutPage"
import { UpdatePasswordPage } from "./UpdatePasswordPage"
import { VerifyEmailPage } from "./VerifyEmailPage"

type PageId = KcContext["pageId"]

/** Every page that a student can meet with the realm of TimeCalendar. */
export const pages = {
  "login.ftl": LoginPage,
  "register.ftl": RegisterPage,
  "login-verify-email.ftl": VerifyEmailPage,
  "login-reset-password.ftl": ResetPasswordPage,
  "login-update-password.ftl": UpdatePasswordPage,
  "update-email.ftl": EmailAddressPage,
  "login-update-profile.ftl": EmailAddressPage,
  "idp-review-user-profile.ftl": EmailAddressPage,
  "login-idp-link-confirm.ftl": LinkAccountPage,
  "login-idp-link-confirm-override.ftl": ReplaceProviderPage,
  "login-idp-link-email.ftl": LinkByEmailPage,
  "link-idp-action.ftl": AddProviderPage,
  "select-authenticator.ftl": ChooseWayPage,
  "info.ftl": InfoPage,
  "error.ftl": ErrorPage,
  "logout-confirm.ftl": SignOutPage,
  "login-page-expired.ftl": PageExpiredPage,
} satisfies { [Id in PageId]?: ComponentType<PageProps<Id>> }

type AnyPage = ComponentType<{ kcContext: KcContext; i18n: I18n }>

export const findPage = (pageId: PageId) =>
  (pages as unknown as Partial<Record<PageId, AnyPage>>)[pageId]
