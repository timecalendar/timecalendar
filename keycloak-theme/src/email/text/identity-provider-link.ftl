<#ftl output_format="plainText">
${msg("tcLinkTitle", identityProviderDisplayName)}

${msg("tcLinkBody", identityProviderDisplayName, user.email)}

${msg("tcLinkAction", identityProviderDisplayName)}${msg("tcColon")}
${link}

${msg("tcLinkValidity", linkExpirationFormatter(linkExpiration))}

${msg("tcIgnore")}

TimeCalendar
