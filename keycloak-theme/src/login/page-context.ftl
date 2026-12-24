<#-- Runs for each key of the data that Keycloakify gives to a page. -->

<#-- Says whether an address has an account to anybody who types it. -->
<#if key == "registrationDisabled" && areSamePath(path, [])>
    <#continue>
</#if>

<#-- Does this student have a password? Keycloakify leaves methods out, and three pages need this
     one. Never on the ordinary sign-in page: a typed address would tell about its account. -->
<#if key == "authenticatorConfigured" && areSamePath(path, [])>
    <#if ["login-update-password.ftl", "login-verify-email.ftl"]?seq_contains(xKeycloakify.pageId) ||
        (xKeycloakify.pageId == "login.ftl" &&
        message?? && message.type == "info" && message.summary == msg("reauthenticate"))
    >
        <#attempt>
            <#local outSeq += ['"hasPassword": ' + authenticatorConfigured("auth-password-form")?c + ","]>
        <#recover>
        </#attempt>
    </#if>
    <#continue>
</#if>
