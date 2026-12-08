# Changelog

All notable changes to this repository are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Changes are applied in the private source repository and
arrive here with the next snapshot (see [CONTRIBUTING.md](CONTRIBUTING.md)); each entry names the
contributor where a change came from outside.

## [Unreleased]

## [1.6.2] - 2026-12-08

First public release: a snapshot of the codebase after the hosted service was discontinued.
How the product grew before this point is told in [docs/HISTORY.md](docs/HISTORY.md).

### Added
- One-command local setup: `npm run setup` (Node and Docker check, local Supabase, `.env.local`,
  demo content, voice previews).
- Voice previews for the offered voices ship with the repository and are loaded by the setup.
- `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN` to hide Google sign-in where no OAuth client is configured;
  password sign-in for local setups.

### Changed
- The Content-Security-Policy follows the configured `NEXT_PUBLIC_SUPABASE_URL`, so self-hosted and
  local Supabase instances work.
- Legal pages, FAQ answers and other statements about the original service are placeholders.

### Fixed
- The installed app starts offline and plays downloaded audiobooks.
- The help assistant's cache counter failed after the database privilege lockdown.

[Unreleased]: https://github.com/loonylabs/scribomate/compare/v1.6.2...HEAD
[1.6.2]: https://github.com/loonylabs/scribomate/releases/tag/v1.6.2
