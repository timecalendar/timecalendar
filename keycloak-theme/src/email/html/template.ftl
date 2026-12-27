<#--
  The frame of every email. Mail programs ignore style sheets, so each style is on its element. The
  colours are the light ones of design/src/tokens (emails.test.ts compares them). No image: many
  mail programs block remote ones.
-->
<#macro emailLayout title preview>
<!doctype html>
<html lang="${locale.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0; padding:0; background-color:#FBFBFA;">
<div style="display:none; max-height:0; overflow:hidden;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FBFBFA;">
<tr>
<td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px; font-family:'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color:#1C1B19; text-align:center;">
<tr>
<td style="padding:0 0 16px; font-size:20px; line-height:28px; font-weight:800; letter-spacing:-0.03em;">TimeCalendar</td>
</tr>
<tr>
<td style="padding:36px 24px 32px; background-color:#FFFFFF; border:1px solid #E3E2DE; border-radius:14px;">
<h1 style="margin:0 0 8px; font-size:22px; line-height:28px; font-weight:700; letter-spacing:-0.02em;">${title}</h1>
<#nested>
</td>
</tr>
<tr>
<td style="padding:16px 0 0; font-size:13px; line-height:20px; color:#55534E;">${msg("tcIgnore")}</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>
</#macro>

<#macro paragraph>
<p style="margin:0 0 28px; font-size:16px; line-height:25px; color:#55534E; overflow-wrap:anywhere;"><#nested></p>
</#macro>

<#macro button href>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 16px;">
<tr>
<td style="background-color:#C81E42; border-radius:14px;">
<a href="${href}" style="display:inline-block; padding:13px 32px; font-size:16px; line-height:22px; font-weight:600; color:#FFFFFF; text-decoration:none;"><#nested></a>
</td>
</tr>
</table>
</#macro>

<#macro validity expiration>
<p style="margin:0; font-size:13px; line-height:20px; color:#55534E; clear:both;">${msg("tcLinkValidity", linkExpirationFormatter(expiration))}</p>
</#macro>
