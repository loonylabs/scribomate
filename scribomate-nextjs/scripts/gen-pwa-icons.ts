/**
 * PWA-Icon-Generator
 *
 * Rasterizes the two SVG sources (`public/scribomate-mark-pwa.svg` for
 * `purpose: "maskable"`, `public/scribomate-mark-pwa-any.svg` for
 * `purpose: "any"`) into the 192/512 PNG variants the Web App Manifest
 * spec requires. PNGs land in `public/icons/`.
 *
 * Run: `npm run icons:gen`
 *
 * Re-run after every edit to either source SVG.
 */

import sharp from 'sharp';
import { promises as fs } from 'node:fs';
import path from 'node:path';

interface IconJob {
  source: string;
  outputs: Array<{ size: number; filename: string }>;
}

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const ICONS_DIR = path.join(PUBLIC_DIR, 'icons');

const JOBS: IconJob[] = [
  {
    source: path.join(PUBLIC_DIR, 'scribomate-mark-pwa.svg'),
    outputs: [
      { size: 192, filename: 'icon-maskable-192.png' },
      { size: 512, filename: 'icon-maskable-512.png' },
    ],
  },
  {
    source: path.join(PUBLIC_DIR, 'scribomate-mark-pwa-any.svg'),
    outputs: [
      { size: 192, filename: 'icon-any-192.png' },
      { size: 512, filename: 'icon-any-512.png' },
    ],
  },
];

async function main(): Promise<void> {
  await fs.mkdir(ICONS_DIR, { recursive: true });

  for (const job of JOBS) {
    const svg = await fs.readFile(job.source);
    for (const { size, filename } of job.outputs) {
      const outPath = path.join(ICONS_DIR, filename);
      // `density` ensures sharp rasterizes at high enough DPI for clean PNG
      // edges. SVG → PNG without this can produce slightly blurry output.
      await sharp(svg, { density: 384 })
        .resize(size, size, { fit: 'contain', kernel: 'lanczos3' })
        .png({ compressionLevel: 9 })
        .toFile(outPath);
      const stat = await fs.stat(outPath);
      const kb = (stat.size / 1024).toFixed(1);
      console.log(`  ✓ ${filename.padEnd(28)} ${size}×${size}  (${kb} KB)`);
    }
  }
  console.log('\nDone. Manifest verweist auf /icons/icon-{any,maskable}-{192,512}.png');
}

main().catch((err: unknown) => {
  console.error('PWA-Icon-Generation failed:', err);
  process.exit(1);
});
