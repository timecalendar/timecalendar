<#ftl output_format="plainText">
${msg("tcPasswordTitle")}

${msg("tcPasswordBody", user.email)}

${msg("tcPasswordAction")}${msg("tcColon")}
${link}

${msg("tcLinkValidity", linkExpirationFormatter(linkExpiration))}

${msg("tcIgnore")}

TimeCalendar
