import { execFile, spawn } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

// Common install paths for gpg
const GPG_PATHS = [
  'gpg', // In PATH (Railway, Linux)
  'C:\\Program Files\\Git\\usr\\bin\\gpg.exe', // Git for Windows
  'C:\\Program Files\\GnuPG\\bin\\gpg.exe', // Standalone GnuPG
  'C:\\Program Files (x86)\\GnuPG\\bin\\gpg.exe',
];

async function findGpg(): Promise<string> {
  for (const candidate of GPG_PATHS) {
    try {
      await execFileAsync(candidate, ['--version']);
      return candidate;
    } catch {
      // Try next
    }
  }
  throw new Error('gpg not found. Install GnuPG or Git for Windows.');
}

export async function encrypt(inputPath: string): Promise<string> {
  const passphrase = process.env.BACKUP_ENCRYPTION_KEY;
  if (!passphrase) throw new Error('BACKUP_ENCRYPTION_KEY not set');

  const gpg = await findGpg();
  const outputPath = `${inputPath}.gpg`;

  return new Promise((resolve, reject) => {
    const child = spawn(gpg, [
      '--batch',
      '--yes',
      '--symmetric',
      '--cipher-algo',
      'AES256',
      '--passphrase-fd',
      '0',
      '--output',
      outputPath,
      inputPath,
    ]);

    let errorOutput = '';
    child.stderr.on('data', (data) => {
      errorOutput += data.toString();
    });

    child.on('close', (code) => {
      if (code === 0) resolve(outputPath);
      else reject(new Error(`gpg exited with code ${code}: ${errorOutput}`));
    });
    
    child.on('error', reject);

    child.stdin.write(passphrase);
    child.stdin.end();
  });
}
