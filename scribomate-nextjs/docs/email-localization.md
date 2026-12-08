# Auth Email Localization

Status: **Code path ready, Supabase templates to be maintained manually.**

## What is already implemented

- `user_profiles.preferred_locale` column (`'de' | 'en'`, default `'de'`).
- The `handle_new_user` trigger reads `auth.users.raw_user_meta_data.preferred_locale`
  on email sign-up and writes it into the `user_profiles` row.
- `AuthContext.signUp` sends the `i18nextLng` cookie along as `options.data.preferred_locale`,
  so that it ends up in `raw_user_meta_data`.
- `/auth/callback` syncs the cookie to `user_profiles.preferred_locale` for
  OAuth sign-ups (Google), where the trigger path does not apply.

## What you have to do manually now (once per environment)

### 1. Localize the Supabase email templates

Supabase Auth currently sends hard-coded EN templates for:

| Template | URL in the dashboard |
|---|---|
| Confirm signup | Authentication → Email Templates → "Confirm signup" |
| Magic Link | Authentication → Email Templates → "Magic Link" |
| Change Email Address | Authentication → Email Templates → "Change Email Address" |
| Reset Password | Authentication → Email Templates → "Reset Password" |
| Invite User | Authentication → Email Templates → "Invite User" |

Per template there is **only one subject + body** in Supabase — there is **no
native multi-locale support**. Three options:

**Option A — Bilingual (quick win, MVP):**  
DE+EN in the same template, separated by a horizontal line. User experience
suboptimal, but no code effort. Example:

```html
<h2>Bestätige deine E-Mail-Adresse</h2>
<p>Klicke auf den folgenden Link, um deine Anmeldung abzuschließen:</p>
<p><a href="{{ .ConfirmationURL }}">E-Mail bestätigen</a></p>

<hr>

<h2>Confirm your email address</h2>
<p>Click the link below to complete your registration:</p>
<p><a href="{{ .ConfirmationURL }}">Confirm email</a></p>
```

**Option B — Custom SMTP (recommended, long term):**  
Supabase Auth hooks → your own mailer (Resend, SendGrid, Postmark). In the hook handler
you read `user_profiles.preferred_locale` and pick the matching template. You
keep versioning in the repo, can A/B test and translate subject + body centrally
via i18next. Effort ~2-3 days.

**Option C — `before_send` hook for i18n only** (middle way):  
The Supabase Auth hook `before_send` intercepts the email and replaces the body with
our localized version. Keeps the mail sending at Supabase, but brings in
our templates.

### 2. Recommendation

Deploy **Option A** (bilingual) first — gives you an immediate solution
for EN users who register. Plan **Option B** as a follow-up story as soon as
the EN marketing really brings traffic.

## Future work

- `Settings → Preferences` UI: locale switcher that writes `user_profiles.preferred_locale`
  and the cookie at the same time (today the user can only switch via the URL switcher
  or the cookie).
- For option B: also share the i18next server resources for email templates.

## Migration: undo

```sql
ALTER TABLE public.user_profiles DROP COLUMN preferred_locale;
-- revert handle_new_user beforehand to:
--   INSERT INTO public.user_profiles (id, email, tier)
--   VALUES (NEW.id, NEW.email, 'registered');
```
