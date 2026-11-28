# BDS password management rollout

The recovery page exchanges a one-time recovery hash with Supabase after an explicit click. It holds the returned access token in memory, confirms the user with Supabase, then requests global sign-out after the update. Studio Admin retains its existing in-memory sign-in, and Academy retains its existing Supabase JS session. Password changes verify the current password against the account returned by the active session, then use the fresh authenticated token to update the password. Global sign-out revokes refresh sessions. Previously issued access JWTs can remain valid until their configured expiry.

## Hosted Supabase setup

After the Pages build publishes `reset-password.html`, open Authentication in project `iujzlhjauqeycaqnmzrc`.

1. Under URL Configuration, add the exact redirect URL `https://jofforka.github.io/BDS-CREATIVE-STUDIO/reset-password.html`. Preserve the current Site URL and existing Academy confirmation redirects.
2. Under Email Templates, edit **Reset password** only. Use the following recovery email body. Keep link tracking disabled so the provider preserves the URL fragment.

   ```html
   <p>We received a request to reset your BDS Creative Studios password.</p>
   <p><a href="https://jofforka.github.io/BDS-CREATIVE-STUDIO/reset-password.html#token_hash={{ .TokenHash }}">Reset your BDS password</a></p>
   <p>If you did not request this change, you can ignore this email.</p>
   ```

3. Check the project's SMTP provider and Auth rate limits. Supabase's default SMTP is restricted to project team addresses and is intended for testing. Its documented limit is two messages per project per hour. For public Academy accounts, use the project's configured custom SMTP and verify sender identity, delivery, and its current quota. The browser imposes a 60-second resend cooldown. Supabase independently enforces its server limits.
4. Use designated test accounts to verify delivery to the inbox, clean link handling on a second browser, replay/expiry rejection, current password rejection, a successful reset and change, and revocation of other sessions on their next refresh. Verify that Studio staff permissions and Academy enrollments are intact after signing in again.
