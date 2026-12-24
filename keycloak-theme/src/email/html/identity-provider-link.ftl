<#import "template.ftl" as layout>
<@layout.emailLayout title=msg("tcLinkTitle", identityProviderDisplayName) preview=msg("tcLinkBody", identityProviderDisplayName, user.email)>
<@layout.paragraph>${msg("tcLinkBody", identityProviderDisplayName, user.email)}</@layout.paragraph>
<@layout.button href=link>${msg("tcLinkAction", identityProviderDisplayName)}</@layout.button>
<@layout.validity expiration=linkExpiration />
</@layout.emailLayout>
