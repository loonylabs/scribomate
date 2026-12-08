/**
 * Quick SEO smoke test — checks hreflang, OG tags, meta descriptions on all public pages.
 * Run: node scripts/seo-check.mjs
 */

const pages = [
  { url: 'http://127.0.0.1:3000', name: 'Root' },
  { url: 'http://127.0.0.1:3000/faq', name: 'FAQ' },
  { url: 'http://127.0.0.1:3000/legal/terms', name: 'Terms' },
  { url: 'http://127.0.0.1:3000/legal/privacy', name: 'Privacy' },
  { url: 'http://127.0.0.1:3000/legal/imprint', name: 'Imprint' },
  { url: 'http://127.0.0.1:3000/channels', name: 'Channels' },
];

let passed = 0;
let failed = 0;

function check(name, label, value) {
  if (value) {
    passed++;
  } else {
    failed++;
    console.log(`  FAIL: ${label}`);
  }
}

async function checkPage(url, name) {
  const res = await fetch(url);
  const html = await res.text();

  const hasHreflangEn = html.includes('hrefLang="en"');
  const hasHreflangDe = html.includes('hrefLang="de"');
  const hasXDefault = html.includes('hrefLang="x-default"');
  const hasOgImage = html.includes('og:image');
  const hasDescription = /<meta name="description" content="[^"]+"/i.test(html);
  const hasOgDescription = /<meta property="og:description" content="[^"]+"/i.test(html);

  console.log(`\n${name} (${url})`);

  check(name, 'hreflang en', hasHreflangEn);
  check(name, 'hreflang de', hasHreflangDe);
  check(name, 'hreflang x-default', hasXDefault);
  check(name, 'meta description', hasDescription);
  check(name, 'og:description', hasOgDescription);

  if (name === 'Root') {
    check(name, 'og:image', hasOgImage);
    const hasTwitterImage = html.includes('twitter:image');
    check(name, 'twitter:image', hasTwitterImage);
  }

  // Extract descriptions for inspection
  const descMatch = html.match(/<meta name="description" content="([^"]*)"/i);
  const ogDescMatch = html.match(/<meta property="og:description" content="([^"]*)"/i);
  if (descMatch) console.log(`  desc: ${descMatch[1].substring(0, 80)}...`);
  if (ogDescMatch) console.log(`  og:desc: ${ogDescMatch[1].substring(0, 80)}...`);
}

async function checkChannelPage() {
  // Try to find a channel book page dynamically
  const res = await fetch('http://127.0.0.1:3000/channels/kids');
  if (res.status !== 200) {
    console.log('\nChannels/kids: SKIP (404)');
    return;
  }
  const html = await res.text();

  console.log('\nChannels/kids');
  check('channels/kids', 'hreflang en', html.includes('hrefLang="en"'));
  check('channels/kids', 'hreflang de', html.includes('hrefLang="de"'));
  check('channels/kids', 'keywords present', html.includes('<meta name="keywords"'));

  const descMatch = html.match(/<meta name="description" content="([^"]*)"/i);
  const ogDescMatch = html.match(/<meta property="og:description" content="([^"]*)"/i);
  if (descMatch) console.log(`  desc: ${descMatch[1].substring(0, 80)}...`);
  if (ogDescMatch) console.log(`  og:desc: ${ogDescMatch[1].substring(0, 80)}...`);
}

(async () => {
  console.log('=== SEO Smoke Test ===');

  for (const p of pages) {
    await checkPage(p.url, p.name);
  }

  await checkChannelPage();

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
})();
