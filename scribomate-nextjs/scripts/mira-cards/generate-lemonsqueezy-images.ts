import puppeteer from 'puppeteer';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OUTPUT_DIR = path.join(__dirname, 'output', 'lemonsqueezy');

const PACKAGES = [
  { id: 'starter', name: 'STARTER', credits: '250.000', color: 'var(--mint)', gradient: 'linear-gradient(160deg, #1a534e 0%, #1d7f74 50%, #3eddc8 100%)' },
  { id: 'creator', name: 'CREATOR', credits: '800.000', color: 'var(--violet)', gradient: 'linear-gradient(160deg, #4c1d95 0%, #7c3aed 50%, #a78bfa 100%)' },
  { id: 'pro', name: 'PRO', credits: '1.400.000', color: 'var(--orange)', gradient: 'linear-gradient(160deg, #fbbf24 0%, #ff8c42 50%, #f97316 100%)' },
];

const VARIANTS = ['minimal', 'magical', 'bold', 'lora-clean', 'lora-dark'];

// We use the brand colors defined in the tailwind config / tokens.css
const STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Lora:ital,wght@0,500;0,600;0,700;1,500;1,600&display=swap');

  :root {
    --bg-warm: #fcf9f2; /* Classic Warm Beige */
    --text-primary: #1a1523;
    --text-secondary: #4a4553;
    --mint: #10b981;
    --violet: #8b5cf6;
    --orange: #f97316;
    --glass: rgba(255, 255, 255, 0.7);
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    width: 1600px;
    height: 1200px;
    background-color: var(--bg-warm);
    font-family: 'Inter', sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    position: relative;
    color: var(--text-primary);
  }

  .tagline {
    font-family: 'Lora', serif;
    font-style: italic;
    font-weight: 500;
    font-size: 42px;
    color: var(--text-secondary);
    margin-top: 60px;
    text-align: center;
  }

  .highlight {
    background: var(--pkg-gradient);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    color: transparent;
    font-weight: 600;
  }

  /* --- VARIANT 1: MINIMAL --- */
  .minimal .card {
    background: transparent;
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 10;
  }
  .minimal .package-name {
    font-size: 56px;
    font-weight: 800;
    letter-spacing: 6px;
    margin-bottom: 20px;
    color: var(--pkg-color);
  }
  .minimal .credits {
    font-size: 160px;
    font-weight: 800;
    line-height: 1;
    letter-spacing: -4px;
    margin: 0;
  }
  .minimal .credits-label {
    font-size: 48px;
    font-weight: 600;
    color: var(--text-secondary);
    margin-top: -10px;
  }

  /* --- VARIANT 2: MAGICAL --- */
  .magical {
    background: linear-gradient(135deg, var(--bg-warm) 0%, #fff 100%);
  }
  .magical::before {
    content: '';
    position: absolute;
    top: -20%;
    left: -10%;
    width: 800px;
    height: 800px;
    background: var(--pkg-color);
    filter: blur(200px);
    opacity: 0.15;
    border-radius: 50%;
  }
  .magical::after {
    content: '';
    position: absolute;
    bottom: -20%;
    right: -10%;
    width: 600px;
    height: 600px;
    background: var(--violet);
    filter: blur(150px);
    opacity: 0.1;
    border-radius: 50%;
  }
  .magical .card {
    background: var(--glass);
    backdrop-filter: blur(40px);
    border: 2px solid rgba(255, 255, 255, 0.5);
    border-radius: 60px;
    padding: 120px 160px;
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 10;
    box-shadow: 0 40px 80px rgba(0,0,0,0.05);
  }
  .magical .package-name {
    font-size: 48px;
    font-weight: 800;
    letter-spacing: 8px;
    color: var(--text-secondary);
    margin-bottom: 40px;
    background: var(--pkg-color);
    color: white;
    padding: 12px 40px;
    border-radius: 100px;
  }
  .magical .credits {
    font-family: 'Lora', serif;
    font-size: 180px;
    font-weight: 600;
    line-height: 1;
    color: var(--pkg-color);
    margin: 0;
  }
  .magical .credits-label {
    font-family: 'Inter', sans-serif;
    font-size: 42px;
    font-weight: 400;
    letter-spacing: 4px;
    color: var(--text-secondary);
    margin-top: 20px;
    text-transform: uppercase;
  }

  /* --- VARIANT 3: BOLD --- */
  .bold {
    background-color: var(--pkg-color);
    color: white;
  }
  .bold .text-secondary {
    color: rgba(255, 255, 255, 0.8);
  }
  .bold .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 10;
  }
  .bold .package-name {
    font-size: 64px;
    font-weight: 800;
    letter-spacing: 12px;
    margin-bottom: 40px;
    text-shadow: 0 4px 20px rgba(0,0,0,0.1);
  }
  .bold .credits {
    font-size: 220px;
    font-weight: 800;
    line-height: 0.9;
    letter-spacing: -6px;
    margin: 0;
    text-shadow: 0 10px 40px rgba(0,0,0,0.15);
  }
  .bold .credits-label {
    font-size: 56px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    margin-top: 0;
  }
  .bold .tagline {
    color: rgba(255, 255, 255, 0.7);
  }
  .bold .highlight {
    background: none;
    -webkit-text-fill-color: white;
    color: white;
  }

  /* --- VARIANT 4: LORA CLEAN --- */
  .lora-clean {
    background: var(--bg-warm);
  }
  .lora-clean .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 10;
  }
  .lora-clean .package-name {
    font-family: 'Lora', serif;
    font-size: 48px;
    font-weight: 700;
    letter-spacing: 6px;
    margin-bottom: 24px;
    color: var(--text-secondary);
    text-transform: uppercase;
  }
  .lora-clean .credits {
    font-family: 'Lora', serif;
    font-size: 190px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -4px;
    background: var(--pkg-gradient);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin: 0;
  }
  .lora-clean .credits-label {
    font-family: 'Lora', serif;
    font-style: italic;
    font-size: 52px;
    font-weight: 500;
    color: var(--text-primary);
    margin-top: -10px;
  }
  .lora-clean .tagline {
    font-family: 'Inter', sans-serif;
    font-style: normal;
    font-size: 32px;
    letter-spacing: 2px;
    text-transform: uppercase;
    color: var(--text-muted, #92828d);
    margin-top: 60px;
  }
  .lora-clean .highlight {
    background: var(--pkg-gradient);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: 600;
  }

  /* --- VARIANT 5: LORA DARK --- */
  .lora-dark {
    background-color: #1a1523; /* Dark background */
    color: white;
  }
  .lora-dark::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 1000px;
    height: 1000px;
    background: var(--pkg-color);
    filter: blur(300px);
    opacity: 0.15;
    border-radius: 50%;
    z-index: 0;
  }
  .lora-dark .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 10;
  }
  .lora-dark .package-name {
    font-family: 'Lora', serif;
    font-size: 42px;
    font-weight: 600;
    letter-spacing: 12px;
    margin-bottom: 24px;
    color: rgba(255, 255, 255, 0.6);
    text-transform: uppercase;
  }
  .lora-dark .credits {
    font-family: 'Lora', serif;
    font-size: 210px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -4px;
    background: var(--pkg-gradient);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin: 0;
  }
  .lora-dark .credits-label {
    font-family: 'Lora', serif;
    font-size: 52px;
    font-weight: 500;
    font-style: italic;
    color: rgba(255, 255, 255, 0.9);
    margin-top: -10px;
  }
  .lora-dark .tagline {
    font-family: 'Lora', serif;
    font-style: normal;
    font-size: 42px;
    color: rgba(255, 255, 255, 0.7);
    margin-top: 60px;
  }
  .lora-dark .highlight {
    background: var(--pkg-gradient);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: 600;
    font-style: italic;
  }
`;

function getHtml(pkg: any, variant: string) {
  return `
    <!DOCTYPE html>
    <html lang="de">
    <head>
      <meta charset="UTF-8">
      <style>${STYLES}</style>
    </head>
    <body class="${variant}" style="--pkg-color: ${pkg.color}; --pkg-gradient: ${pkg.gradient};">
      <div class="card">
        <div class="package-name">${pkg.name}</div>
        <div class="credits">${pkg.credits}</div>
        <div class="credits-label">Credits</div>
        <div class="tagline">Aus deiner Idee wird eine <span class="highlight">Geschichte</span></div>
      </div>
    </body>
    </html>
  `;
}

async function generateImages() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  console.log('Launching Puppeteer...');
  const browser = await puppeteer.launch({ headless: true });

  try {
    for (const pkg of PACKAGES) {
      for (const variant of VARIANTS) {
        console.log(`Generating ${pkg.name} - ${variant}...`);
        const page = await browser.newPage();
        await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 }); // Scale 2 for super crisp text

        const html = getHtml(pkg, variant);
        await page.setContent(html, { waitUntil: 'networkidle0' });

        // Wait a tiny bit for web fonts to surely render
        await new Promise((resolve) => setTimeout(resolve, 500));

        const fileName = `${pkg.id}-${variant}.png`;
        const outputPath = path.join(OUTPUT_DIR, fileName);

        await page.screenshot({ path: outputPath, type: 'png' });
        console.log(`Saved -> ${outputPath}`);
        await page.close();
      }
    }
  } catch (err) {
    console.error('Error generating images:', err);
  } finally {
    await browser.close();
    console.log('Done!');
  }
}

generateImages().catch(console.error);
