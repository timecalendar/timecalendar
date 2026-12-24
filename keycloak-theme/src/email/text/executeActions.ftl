<#ftl output_format="plainText">
${msg("tcActionsTitle")}

${msg("tcActionsBody", user.email)}

${msg("tcActionsAction")}${msg("tcColon")}
${link}

${msg("tcLinkValidity", linkExpirationFormatter(linkExpiration))}

${msg("tcIgnore")}

TimeCalendar
