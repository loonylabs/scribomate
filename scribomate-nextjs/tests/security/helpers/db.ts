// tests/security/helpers/db.ts
// Re-export DB helpers from E2E test infrastructure.
// These bypass RLS by connecting directly to PostgreSQL via Docker.

export {
  execLocalSQL,
  queryLocalDB,
  countLocalDB,
  execLocalSQLPiped,
} from '../../e2e/helpers/db-helper';
