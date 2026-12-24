import { i18nBuilder } from "keycloakify/login"
import type { ThemeName } from "../kc.gen"

/**
 * Every text of the sign-in pages. Keycloak reads the same texts for the messages it writes itself,
 * so a key of Keycloak that is changed here is changed everywhere.
 *
 * - The build reads this object without running it: plain strings only, no import, no constant.
 * - Use ’ and never the straight apostrophe: Keycloak removes it from its messages.
 * - docs/projects/cloud-sync/screens.md holds the approved texts.
 */
const { useI18n, ofTypeI18n } = i18nBuilder
  .withThemeName<ThemeName>()
  .withCustomTranslations({
    en: {
      // Words of our own pages.
      tcLanguage: "Language",
      tcOr: "or",
      tcSignIn: "Sign in",
      tcCreateAccount: "First time? Create an account",
      tcForgotPassword: "Forgot password?",
      tcContinueWith: "Continue with {0}",
      tcUseAnotherAccount: "Use another account",
      tcSignInAgain: "Sign in again",
      tcJustChosenTitle: "Enter the password you just chose.",
      tcNotChosenYet: "Not chosen yet?",
      tcChoosePassword: "Choose a password",
      tcRegisterTitle: "Create an account",
      tcRegisterEmail: "Your email address",
      tcRegisterHint:
        "A personal one is better: a school address may be closed.",
      tcRegisterAge: "You are 15 or older, or a parent agrees.",
      tcSendLink: "Send me the link",
      tcPrivacyPolicy: "Privacy policy",
      tcPrivacyPolicyUrl: "https://timecalendar.app/privacy-policy/en",
      tcHaveAccount: "Already have an account? Sign in",
      tcOtherwise: "Otherwise:",
      tcSendNewLink: "Send me a new link",
      tcWaitTitle: "Open the email sent to {0}.",
      tcWaitChoose: "Choose your password, then come back here.",
      tcWaitConfirm: "Confirm your address, then come back here.",
      tcWaitLink: "Confirm that you want to link {0}, then come back here.",
      tcDone: "Done",
      tcNotConfirmedYet: "Not confirmed yet. Open the link in the email first.",
      tcNothingYet: "Nothing yet? Check your spam folder.",
      tcSendAgain: "Send again",
      tcSentAgain: "A new email is on its way.",
      tcChangeAddress: "Change address",
      tcNewPasswordTitle: "Choose a password for TimeCalendar.",
      tcPasswordRule: "At least {0} characters.",
      tcSave: "Save",
      tcSignOutOthers:
        "Sign out my other devices. Tick this if a phone was lost or stolen.",
      tcResetBody:
        "Enter your email address. You will receive a link to choose a password.",
      tcBackToSignIn: "Back to sign-in",
      tcLinkBody:
        "You can add {0} to it, then sign in with either one. You will first show that this account is yours.",
      tcAddProvider: "Add {0} to this account",
      tcAddProviderTitle: "Add {0} to your account",
      tcAddProviderBody:
        "You will be able to sign in to TimeCalendar with {0}.",
      tcReplaceProviderTitle: "Replace the {0} account?",
      tcReplace: "Replace",
      tcCancel: "Cancel",
      tcContinue: "Continue",
      tcSelectTitle: "Show that this account is yours",
      tcSelectSignInTitle: "How do you want to continue?",
      tcTryAnotherWay: "Try another way",
      tcEmailTitle: "Your email address",
      tcEmailBody:
        "It is used to find your account. You will receive a link to confirm it.",
      tcPageExpiredTitle: "This page is out of date.",
      tcPageExpiredBody: "You can continue where you were, or start again.",
      tcStartAgain: "Start again",
      tcSignOutTitle: "Sign out of TimeCalendar?",
      tcSignOut: "Sign out",
      tcNothingChanged: "Nothing has changed in your calendars.",
      tcBackToApp: "Back to TimeCalendar",
      tcClosePage: "Close this page to go back to TimeCalendar.",
      // Everything below replaces a text of Keycloak. The first part: fields and buttons.
      email: "Email address",
      username: "Email address",
      usernameOrEmail: "Email address",
      password: "Password",
      passwordNew: "New password",
      passwordConfirm: "The same one again",
      passwordNewConfirm: "The same one again",
      showPassword: "Show the password",
      hidePassword: "Hide the password",
      doLogIn: "Sign in",
      loginAccountTitle: "Sign in",
      doRegister: "Create an account",
      registerTitle: "Create an account",
      doSubmit: "Continue",
      doContinue: "Continue",
      proceedWithAction: "Continue",
      doForgotPassword: "Forgot password?",
      emailForgotTitle: "Forgot password?",
      doTryAnotherWay: "Try another way",
      doLogout: "Sign out",
      backToLogin: "Back to sign-in",
      backToApplication: "Back to TimeCalendar",
      loginTitle: "TimeCalendar",
      loginTitleHtml: "TimeCalendar",
      restartLoginTooltip: "Use another account",
      signInWithProvider: "Continue with {0}",
      "identity-provider-login-label": "or",
      "identity-provider-login-label-divider": "or",
      orLabel: "or",
      // Sign-in and sign-up.
      invalidUserMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      invalidUsernameMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      invalidUsernameOrEmailMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      invalidPasswordMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      accountTemporarilyDisabledMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      accountPermanentlyDisabledMessage:
        "Wrong address or password. Used Google or Apple before? Use the same button.",
      accountDisabledMessage:
        "This account cannot sign in right now. This happens after several wrong passwords. Wait 15 minutes, then try again. If it continues, write to hello@timecalendar.app.",
      loginTimeout: "This page was open for too long. Sign in again.",
      expiredCodeMessage: "This page was open for too long. Try again.",
      reauthenticate: "To continue, show that it is you.",
      "access-denied-when-idp-auth":
        "You did not continue with {0}. Try again, or choose another way to sign in.",
      emailExistsMessage:
        "This address already has an account. Used Google or Apple before? Use the same button.",
      usernameExistsMessage:
        "This address already has an account. Used Google or Apple before? Use the same button.",
      missingEmailMessage: "Enter your email address.",
      missingUsernameMessage: "Enter your email address.",
      invalidEmailMessage: "This email address is not valid. Check it.",
      "error-invalid-email": "This email address is not valid. Check it.",
      "error-username-invalid-character":
        "This email address is not valid. Check it.",
      "error-non-ascii-email":
        "This email address is not accepted. Try one without accents.",
      "error-non-ascii-local-part-email":
        "This email address is not accepted. Try one without accents.",
      "error-user-attribute-required": "Fill in this field.",
      "error-invalid-blank": "Fill in this field.",
      "error-empty": "Fill in this field.",
      "error-invalid-value": "This answer is not valid. Check it.",
      "error-pattern-no-match": "This answer is not valid. Check it.",
      "error-person-name-invalid-character":
        "This answer is not valid. Check it.",
      "error-invalid-length": "Write between {1} and {2} characters.",
      "error-invalid-length-too-short": "Write at least {1} characters.",
      "error-invalid-length-too-long": "Write at most {2} characters.",
      // Email check, new password and change of address.
      emailSentMessage:
        "The email is on its way if this address has an account. Open it, choose your password, then enter it here. Nothing yet? Check your spam folder.",
      emailSendErrorMessage:
        "The email could not be sent. Try again in a few minutes.",
      emailVerifySendCooldown:
        "Wait {0} seconds before sending the email again.",
      emailVerifyTitle: "Confirm your address",
      verifyEmailMessage: "Confirm your address to continue.",
      confirmEmailAddressVerificationHeader: "Confirm your address:",
      confirmEmailAddressVerification: "{0}",
      emailVerifiedMessageHeader: "Your address is confirmed.",
      emailVerifiedAlreadyMessageHeader: "Your address is already confirmed.",
      emailVerifiedMessage: "Go back to TimeCalendar.",
      emailVerifiedAlreadyMessage: "Go back to TimeCalendar.",
      staleEmailVerificationLink:
        "This link has expired. Ask for a new one in TimeCalendar.",
      emailVerificationCancelled:
        "This link has expired. Ask for a new one in TimeCalendar.",
      expiredActionMessage:
        "This link has expired. Ask for a new one in TimeCalendar.",
      expiredActionTokenNoSessionMessage:
        "This link has expired. Ask for a new one in TimeCalendar.",
      expiredActionTokenSessionExistsMessage:
        "This link has expired. Ask for a new one in TimeCalendar.",
      invalidTokenRequiredActions:
        "This link has expired. Ask for a new one in TimeCalendar.",
      staleInviteOrgLink:
        "This link has expired. Ask for a new one in TimeCalendar.",
      updatePasswordTitle: "Choose a password for TimeCalendar.",
      updatePasswordMessage: "Choose a password to continue.",
      resetPasswordMessage: "Choose a password to continue.",
      logoutOtherSessions:
        "Sign out my other devices. Tick this if a phone was lost or stolen.",
      missingPasswordMessage: "Enter a password.",
      notMatchPasswordMessage: "The two passwords are different.",
      invalidPasswordConfirmMessage: "The two passwords are different.",
      invalidPasswordExistingMessage: "This password is wrong.",
      invalidPasswordMinLengthMessage: "Choose at least {0} characters.",
      invalidPasswordMaxLengthMessage: "Choose at most {0} characters.",
      invalidPasswordMinDigitsMessage:
        "Choose a password with at least {0} number(s).",
      invalidPasswordMinLowerCaseCharsMessage:
        "Choose a password with at least {0} small letter(s).",
      invalidPasswordMinUpperCaseCharsMessage:
        "Choose a password with at least {0} capital letter(s).",
      invalidPasswordMinSpecialCharsMessage:
        "Choose a password with at least {0} sign(s) such as ! or ?.",
      invalidPasswordNotUsernameMessage:
        "Choose a password that is not your email address.",
      invalidPasswordNotContainsUsernameMessage:
        "Choose a password that is not your email address.",
      invalidPasswordNotEmailMessage:
        "Choose a password that is not your email address.",
      invalidPasswordHistoryMessage:
        "Choose a password that you have not used before.",
      invalidPasswordBlacklistedMessage:
        "This password is too common. Choose another one.",
      invalidPasswordRegexPatternMessage:
        "This password is not accepted. Choose another one.",
      invalidPasswordGenericMessage:
        "This password is not accepted. Choose another one.",
      accountUpdatedTitle: "All set.",
      accountUpdatedMessage: "Go back to TimeCalendar and enter this password.",
      accountPasswordUpdatedMessage:
        "All set. Go back to TimeCalendar and enter this password.",
      updateEmailTitle: "Change your email address",
      updateEmailMessage: "Add your email address to continue.",
      updateProfileMessage: "Add your email address to continue.",
      loginProfileTitle: "Your email address",
      loginIdpReviewProfileTitle: "Your email address",
      emailUpdateConfirmationSentTitle:
        "Open the email sent to your new address.",
      emailUpdateConfirmationSent:
        "A link was sent to {0}. Your address changes when you open it.",
      emailUpdatedTitle: "Your address has changed.",
      emailUpdated: "Your TimeCalendar account now uses {0}.",
      emailVerificationPending:
        "A link was already sent to {0}. You can send it again, or write another address.",
      confirmExecutionOfActions: "Update your TimeCalendar account.",
      "requiredAction.UPDATE_PASSWORD": "Choose a password",
      "requiredAction.VERIFY_EMAIL": "Confirm your email address",
      "requiredAction.UPDATE_PROFILE": "Complete your account",
      "requiredAction.VERIFY_PROFILE": "Complete your account",
      "requiredAction.UPDATE_EMAIL": "Change your email address",
      "requiredAction.idp_link": "Add a way to sign in",
      // Google and Apple on an account that exists.
      confirmLinkIdpTitle: "This address already has an account",
      federatedIdentityConfirmLinkMessage:
        "{1} already has a TimeCalendar account.",
      confirmLinkIdpContinue: "Add to this account",
      confirmLinkIdpReviewProfile: "Change the email address",
      federatedIdentityConfirmReauthenticateMessage:
        "Sign in to your TimeCalendar account to add {0} to it.",
      federatedIdentityConfirmOverrideMessage:
        "Your TimeCalendar account {0} is already linked to {4}. Do you want to link it to {2} instead?",
      confirmOverrideIdpTitle: "Replace the account already linked?",
      confirmOverrideIdpContinue: "Replace",
      linkIdpMessage: "Confirm your address to add {0} to your account.",
      confirmAccountLinking: "Add {1} to your TimeCalendar account?",
      confirmAccountLinkingBody:
        "The {1} account of {0} will be able to open your TimeCalendar account. Do not continue if you did not ask for this.",
      identityProviderLinkSuccessHeader: "Confirmed.",
      identityProviderLinkSuccess:
        "Go back to TimeCalendar to finish signing in with {0}.",
      identityProviderLinkConfirmedAlreadyMessageHeader: "Already confirmed.",
      identityProviderLinkConfirmedAlreadyMessage: "Go back to TimeCalendar.",
      identityProviderAlreadyLinkedMessage:
        "This {0} account already opens another TimeCalendar account. Neither account has changed.",
      identityProviderAlreadyLinkedToCurrentUserMessage:
        "{0} is already added to your account.",
      nestedFirstBrokerFlowMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      federatedIdentityUnavailableMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      federatedIdentityExistsMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      "idp-email-verification-display-name": "Get an email",
      "idp-email-verification-help-text":
        "Open the link sent to the address of the account.",
      "idp-username-password-form-display-name": "Enter my password",
      "password-display-name": "Enter my password",
      "auth-username-password-form-display-name": "Enter my password",
      "idp-username-password-form-help-text":
        "The one of your TimeCalendar account.",
      "password-help-text": "The one of your TimeCalendar account.",
      "auth-username-password-form-help-text":
        "The one of your TimeCalendar account.",
      // Sessions and sign-out.
      successLogout: "You are signed out.",
      failedLogout: "Sign-out did not finish. Try again.",
      logoutConfirmTitle: "Sign out of TimeCalendar?",
      logoutConfirmHeader: "Sign out of TimeCalendar?",
      alreadyLoggedIn: "You are already signed in. Go back to TimeCalendar.",
      differentUserAuthenticated:
        "Another TimeCalendar account is open in this browser: {0}. Sign it out, then open the link again.",
      userDeletedSuccessfully: "Your account is deleted.",
      // Pages that are out of date, and failures. The technical reason stays in the logs of the server.
      pageExpiredTitle: "This page is out of date.",
      staleCodeMessage:
        "This page is no longer valid. Go back to TimeCalendar and try again.",
      invalidCodeMessage:
        "This page is no longer valid. Go back to TimeCalendar and try again.",
      sessionNotActiveMessage:
        "This page is no longer valid. Go back to TimeCalendar and try again.",
      brokerLinkingSessionExpired:
        "This page is no longer valid. Go back to TimeCalendar and try again.",
      codeErrorTitle:
        "This page is no longer valid. Go back to TimeCalendar and try again.",
      cookieNotFoundMessage:
        "This page is no longer valid. Go back to TimeCalendar and try again. If it happens again, check that your browser accepts cookies.",
      pageNotFound: "This page does not exist.",
      errorTitle: "Sign-in did not finish.",
      errorTitleHtml: "Sign-in did not finish.",
      internalServerError:
        "Sign-in is unavailable right now. The app works as usual.",
      traceIdSupportMessage: "If you write to us, give this number: {0}",
      "access-denied":
        "Sign-in did not finish. Try again, or continue without an account.",
      consentDenied:
        "Sign-in did not finish. Try again, or continue without an account.",
      noAccessMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      acrNotFulfilled:
        "Sign-in did not finish. Try again, or continue without an account.",
      insufficientLevelOfAuthentication:
        "Sign-in did not finish. Try again, or continue without an account.",
      sessionLimitExceeded:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderUnexpectedErrorMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderMissingStateMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderMissingCodeOrErrorMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderInvalidResponseMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderInvalidSignatureMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderNotFoundMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderNotUniqueMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderAuthenticationFailedMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      identityProviderLogoutFailure:
        "Sign-in did not finish. Try again, or continue without an account.",
      federatedIdentityUnmatchedEssentialClaimMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      couldNotProceedWithAuthenticationRequestMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      couldNotObtainTokenMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      couldNotSendAuthenticationRequestMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      unexpectedErrorRetrievingTokenMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      unexpectedErrorHandlingResponseMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      unexpectedErrorHandlingRequestMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      noRelayStateInResponseMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      insufficientPermissionMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      permissionNotApprovedMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      failedToProcessResponseMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      httpsRequiredMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      realmNotEnabledMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      invalidRequestMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      unknownLoginRequesterMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      loginRequesterNotEnabledMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      bearerOnlyMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      standardFlowDisabledMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      implicitFlowDisabledMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      invalidRedirectUriMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      unsupportedNameIdFormatMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      invalidRequesterMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      registrationNotAllowedMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      resetCredentialNotAllowedMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      invalidAccessCodeMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      realmSupportsNoCredentialsMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      credentialSetupRequired:
        "Sign-in did not finish. Try again, or continue without an account.",
      missingParameterMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      invalidParameterMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      clientNotFoundMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      clientDisabledMessage:
        "Sign-in did not finish. Try again, or continue without an account.",
      kerberosNotConfigured:
        "Sign-in did not finish. Try again, or continue without an account.",
      kerberosNotSetUp:
        "Sign-in did not finish. Try again, or continue without an account.",
      notMemberOfOrganization:
        "Sign-in did not finish. Try again, or continue without an account.",
      notMemberOfAnyOrganization:
        "Sign-in did not finish. Try again, or continue without an account.",
    },
    fr: {
      // Words of our own pages.
      tcLanguage: "Langue",
      tcOr: "ou",
      tcSignIn: "Se connecter",
      tcCreateAccount: "Première fois ? Créer un compte",
      tcForgotPassword: "Mot de passe oublié ?",
      tcContinueWith: "Continuer avec {0}",
      tcUseAnotherAccount: "Utiliser un autre compte",
      tcSignInAgain: "Connectez-vous à nouveau",
      tcJustChosenTitle: "Entrez le mot de passe que vous venez de choisir.",
      tcNotChosenYet: "Pas encore choisi ?",
      tcChoosePassword: "Choisir un mot de passe",
      tcRegisterTitle: "Créer un compte",
      tcRegisterEmail: "Votre adresse e-mail",
      tcRegisterHint:
        "Une adresse personnelle est préférable : celle d’une école peut être fermée.",
      tcRegisterAge: "Vous avez 15 ans ou plus, ou un parent est d’accord.",
      tcSendLink: "Recevoir le lien",
      tcPrivacyPolicy: "Politique de confidentialité",
      tcPrivacyPolicyUrl: "https://timecalendar.app/privacy-policy",
      tcHaveAccount: "Déjà un compte ? Se connecter",
      tcOtherwise: "Sinon :",
      tcSendNewLink: "Recevoir un nouveau lien",
      tcWaitTitle: "Ouvrez le mail envoyé à {0}.",
      tcWaitChoose: "Choisissez votre mot de passe, puis revenez ici.",
      tcWaitConfirm: "Confirmez votre adresse, puis revenez ici.",
      tcWaitLink: "Confirmez que vous voulez relier {0}, puis revenez ici.",
      tcDone: "C’est fait",
      tcNotConfirmedYet:
        "Pas encore confirmé. Ouvrez d’abord le lien qui est dans le mail.",
      tcNothingYet: "Rien reçu ? Regardez dans les indésirables.",
      tcSendAgain: "Renvoyer",
      tcSentAgain: "Un nouveau mail est parti.",
      tcChangeAddress: "Changer d’adresse",
      tcNewPasswordTitle: "Choisissez un mot de passe pour TimeCalendar.",
      tcPasswordRule: "Au moins {0} caractères.",
      tcSave: "Enregistrer",
      tcSignOutOthers:
        "Déconnecter mes autres appareils. À cocher si un téléphone a été perdu ou volé.",
      tcResetBody:
        "Entrez votre adresse e-mail. Vous recevrez un lien pour choisir un mot de passe.",
      tcBackToSignIn: "Revenir à la connexion",
      tcLinkBody:
        "Vous pouvez y ajouter {0}, puis vous connecter avec l’un ou l’autre. Vous allez d’abord montrer que ce compte est à vous.",
      tcAddProvider: "Ajouter {0} à ce compte",
      tcAddProviderTitle: "Ajouter {0} à votre compte",
      tcAddProviderBody: "Vous pourrez vous connecter à TimeCalendar avec {0}.",
      tcReplaceProviderTitle: "Remplacer le compte {0} ?",
      tcReplace: "Remplacer",
      tcCancel: "Annuler",
      tcContinue: "Continuer",
      tcSelectTitle: "Montrez que ce compte est à vous",
      tcSelectSignInTitle: "Comment voulez-vous continuer ?",
      tcTryAnotherWay: "Essayer une autre méthode",
      tcEmailTitle: "Votre adresse e-mail",
      tcEmailBody:
        "Elle sert à retrouver votre compte. Vous y recevrez un lien pour la confirmer.",
      tcPageExpiredTitle: "Cette page n’est plus à jour.",
      tcPageExpiredBody:
        "Vous pouvez continuer où vous en étiez, ou recommencer.",
      tcStartAgain: "Recommencer",
      tcSignOutTitle: "Se déconnecter de TimeCalendar ?",
      tcSignOut: "Se déconnecter",
      tcNothingChanged: "Rien n’a changé dans vos calendriers.",
      tcBackToApp: "Revenir dans TimeCalendar",
      tcClosePage: "Fermez cette page pour revenir dans TimeCalendar.",
      // Everything below replaces a text of Keycloak. The first part: fields and buttons.
      email: "Adresse e-mail",
      username: "Adresse e-mail",
      usernameOrEmail: "Adresse e-mail",
      password: "Mot de passe",
      passwordNew: "Nouveau mot de passe",
      passwordConfirm: "Le même, une deuxième fois",
      passwordNewConfirm: "Le même, une deuxième fois",
      showPassword: "Afficher le mot de passe",
      hidePassword: "Masquer le mot de passe",
      doLogIn: "Se connecter",
      loginAccountTitle: "Se connecter",
      doRegister: "Créer un compte",
      registerTitle: "Créer un compte",
      doSubmit: "Continuer",
      doContinue: "Continuer",
      proceedWithAction: "Continuer",
      doForgotPassword: "Mot de passe oublié ?",
      emailForgotTitle: "Mot de passe oublié ?",
      doTryAnotherWay: "Essayer une autre méthode",
      doLogout: "Se déconnecter",
      backToLogin: "Revenir à la connexion",
      backToApplication: "Revenir dans TimeCalendar",
      loginTitle: "TimeCalendar",
      loginTitleHtml: "TimeCalendar",
      restartLoginTooltip: "Utiliser un autre compte",
      signInWithProvider: "Continuer avec {0}",
      "identity-provider-login-label": "ou",
      "identity-provider-login-label-divider": "ou",
      orLabel: "ou",
      // Sign-in and sign-up.
      invalidUserMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      invalidUsernameMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      invalidUsernameOrEmailMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      invalidPasswordMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      accountTemporarilyDisabledMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      accountPermanentlyDisabledMessage:
        "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      accountDisabledMessage:
        "Ce compte ne peut pas se connecter pour le moment. C’est le cas après plusieurs mots de passe incorrects. Attendez 15 minutes, puis réessayez. Si cela continue, écrivez à hello@timecalendar.app.",
      loginTimeout:
        "Cette page est restée ouverte trop longtemps. Connectez-vous à nouveau.",
      expiredCodeMessage:
        "Cette page est restée ouverte trop longtemps. Réessayez.",
      reauthenticate: "Pour continuer, montrez que c’est bien vous.",
      "access-denied-when-idp-auth":
        "Vous n’avez pas continué avec {0}. Réessayez, ou choisissez une autre façon de vous connecter.",
      emailExistsMessage:
        "Cette adresse a déjà un compte. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      usernameExistsMessage:
        "Cette adresse a déjà un compte. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
      missingEmailMessage: "Entrez votre adresse e-mail.",
      missingUsernameMessage: "Entrez votre adresse e-mail.",
      invalidEmailMessage:
        "Cette adresse e-mail n’est pas valable. Vérifiez-la.",
      "error-invalid-email":
        "Cette adresse e-mail n’est pas valable. Vérifiez-la.",
      "error-username-invalid-character":
        "Cette adresse e-mail n’est pas valable. Vérifiez-la.",
      "error-non-ascii-email":
        "Cette adresse e-mail n’est pas acceptée. Essayez une adresse sans accent.",
      "error-non-ascii-local-part-email":
        "Cette adresse e-mail n’est pas acceptée. Essayez une adresse sans accent.",
      "error-user-attribute-required": "Remplissez ce champ.",
      "error-invalid-blank": "Remplissez ce champ.",
      "error-empty": "Remplissez ce champ.",
      "error-invalid-value": "Cette réponse n’est pas valable. Vérifiez-la.",
      "error-pattern-no-match": "Cette réponse n’est pas valable. Vérifiez-la.",
      "error-person-name-invalid-character":
        "Cette réponse n’est pas valable. Vérifiez-la.",
      "error-invalid-length": "Écrivez entre {1} et {2} caractères.",
      "error-invalid-length-too-short": "Écrivez au moins {1} caractères.",
      "error-invalid-length-too-long": "Écrivez {2} caractères au plus.",
      // Email check, new password and change of address.
      emailSentMessage:
        "Le mail est parti si cette adresse a un compte. Ouvrez-le, choisissez votre mot de passe, puis entrez-le ici. Rien reçu ? Regardez dans les indésirables.",
      emailSendErrorMessage:
        "Le mail n’a pas pu partir. Réessayez dans quelques minutes.",
      emailVerifySendCooldown:
        "Attendez {0} secondes avant de renvoyer le mail.",
      emailVerifyTitle: "Confirmez votre adresse",
      verifyEmailMessage: "Confirmez votre adresse pour continuer.",
      confirmEmailAddressVerificationHeader: "Confirmez votre adresse :",
      confirmEmailAddressVerification: "{0}",
      emailVerifiedMessageHeader: "Votre adresse est confirmée.",
      emailVerifiedAlreadyMessageHeader: "Votre adresse est déjà confirmée.",
      emailVerifiedMessage: "Retournez dans TimeCalendar.",
      emailVerifiedAlreadyMessage: "Retournez dans TimeCalendar.",
      staleEmailVerificationLink:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      emailVerificationCancelled:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      expiredActionMessage:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      expiredActionTokenNoSessionMessage:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      expiredActionTokenSessionExistsMessage:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      invalidTokenRequiredActions:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      staleInviteOrgLink:
        "Ce lien n’est plus valable. Demandez-en un autre dans TimeCalendar.",
      updatePasswordTitle: "Choisissez un mot de passe pour TimeCalendar.",
      updatePasswordMessage: "Choisissez un mot de passe pour continuer.",
      resetPasswordMessage: "Choisissez un mot de passe pour continuer.",
      logoutOtherSessions:
        "Déconnecter mes autres appareils. À cocher si un téléphone a été perdu ou volé.",
      missingPasswordMessage: "Entrez un mot de passe.",
      notMatchPasswordMessage: "Les deux mots de passe sont différents.",
      invalidPasswordConfirmMessage: "Les deux mots de passe sont différents.",
      invalidPasswordExistingMessage: "Ce mot de passe est incorrect.",
      invalidPasswordMinLengthMessage: "Choisissez au moins {0} caractères.",
      invalidPasswordMaxLengthMessage: "Choisissez {0} caractères au plus.",
      invalidPasswordMinDigitsMessage:
        "Choisissez un mot de passe avec au moins {0} chiffre(s).",
      invalidPasswordMinLowerCaseCharsMessage:
        "Choisissez un mot de passe avec au moins {0} minuscule(s).",
      invalidPasswordMinUpperCaseCharsMessage:
        "Choisissez un mot de passe avec au moins {0} majuscule(s).",
      invalidPasswordMinSpecialCharsMessage:
        "Choisissez un mot de passe avec au moins {0} signe(s) comme ! ou ?.",
      invalidPasswordNotUsernameMessage:
        "Choisissez un mot de passe différent de votre adresse e-mail.",
      invalidPasswordNotContainsUsernameMessage:
        "Choisissez un mot de passe différent de votre adresse e-mail.",
      invalidPasswordNotEmailMessage:
        "Choisissez un mot de passe différent de votre adresse e-mail.",
      invalidPasswordHistoryMessage:
        "Choisissez un mot de passe que vous n’avez pas encore utilisé.",
      invalidPasswordBlacklistedMessage:
        "Ce mot de passe est trop connu. Choisissez-en un autre.",
      invalidPasswordRegexPatternMessage:
        "Ce mot de passe n’est pas accepté. Choisissez-en un autre.",
      invalidPasswordGenericMessage:
        "Ce mot de passe n’est pas accepté. Choisissez-en un autre.",
      accountUpdatedTitle: "C’est prêt.",
      accountUpdatedMessage:
        "Retournez dans TimeCalendar et entrez ce mot de passe.",
      accountPasswordUpdatedMessage:
        "C’est prêt. Retournez dans TimeCalendar et entrez ce mot de passe.",
      updateEmailTitle: "Changer d’adresse e-mail",
      updateEmailMessage: "Ajoutez votre adresse e-mail pour continuer.",
      updateProfileMessage: "Ajoutez votre adresse e-mail pour continuer.",
      loginProfileTitle: "Votre adresse e-mail",
      loginIdpReviewProfileTitle: "Votre adresse e-mail",
      emailUpdateConfirmationSentTitle:
        "Ouvrez le mail envoyé à votre nouvelle adresse.",
      emailUpdateConfirmationSent:
        "Un lien est parti à {0}. Votre adresse change quand vous l’ouvrez.",
      emailUpdatedTitle: "Votre adresse a changé.",
      emailUpdated: "Votre compte TimeCalendar utilise maintenant {0}.",
      emailVerificationPending:
        "Un lien est déjà parti à {0}. Vous pouvez le renvoyer, ou écrire une autre adresse.",
      confirmExecutionOfActions: "Mettez à jour votre compte TimeCalendar.",
      "requiredAction.UPDATE_PASSWORD": "Choisir un mot de passe",
      "requiredAction.VERIFY_EMAIL": "Confirmer votre adresse e-mail",
      "requiredAction.UPDATE_PROFILE": "Compléter votre compte",
      "requiredAction.VERIFY_PROFILE": "Compléter votre compte",
      "requiredAction.UPDATE_EMAIL": "Changer d’adresse e-mail",
      "requiredAction.idp_link": "Ajouter une façon de vous connecter",
      // Google and Apple on an account that exists.
      confirmLinkIdpTitle: "Cette adresse a déjà un compte",
      federatedIdentityConfirmLinkMessage: "{1} a déjà un compte TimeCalendar.",
      confirmLinkIdpContinue: "Ajouter à ce compte",
      confirmLinkIdpReviewProfile: "Changer d’adresse e-mail",
      federatedIdentityConfirmReauthenticateMessage:
        "Connectez-vous à votre compte TimeCalendar pour y ajouter {0}.",
      federatedIdentityConfirmOverrideMessage:
        "Votre compte TimeCalendar {0} est déjà relié à {4}. Voulez-vous le relier à {2} à la place ?",
      confirmOverrideIdpTitle: "Remplacer le compte déjà relié ?",
      confirmOverrideIdpContinue: "Remplacer",
      linkIdpMessage:
        "Confirmez votre adresse pour ajouter {0} à votre compte.",
      confirmAccountLinking: "Ajouter {1} à votre compte TimeCalendar ?",
      confirmAccountLinkingBody:
        "Le compte {1} de {0} pourra ouvrir votre compte TimeCalendar. Ne continuez pas si vous n’avez rien demandé.",
      identityProviderLinkSuccessHeader: "C’est confirmé.",
      identityProviderLinkSuccess:
        "Retournez dans TimeCalendar pour finir la connexion avec {0}.",
      identityProviderLinkConfirmedAlreadyMessageHeader: "C’est déjà confirmé.",
      identityProviderLinkConfirmedAlreadyMessage:
        "Retournez dans TimeCalendar.",
      identityProviderAlreadyLinkedMessage:
        "Ce compte {0} ouvre déjà un autre compte TimeCalendar. Aucun des deux comptes n’a changé.",
      identityProviderAlreadyLinkedToCurrentUserMessage:
        "{0} est déjà ajouté à votre compte.",
      nestedFirstBrokerFlowMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      federatedIdentityUnavailableMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      federatedIdentityExistsMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      "idp-email-verification-display-name": "Recevoir un mail",
      "idp-email-verification-help-text":
        "Ouvrez le lien envoyé à l’adresse du compte.",
      "idp-username-password-form-display-name": "Entrer mon mot de passe",
      "password-display-name": "Entrer mon mot de passe",
      "auth-username-password-form-display-name": "Entrer mon mot de passe",
      "idp-username-password-form-help-text":
        "Celui de votre compte TimeCalendar.",
      "password-help-text": "Celui de votre compte TimeCalendar.",
      "auth-username-password-form-help-text":
        "Celui de votre compte TimeCalendar.",
      // Sessions and sign-out.
      successLogout: "Déconnexion terminée.",
      failedLogout: "La déconnexion n’a pas abouti. Réessayez.",
      logoutConfirmTitle: "Se déconnecter de TimeCalendar ?",
      logoutConfirmHeader: "Se déconnecter de TimeCalendar ?",
      alreadyLoggedIn: "Vous êtes déjà connecté. Retournez dans TimeCalendar.",
      differentUserAuthenticated:
        "Un autre compte TimeCalendar est ouvert dans ce navigateur : {0}. Déconnectez-le, puis ouvrez le lien à nouveau.",
      userDeletedSuccessfully: "Votre compte est supprimé.",
      // Pages that are out of date, and failures. The technical reason stays in the logs of the server.
      pageExpiredTitle: "Cette page n’est plus à jour.",
      staleCodeMessage:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez.",
      invalidCodeMessage:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez.",
      sessionNotActiveMessage:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez.",
      brokerLinkingSessionExpired:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez.",
      codeErrorTitle:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez.",
      cookieNotFoundMessage:
        "Cette page n’est plus valable. Retournez dans TimeCalendar et réessayez. Si cela recommence, vérifiez que votre navigateur accepte les cookies.",
      pageNotFound: "Cette page n’existe pas.",
      errorTitle: "La connexion n’a pas abouti.",
      errorTitleHtml: "La connexion n’a pas abouti.",
      internalServerError:
        "La connexion est indisponible pour le moment. L’application fonctionne normalement.",
      traceIdSupportMessage: "Pour nous écrire, donnez ce numéro : {0}",
      "access-denied":
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      consentDenied:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      noAccessMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      acrNotFulfilled:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      insufficientLevelOfAuthentication:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      sessionLimitExceeded:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderUnexpectedErrorMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderMissingStateMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderMissingCodeOrErrorMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderInvalidResponseMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderInvalidSignatureMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderNotFoundMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderNotUniqueMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderAuthenticationFailedMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      identityProviderLogoutFailure:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      federatedIdentityUnmatchedEssentialClaimMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      couldNotProceedWithAuthenticationRequestMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      couldNotObtainTokenMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      couldNotSendAuthenticationRequestMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      unexpectedErrorRetrievingTokenMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      unexpectedErrorHandlingResponseMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      unexpectedErrorHandlingRequestMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      noRelayStateInResponseMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      insufficientPermissionMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      permissionNotApprovedMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      failedToProcessResponseMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      httpsRequiredMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      realmNotEnabledMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      invalidRequestMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      unknownLoginRequesterMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      loginRequesterNotEnabledMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      bearerOnlyMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      standardFlowDisabledMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      implicitFlowDisabledMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      invalidRedirectUriMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      unsupportedNameIdFormatMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      invalidRequesterMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      registrationNotAllowedMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      resetCredentialNotAllowedMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      invalidAccessCodeMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      realmSupportsNoCredentialsMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      credentialSetupRequired:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      missingParameterMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      invalidParameterMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      clientNotFoundMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      clientDisabledMessage:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      kerberosNotConfigured:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      kerberosNotSetUp:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      notMemberOfOrganization:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
      notMemberOfAnyOrganization:
        "La connexion n’a pas abouti. Réessayez, ou continuez sans compte.",
    },
  })
  .build()

type I18n = typeof ofTypeI18n

export { useI18n, type I18n }
