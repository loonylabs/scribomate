# GDPR data export (Art. 15 access / Art. 20 portability) — tool

`gdpr-export-user-data.sql` creates the function `public.gdpr_export_user_data(uuid)`. It
collects all database data of a user in one JSON object (machine-readable). The
migrations carry the same function; the table list there is authoritative.

The additional information required under Art. 15(1) (purposes, recipients, retention period, rights)
is not supplied by the function — it belongs in the own privacy policy or the operator's
cover letter.

---

## Usage

### 1 — Resolve the user_id

```sql
SELECT id, email FROM public.user_profiles WHERE lower(email) = lower('anfrage@example.com');
```

### 2 — Generate the export

Run as `postgres` or the service role (Supabase SQL Editor or `psql`) — the function
reads past RLS and is not granted to `anon`/`authenticated`.

```sql
SELECT jsonb_pretty(public.gdpr_export_user_data('<UUID-FROM-STEP-1>'));
```

Save the result as `export_<uuid>_<date>.json`.

> **Important:** The JSON export covers the DB data. **Media files** (PDF/EPUB, audio, images,
> video) live in the **user's Google Drive** (bring-your-own storage) and not in the DB —
> the user already has access to them themselves.

---

## Maintenance & limits

- **Schema drift:** Every new table with a user reference must go into the function, otherwise the export is
  silently incomplete (drift check: see the SQL header).
- **oauth_tokens** are removed from the export (access credentials, not a subject of access requests).
