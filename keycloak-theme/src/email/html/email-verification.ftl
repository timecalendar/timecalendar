<#import "template.ftl" as layout>
<@layout.emailLayout title=msg("tcVerifyTitle") preview=msg("tcVerifyBody", user.email)>
<@layout.paragraph>${msg("tcVerifyBody", user.email)}</@layout.paragraph>
<@layout.button href=link>${msg("tcVerifyAction")}</@layout.button>
<@layout.validity expiration=linkExpiration />
</@layout.emailLayout>
