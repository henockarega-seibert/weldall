---
"@weldall/weldall": patch
---

Release note for the one-time account cleanup that migration `0015_oidc_login_installation` performs: it deletes the `Account` rows that link a person to Google, that is every row with `providerId = 'google'` and `issuer = 'https://accounts.google.com'`. Nothing else is removed — users, sessions, grants and all other account links stay. The affected people keep their Weldall account, but the Google link no longer resolves: they sign in again through the login provider an administrator configured and reconnect Google wherever they need it. Dump the `Account` table before that deploy if you may want the links back.
