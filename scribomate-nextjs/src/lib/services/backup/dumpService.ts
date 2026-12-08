import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import os from 'os';

const execFileAsync = promisify(execFile);

// Common install paths for pg_dump (PATH may not include them)
const PG_DUMP_PATHS = [
  'pg_dump', // In PATH (Railway, Linux)
  'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe', // Windows winget install
  'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
];

async function findPgDump(): Promise<string> {
  for (const candidate of PG_DUMP_PATHS) {
    try {
      await execFileAsync(candidate, ['--version']);
      return candidate;
    } catch {
      // Try next
    }
  }
  throw new Error(
    'pg_dump not found. Install PostgreSQL client tools or add pg_dump to PATH.',
  );
}

export async function createDump(): Promise<string> {
  const connectionString = process.env.SUPABASE_DB_URL;
  if (!connectionString) throw new Error('SUPABASE_DB_URL not set');

  const pgDump = await findPgDump();
  const dumpPath = path.join(os.tmpdir(), `scribomate_dump_${Date.now()}.dump`);

  await execFileAsync(pgDump, [
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--file',
    dumpPath,
    connectionString,
  ]);

  return dumpPath;
}
