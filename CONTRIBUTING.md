# Contributing

Scribomate is discontinued; this repository is a reference and portfolio project, looked after on a
best-effort basis. You are welcome to fork it and build on it under the [MIT licence](LICENSE); please
keep the licence notice, and see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for dependencies with
their own terms. Security reports: [SECURITY.md](SECURITY.md).

## How this repository works

This repository is a **published snapshot**, not the place where development happens. The code is
maintained in a private repository and exported here: internal notes, credentials and other private
material are filtered out, and a few files (this one, the README, the docs, CI) exist only here. Every
new snapshot replaces the previous one.

- **Issues are welcome.** Bug reports and questions are read; a fix, if there is one, is made in the
  private repository and arrives here with the next snapshot. There is no response-time commitment.
- **Pull requests are not merged directly**, because the next snapshot would overwrite them. You can
  still open one as a concrete proposal: if a change is taken over, it is re-applied in the private
  repository, credited to you with a `Co-authored-by` trailer in the next snapshot, and the pull request
  is then closed with a link to that commit.
- **Forks are the way to build on it.** Nothing here depends on the private repository.
- **What changed** since the public release is listed in [CHANGELOG.md](CHANGELOG.md); entries are
  written when a change is taken over, so contributors don't need to edit it.

## Running the checks

The checks that CI runs ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) need no services
and no secrets. In `scribomate-nextjs/`, with the Node version from `.node-version`:

```bash
npm ci
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit   # needs about 4 GB of heap
npm run test:unit
npm run test:api
npx eslint --config eslint.ci.config.mjs
```

`npm run lint` uses the full rule set and reports existing debt (mostly `no-explicit-any`) as errors;
`eslint.ci.config.mjs` reports those rules as warnings and fails on everything else.

Database, security, end-to-end and live-model suites need a local Supabase, a dev server or a billed
Google Cloud project; see [`scribomate-nextjs/README.md`](scribomate-nextjs/README.md) and the
[root README](README.md#running-it-locally).
