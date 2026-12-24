<#import "template.ftl" as layout>
<@layout.emailLayout title=msg("tcActionsTitle") preview=msg("tcActionsBody", user.email)>
<@layout.paragraph>${msg("tcActionsBody", user.email)}</@layout.paragraph>
<@layout.button href=link>${msg("tcActionsAction")}</@layout.button>
<@layout.validity expiration=linkExpiration />
</@layout.emailLayout>
