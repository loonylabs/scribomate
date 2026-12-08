# Third-party notices

The source code in this repository is MIT-licensed (see [LICENSE](LICENSE)). Its dependencies are
not part of the repository: `npm install` fetches them from the npm registry, each under its own
licence. This file lists them as declared in each package's `package.json`, for the versions pinned
in `scribomate-nextjs/package-lock.json` (read 2026-12-07). It is a guide, not legal advice; the
licence files shipped with each package are authoritative.

## Needs attention

These dependencies, direct or transitive, are not under a plain permissive licence or have
incomplete licence metadata.

| Package | Licence | Pulled in by | What it means |
|---|---|---|---|
| `remotion`, `@remotion/bundler`, `@remotion/google-fonts`, `@remotion/player`, `@remotion/renderer` 4.0.418 | `SEE LICENSE IN LICENSE.md` (file not shipped in the npm packages) | direct | The Remotion licence: source-available, not open source; some companies need a paid company licence. Read [remotion.dev/license](https://www.remotion.dev/license) before using the video export. |
| `@remotion/transitions` 4.0.418, `@remotion/web-renderer` 4.0.418 | `UNLICENSED` | direct / Remotion packages | npm's marker for "no licence granted in the metadata". Presumably covered by the Remotion licence above (same vendor); not verified. |
| `@remotion/media-parser`, `@remotion/webcodecs` 4.0.418; `@remotion/compositor-*` (platform binaries) | "Remotion License" / none declared | Remotion packages | Same Remotion licence. |
| `ffmpeg-static` 5.3.0 | GPL-3.0-or-later | direct | Its install script downloads a prebuilt ffmpeg binary (release `b6.1.1`, GitHub) at `npm install`. The binary is not in this repository; the app runs it as a separate process. Whoever redistributes it (for example in a container image) takes on the GPL obligations for that binary. |
| `@img/sharp-libvips-*` 1.2.4, `@img/sharp-win32-*` / `sharp-wasm32` 0.34.5 | LGPL-3.0-or-later (Windows/WASM builds: Apache-2.0 AND LGPL-3.0-or-later) | `sharp` (dev) and Next.js (optional) | Prebuilt libvips loaded dynamically by `sharp`. Redistribution must keep it replaceable and include its licence. |
| `@breezystack/lamejs` 1.2.7 | LGPL-3.0 | `@loonylabs/tts-middleware` | MP3 encoder used at runtime. A redistributed bundle must keep this library replaceable; changes to it must be published under the LGPL. |
| `mediabunny` 1.29.0 | MPL-2.0 | Remotion packages | File-level copyleft: changes to its own files must be published; using it unmodified adds no obligation for this code. |
| `lightningcss` 1.30.2, `axe-core` 4.11.0 | MPL-2.0 | Tailwind CSS 4 (build), `eslint-plugin-jsx-a11y` (lint) | Build and lint tooling only, not shipped in the app. |
| `caniuse-lite` | CC-BY-4.0 | Next.js, Browserslist, Autoprefixer | Browser-support data; redistribution needs attribution. |
| `jszip` 3.10.1 | MIT OR GPL-3.0-or-later | direct | Dual-licensed; used under MIT. |
| `puppeteer` 24.34.0 / `@sparticuz/chromium` 132.0.0 | Apache-2.0 / MIT | direct | The packages are permissive, the browsers are not theirs: `puppeteer` downloads Chrome for Testing at install, and `@sparticuz/chromium` ships a compressed Chromium build. Those binaries carry their own licence terms. |
| `url-template` 2.0.8, `parse-cache-control` 1.0.1 | `BSD` (no version) / none declared | `googleapis` / `ffmpeg-static` | Metadata gaps only; the shipped licence files are BSD-style. |

## Direct dependencies of `scribomate-nextjs`

Licence as declared in `node_modules/<package>/package.json`.

| Package | Version | Licence | Type |
|---|---|---|---|
| `@dnd-kit/core` | 6.3.1 | MIT | runtime |
| `@dnd-kit/sortable` | 10.0.0 | MIT | runtime |
| `@dnd-kit/utilities` | 3.2.2 | MIT | runtime |
| `@elevenlabs/elevenlabs-js` | 2.37.0 | MIT | runtime |
| `@hookform/resolvers` | 5.2.2 | MIT | runtime |
| `@lemonsqueezy/lemonsqueezy.js` | 4.0.0 | MIT | runtime |
| `@loonylabs/llm-middleware` | 2.32.1 | MIT | runtime |
| `@loonylabs/tta-middleware` | 0.1.0 | MIT | runtime |
| `@loonylabs/tti-middleware` | 1.16.1 | MIT | runtime |
| `@loonylabs/tts-middleware` | 0.17.1 | MIT | runtime |
| `@loonylabs/ttv-middleware` | 0.1.0 | MIT | runtime |
| `@remotion/bundler` | 4.0.418 | SEE LICENSE IN LICENSE.md | runtime |
| `@remotion/google-fonts` | 4.0.418 | SEE LICENSE IN LICENSE.md | runtime |
| `@remotion/player` | 4.0.418 | SEE LICENSE IN LICENSE.md | runtime |
| `@remotion/renderer` | 4.0.418 | SEE LICENSE IN LICENSE.md | runtime |
| `@remotion/transitions` | 4.0.418 | UNLICENSED | runtime |
| `@serwist/next` | 9.5.11 | MIT | runtime |
| `@sparticuz/chromium` | 132.0.0 | MIT | runtime |
| `@supabase/ssr` | 0.8.0 | MIT | runtime |
| `@supabase/supabase-js` | 2.87.1 | MIT | runtime |
| `@tailwindcss/typography` | 0.5.19 | MIT | runtime |
| `@tiptap/core` | 3.22.5 | MIT | runtime |
| `@tiptap/extension-image` | 3.22.5 | MIT | runtime |
| `@tiptap/extension-link` | 3.22.5 | MIT | runtime |
| `@tiptap/html` | 3.22.5 | MIT | runtime |
| `@tiptap/pm` | 3.22.5 | MIT | runtime |
| `@tiptap/react` | 3.22.5 | MIT | runtime |
| `@tiptap/starter-kit` | 3.22.5 | MIT | runtime |
| `@uiw/react-json-view` | 2.0.0-alpha.39 | MIT | runtime |
| `browser-id3-writer` | 6.3.1 | MIT | runtime |
| `clsx` | 2.1.1 | MIT | runtime |
| `d3-delaunay` | 6.0.4 | ISC | runtime |
| `d3-force` | 3.0.0 | ISC | runtime |
| `ffmpeg-static` | 5.3.0 | GPL-3.0-or-later | runtime |
| `framer-motion` | 12.35.1 | MIT | runtime |
| `google-auth-library` | 10.5.0 | Apache-2.0 | runtime |
| `googleapis` | 171.4.0 | Apache-2.0 | runtime |
| `happy-dom` | 20.9.0 | MIT | runtime |
| `html-to-image` | 1.11.13 | MIT | runtime |
| `i18next` | 25.7.2 | MIT | runtime |
| `i18next-browser-languagedetector` | 8.2.0 | MIT | runtime |
| `jose` | 6.1.3 | MIT | runtime |
| `jszip` | 3.10.1 | (MIT OR GPL-3.0-or-later) | runtime |
| `lucide-react` | 0.560.0 | ISC | runtime |
| `next` | 16.1.5 | MIT | runtime |
| `node-id3` | 0.2.9 | MIT | runtime |
| `puppeteer-core` | 23.11.1 | Apache-2.0 | runtime |
| `react` | 19.2.1 | MIT | runtime |
| `react-canvas-confetti` | 2.0.7 | MIT | runtime |
| `react-dom` | 19.2.1 | MIT | runtime |
| `react-hook-form` | 7.68.0 | MIT | runtime |
| `react-i18next` | 16.4.1 | MIT | runtime |
| `react-parallax-tilt` | 1.7.328 | MIT | runtime |
| `react-pdf` | 10.3.0 | MIT | runtime |
| `remotion` | 4.0.418 | SEE LICENSE IN LICENSE.md | runtime |
| `roughjs` | 4.6.6 | MIT | runtime |
| `serwist` | 9.5.11 | MIT | runtime |
| `sonner` | 2.0.7 | MIT | runtime |
| `tailwind-merge` | 3.4.0 | MIT | runtime |
| `uuid` | 13.0.0 | MIT | runtime |
| `vaul` | 1.1.2 | MIT | runtime |
| `zod` | 4.4.1 | MIT | runtime |
| `@google-cloud/aiplatform` | 6.1.0 | Apache-2.0 | dev |
| `@google/genai` | 1.40.0 | Apache-2.0 | dev |
| `@next/bundle-analyzer` | 16.0.9 | MIT | dev |
| `@playwright/test` | 1.57.0 | Apache-2.0 | dev |
| `@tailwindcss/postcss` | 4.1.17 | MIT | dev |
| `@testing-library/jest-dom` | 6.9.1 | MIT | dev |
| `@testing-library/react` | 16.3.1 | MIT | dev |
| `@types/d3-delaunay` | 6.0.4 | MIT | dev |
| `@types/d3-force` | 3.0.10 | MIT | dev |
| `@types/node` | 20.19.26 | MIT | dev |
| `@types/react` | 19.2.7 | MIT | dev |
| `@types/react-dom` | 19.2.3 | MIT | dev |
| `@types/uuid` | 10.0.0 | MIT | dev |
| `@vitejs/plugin-react` | 5.1.2 | MIT | dev |
| `autoprefixer` | 10.4.23 | MIT | dev |
| `dotenv` | 16.6.1 | BSD-2-Clause | dev |
| `eslint` | 9.39.1 | MIT | dev |
| `eslint-config-next` | 16.1.4 | MIT | dev |
| `jsdom` | 27.3.0 | MIT | dev |
| `puppeteer` | 24.34.0 | Apache-2.0 | dev |
| `sharp` | 0.34.5 | Apache-2.0 | dev |
| `supabase` | 2.72.8 | MIT | dev |
| `tailwindcss` | 4.1.17 | MIT | dev |
| `typescript` | 5.9.3 | Apache-2.0 | dev |
| `vitest` | 4.0.16 | MIT | dev |

The `supabase` devDependency (the Supabase CLI, MIT) also downloads its binary from GitHub at
install.
