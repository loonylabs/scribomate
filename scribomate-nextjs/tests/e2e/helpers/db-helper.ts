// tests/e2e/helpers/db-helper.ts
// Direct SQL access to local Supabase PostgreSQL via Docker.
// Used for verifying DB state in E2E tests (bypasses RLS).

import { execSync } from 'child_process';

const DOCKER_CONTAINER = 'supabase_db_scribomate-backend';

/**
 * Execute SQL against local Supabase PostgreSQL via Docker.
 * Returns raw trimmed output (single value or pipe-separated rows).
 */
export function execLocalSQL(query: string): string {
  const escaped = query.replace(/"/g, '\\"');
  const result = execSync(
    `docker exec -i ${DOCKER_CONTAINER} psql -U postgres -d postgres -t -A -c "${escaped}"`,
    { encoding: 'utf-8', timeout: 10_000 },
  ).trim();
  return result;
}

/**
 * Execute SQL and return parsed JSON rows.
 */
export function queryLocalDB<T = Record<string, string>>(
  query: string,
): T[] {
  const jsonQuery = `SELECT json_agg(t) FROM (${query}) t`;
  const result = execLocalSQL(jsonQuery);
  if (!result || result === '' || result === 'null') return [];
  return JSON.parse(result) as T[];
}

/**
 * Count rows matching a condition.
 */
export function countLocalDB(table: string, where: string): number {
  const result = execLocalSQL(
    `SELECT COUNT(*) FROM ${table} WHERE ${where}`,
  );
  return parseInt(result, 10);
}

/**
 * Execute SQL via stdin pipe (avoids shell escaping issues with JSON, quotes, etc.).
 * Use this for INSERT/UPDATE with complex values (JSONB, passwords with special chars).
 */
export function execLocalSQLPiped(query: string): string {
  const result = execSync(
    `docker exec -i ${DOCKER_CONTAINER} psql -U postgres -d postgres -t -A`,
    { encoding: 'utf-8', timeout: 10_000, input: query },
  ).trim();
  return result;
}
