<#import "template.ftl" as layout>
<@layout.emailLayout title=msg("tcPasswordTitle") preview=msg("tcPasswordBody", user.email)>
<@layout.paragraph>${msg("tcPasswordBody", user.email)}</@layout.paragraph>
<@layout.button href=link>${msg("tcPasswordAction")}</@layout.button>
<@layout.validity expiration=linkExpiration />
</@layout.emailLayout>
