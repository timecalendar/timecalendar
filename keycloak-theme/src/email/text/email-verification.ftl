<#ftl output_format="plainText">
${msg("tcVerifyTitle")}

${msg("tcVerifyBody", user.email)}

${msg("tcVerifyAction")}${msg("tcColon")}
${link}

${msg("tcLinkValidity", linkExpirationFormatter(linkExpiration))}

${msg("tcIgnore")}

TimeCalendar
