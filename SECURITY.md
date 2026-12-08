# Security policy

Scribomate was discontinued in December 2026. The hosted service is shut down, and this repository
is published as a reference and is not maintained.

## Supported versions

None. No version receives security updates.

## Reporting a vulnerability

If you find a vulnerability that matters to people running or forking this code, report it
privately through GitHub's private vulnerability reporting: open the repository's **Security** tab
and choose **Report a vulnerability**. Please do not describe it in a public issue.

Reports are read, but there is no response-time commitment and a fix is unlikely. A confirmed issue
may be published as an advisory so that forks can act on it.

## Not a vulnerability

- The JWTs in tests and local configuration are the well-known demo keys of the local Supabase CLI
  (`"iss": "supabase-demo"`), not credentials of any deployment.
- Test users in `scribomate-nextjs/supabase/seed.sql` and their passwords exist only in a local
  database.
