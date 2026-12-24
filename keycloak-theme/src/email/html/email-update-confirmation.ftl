<#import "template.ftl" as layout>
<@layout.emailLayout title=msg("tcUpdateTitle") preview=msg("tcUpdateBody", newEmail)>
<@layout.paragraph>${msg("tcUpdateBody", newEmail)}</@layout.paragraph>
<@layout.button href=link>${msg("tcUpdateAction")}</@layout.button>
<@layout.validity expiration=linkExpiration />
</@layout.emailLayout>
