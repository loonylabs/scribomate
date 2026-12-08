# PWA & Offline Support

How Scribomate's PWA stack works, what's implemented, what isn't, and — most importantly — **how to test it**.

(UI texts quoted below are the German product strings, each with an English gloss in parentheses.)

---

## Why does this only work in the production build?

**Short version:** `npm run dev` has no service worker. Period. Everything you see in dev mode is the normal web app without offline features.

**Why:** Two reasons layer on top of each other:

1. **HMR vs SW** — In dev the SW would compete with Next.js' hot module reload. Browser cache and HMR WebSocket reload would shoot each other down, dev reloads would become unreliable. So we do not want the SW in dev anyway.

2. **Turbopack vs Webpack** — Next.js 16 uses **Turbopack** as the default bundler. Serwist (our PWA library) is Webpack-based and attaches a Webpack hook to the Next config. Turbopack sees this hook and aborts with *"This build is using Turbopack, with a `webpack` config"*. Even if we disabled Serwist via `disable: true`, the Webpack hook would still hang on the config object and disturb Turbopack.

**Solution in code** (`next.config.ts`):
```ts
const baseConfig =
  process.env.NODE_ENV === 'production' ? withSerwist(nextConfig) : nextConfig;
```

→ In dev Serwist is **not applied at all**. Turbopack runs with the bare Next config as ever. In prod the config is piped through Serwist's Webpack plugin, which generates the SW from `src/sw.ts` to `public/sw.js`.

**What this means in practice:**
- `npm run dev` → no PWA, no install popup, no offline. Web app as always. Turbopack runs normally.
- `npm run build && npm run start` → production build via Webpack with an active SW. PWA fully functional.

What **also** works in dev (because it has nothing to do with the SW):
- Install banner state logic (session count, dismiss persistence)
- Offline detection hook (`useOnlineStatus`)
- Offline banner (when DevTools network = Offline)
- AI button disable + toast on mutation
- Download service layer logic (in an empty IndexedDB)

But: without an SW, `/api/books/[id]` & co. are not offline-cached. So as soon as you really want to test "reload the app in offline mode", you need the production build.

---

## Testing locally (production mode)

```bash
# scribomate-nextjs/
npm run build
npm run start
```

- Runs on `http://localhost:3000`
- Service worker gets registered (see DevTools → Application → Service Workers)
- Manifest is delivered (DevTools → Application → Manifest)
- Don't forget to be logged in — most PWA tests need it

**Fresh start:** Sometimes an old SW gets in the way. If something is odd:
1. DevTools → Application → Service Workers → click "Unregister" + "Update on reload"
2. Application → Storage → "Clear site data"
3. Hard reload (`Ctrl+Shift+R`)

---

## Test paths

### 1. Install (Android Chrome / desktop Chrome)

1. Open the app — logged in
2. First session: no banner (the trigger is the 2nd session)
3. Close the tab → open again
4. The dashboard now shows a banner at the top: *"Scribomate installieren für offline Geschichten (lesen und hören)"* (Install Scribomate for offline stories (read and listen))
5. Click "Installieren" (Install) → Chrome's native install dialog appears
6. Accept → app in standalone mode with its own icon
7. Open the web version again → no banner any more (detection via `display-mode: standalone`)
8. **Dismiss test:** click the banner X → gone forever, but findable again in Settings → "App installieren" (Install app)

### 2. iOS Safari (16.4+)

- The 2nd-session trigger applies just the same
- Click "Installieren" (Install) → iOS modal with a step-by-step guide (share icon → Add to Home Screen → Add)
- No download button in the player (offline audio is deliberately not active on iOS)
- iOS Chrome / Firefox: the install modal trigger shows a "Geht nur in Safari" (Only works in Safari) hint

### 3. Offline detection

1. DevTools → Network → enable "Offline"
2. **After ~10 seconds** the yellow offline banner appears at the top *(10 s debounce against flaky internet)*
3. AI buttons:
   - "Vertonen" (Voice/narrate) button in the `/listen` tracklist → disabled with the tooltip "Internetverbindung erforderlich" (Internet connection required)
   - Other AI buttons (Whiteboard, Story Spark, Illustration) are currently **not** disabled — but on click they show a toast "Internetverbindung erforderlich" and fail cleanly. See "Known gaps" below.
4. Test a mutation: send a whiteboard message → toast "Internetverbindung erforderlich"
5. Network → switch Online again → "Verbindung wiederhergestellt" (Connection restored) toast (2 sec)

### 4. Download + offline listening

1. Open a book with ≥3 narrated chapters: `/listen?bookId=...`
2. Top right, small: the **download button** (cloud arrow)
3. Click → the button shows a spinner with "Lade 1/N…" (Loading 1/N…), "2/N…", … until done
4. The status becomes a green check "Offline verfügbar" (Available offline)
5. Settings → "Offline-Bücher" (Offline books) → book in the list with size (e.g. "85.3 MB") + date
6. DevTools → Network → enable Offline
7. Reload the app — the dashboard shows the book + a green "offline verfügbar" (available offline) icon
8. Open `/listen?bookId=...` — the player runs completely
9. **Verify:** the DevTools network tab shows **NO** more requests to `googleapis.com`. Audio comes from the persistent cache (Application → Cache Storage → `scribomate-blobs-v1`)
10. Play 30 seconds into the track → pause → close the tab
11. Open the tab again (still offline) → jumps back to position 30 sec
12. Network → Online → the buffered listening-position write is flushed automatically

### 5. Update (production deploy simulation)

With two running production builds:
1. Let the current version run, browser tab open
2. Make a code change
3. `npm run build` again, `npm run start` again
4. **After ~30 sec** (the SW checks periodically) the mint banner appears: *"Neue Version verfügbar"* (New version available)
5. Click "Aktualisieren" (Update) → page reloaded with the new version

### 6. Content-change auto-replace

1. Download a book (see test 4)
2. Edit the section in the section wizard → narrate again
3. Leave the player open → realtime update arrives → `contentChanged=true` on the track
4. In the background: auto-replace runs. The new MP3 is fetched + the old one deleted + manifest hash updated
5. No UI for this — all silent. Verify: `Application → IndexedDB → scribomate-offline → book-manifests` → the hash has changed

### 7. Storage management

1. Settings → "Offline-Bücher" (Offline books)
2. See the list of all downloaded books with size + date
3. Click "Löschen" (Delete) → confirm dialog with byte size
4. Confirm → book disappears, indicator on the dashboard card gone
5. The footer shows total bytes "X MB von ~Y MB verfügbar" (X MB of ~Y MB available)
6. At quota ≥80% a warning banner appears inline

---

## Platform overview

| Platform | Install | Offline audio | Note |
|---|---|---|---|
| **Android Chrome** | ✅ Auto popup | ✅ Works | Full experience |
| **Android Edge / Samsung Internet** | ✅ Auto popup | ✅ Works | Full experience |
| **Desktop Chrome / Edge** | ✅ Auto popup | ✅ Works | Good for dev tests |
| **iOS Safari 16.4+** | ✅ Manual (modal) | ❌ Deliberately not | iOS deletes cache aggressively after 7 days idle |
| **iOS Chrome / Firefox** | ❌ Apple limit | ❌ | User UX: "only works in Safari" |
| **Firefox Desktop** | ⚠️ Limited | ✅ Works | Install without auto popup; SW + cache fully functional though |

---

## What is implemented

### Stories of the "consumption series"
- **Story A** — Whiteboard reader unification (toggle read story / chat)
- **Story B** — Audio player `/listen?bookId=...` with gapless playlist, MediaSession, sleep timer, speed control, resume position
- **Story C** — "Anhören" (Listen) link from the reader header to the player
- **Story D** — struck (the resume position from Story B is enough)
- **Story E** — PWA + offline (this documentation)

### Story E in detail

✅ **Serwist + Web App Manifest + icons**
The production build generates a service worker. The manifest allows install. Maskable PNG icons (192/512) plus SVG fallback.

✅ **Install experience**
- Banner on the dashboard, trigger 2nd session, dismiss forever
- Settings → "App installieren" (Install app) as a re-find path
- iOS Safari: 3-step guide in the modal
- Automatic detection if already installed (`display-mode: standalone`)

✅ **Offline detection**
- Hybrid: `navigator.onLine` + catch-on-fetch TypeError
- 10 s stabilisation against flaky internet
- Offline banner at the top, persistent, no dismiss
- "Verbindung wiederhergestellt" (Connection restored) toast on reconnect

✅ **Update lifecycle**
- Banner at the top as soon as a new SW version is ready
- Click → SKIP_WAITING + reload
- No state loss on ignore — on the next real reload it comes automatically

✅ **Download manager**
- Spotify-style 4-state button (idle / downloading X/N / done / failed)
- Cancel during download
- Confirm dialog with size information on delete
- Pre-quota check (95% block, 80% warn)
- `navigator.storage.persist()` on the first download

✅ **Persistent storage**
- Cache API for audio blobs (`scribomate-blobs-v1`)
- IndexedDB for manifests and blob metadata (`scribomate-offline`)
- Per-book reference counting (a blob stays as long as any book claims it)

✅ **Offline reading + listening**
- Downloaded books: tracklist + audio come from the cache offline
- Listening position survives offline (localStorage buffer, auto-flush when online)
- API endpoints `/api/books/[id]`, `/api/books/[id]/sections`, `/api/exports/section-audio/history/[id]` are proactively cached on download
- Dashboard list `/api/books?sort=recent` via SWR (shows the last-seen list offline)

✅ **Visual indicator**
- Dashboard book card: small mint check icon when available offline
- When offline + not downloaded: red CloudOff icon "nicht offline verfügbar" (not available offline)

✅ **Content-change auto-replace**
- On every player call: compare the manifest content hash against the current `ttsAudio.generatedAt`
- Drift → silent re-download of the individual section + manifest update
- No UI banner — the user agreed via the download opt-in

✅ **AI button gating (partial)**
- The "Vertonen" (Voice/narrate) button in the player is disabled offline with a tooltip
- Other AI buttons fail offline, but show the central "Internetverbindung erforderlich" (Internet connection required) toast

✅ **Storage management UI**
- Settings → "Offline-Bücher" (Offline books) with list + per-book size + delete
- Footer "Gesamt: X MB von ~Y MB verfügbar" (Total: X MB of ~Y MB available)
- Quota warning banner at ≥80%

---

## What is NOT implemented (future features)

### Known gaps in the current state

🔲 **AI button disable for all AI surfaces**
Currently only the "Vertonen" (Voice/narrate) button in the player is offline-gated. Story Spark generate, whiteboard story generate, illustration generate, story cover generate etc. are not visually disabled — they fail offline with the toast "Internetverbindung erforderlich" (Internet connection required). UX polish: give every AI button `disabled={!isOnline}` + a tooltip.

🔲 **Background sync for other mutations**
Only the listening position is buffered offline + flushed when online. Whiteboard drafts, section wizard edits, Story Spark state etc. are simply rejected offline with a toast — no background queue. Anyone who wants to work offline cannot.

🔲 **iOS offline audio**
Deliberately out of scope. iOS Safari deletes cache aggressively after 7 days of inactivity — downloads are not guaranteed persistent. A user in the car offline would expect an audiobook that was downloaded 8 days ago, and it would be gone. We will build this when Apple changes the behaviour (or with an explicit "reminder" UX).

🔲 **Dashboard "continue listening" block**
Story D is struck. The resume position from Story B is enough — the user opens the audiobook directly, jumps to the spot. If this should later grow into a "Spotify-like last-played tile", the data basis (`user_book_positions`) is there.

🔲 **Cover auto-generation for whiteboard books**
Today the cover for whiteboard books without an illustration shows only the `<BookCover>` CSS fallback (big letter / gradient). An AI-generated illustration as the cover would be a separate effort.

🔲 **Storage schema migration logic**
`schemaVersion = 1` is hard-coded in the manifest. If we break the schema (e.g. new required fields), we need migration code. Currently: would crash old manifests on read. That is OK because we do not yet have a prod user with data — but at the latest build it in before a breaking change.

🔲 **`navigator.storage.persist()` denied hint**
If the browser denies us persistent storage (rare — incognito mode primarily), we do nothing special. Eviction risk silently accepted. Could become a settings hint "Persistent storage not active — downloads could be lost".

🔲 **Update banner with changelog**
The banner shows only "Neue Version verfügbar" (New version available). No "what's new" link. If we want to pull the `/changelog-summary` output into a user UI, that would be a separate step.

🔲 **Lighthouse PWA audit first validation**
Should be ≥85, but not yet externally verified. Run it once before publicly advertising the PWA feature + add manifest fields if needed (screenshots, categories etc.).

🔲 **PWA icons are placeholders**
They are generated programmatically from a brand SVG ("S" on a mint→violet gradient). A professional icon variant (e.g. from a designer) would be polish.

### Already weighed, not implemented

- **Custom sub-service-worker logic with `apiCache.service.cacheDashboardList()`**: We built the function, but it is currently not called explicitly. The SW route with `StaleWhileRevalidate` caches the dashboard automatically on the first online call. If we later want background sync, the function is there.
- **Multi-tab synchronisation**: If one tab is online and one offline, both write uncoordinated. Last writer wins. Acceptable for our users.

---

## Architecture overview

```
public/
  manifest.webmanifest                  ← Web App Manifest
  icons/192.png 512.png icon.svg        ← App Icons (maskable)
  sw.js                                 ← Generated by Serwist (gitignored)

src/
  sw.ts                                 ← Service Worker source
  app/
    layout.tsx                          ← <link rel="manifest">, appleWebApp meta
    (app)/settings/
      page.tsx                          ← "App" section with Install + Offline-Books cards
      offline-books/page.tsx            ← Storage management UI

  components/
    pwa/
      ServiceWorkerRegister.tsx         ← navigator.serviceWorker.register('/sw.js')
      InstallBanner.tsx                 ← Dashboard top banner (2nd-session trigger)
      InstallSettingsButton.tsx         ← Settings re-find
      IosInstallModal.tsx               ← 3-step guide
      OfflineBanner.tsx                 ← Top banner when offline
      AppUpdateBanner.tsx               ← Top banner when a new version is ready
      DownloadButton.tsx                ← 4-state button in the player
      OfflineBookStatusIcon.tsx         ← Dashboard card icon

  lib/
    hooks/pwa/
      useInstallPrompt.ts               ← beforeinstallprompt + platform detection
      useSessionCount.ts                ← Session count via sessionStorage marker
      useInstallBannerDismiss.ts        ← Dismiss-forever localStorage flag
      useOnlineStatus.ts                ← Hybrid online detection + 10s debounce
      handleOfflineFetchError.ts        ← Helper for catch-on-network-error
      useServiceWorkerUpdate.ts         ← SW lifecycle subscription
      useOfflineBookStatus.ts           ← Reactive manifest store read
      useDownloadAction.ts              ← 4-state machine for DownloadButton
      useOfflineAutoReplace.ts          ← Content-drift detector + silent replace

    storage/
      offlinePersistence.service.ts     ← Cache API + IDB blob store + claim refs
      offlineBookManifest.service.ts    ← Per-book manifest in IDB
      offlineDownload.service.ts        ← Download orchestrator + remove + replaceSection
      apiCache.service.ts               ← Page-side warming for API responses
      blobCache.ts                      ← In-memory cache (extended to check persistent first)

  public/locales/{de,en}/
    pwa.json                            ← All pwa.* keys (install/offline/update/download/settings)
```

---

## Gotchas + known problems

### Service worker updates and refresh behaviour

The SW only updates when the browser sees a new `sw.js` hash. With a normal `npm run build` the hash changes automatically on every build.

When testing locally: **if you want to update the SW**, you always need a production rebuild. A `Ctrl+R` alone loads the page from the old SW cache.

Trick for the dev loop: DevTools → Application → Service Workers → enable "Update on reload". Then every reload triggers an SW re-check.

### Offline start of the installed app (start_url)

The installed PWA always starts at `manifest.start_url` (`/`), which the proxy redirects to `/dashboard` for signed-in users. Both pages need their **own, long-lived** SW route (`isOfflineStartPage` in `src/lib/pwa/appPageMatchers.ts`, cache `scribomate-start-pages-v1`, NetworkFirst, 90 days). Without it they fall into Serwist's `defaultCache` route `others`, whose `ExpirationPlugin` drops entries after **24 h** — anyone who opened the app offline a day after the last online start landed on `offline-fallback.html` and could not reach their downloaded audiobooks (measured 2026-12-08 on the production build). The same applies to every other page that should survive offline: never rely on `defaultCache`. Guard: `tests/unit/pwa/appPageMatchers.test.ts` (reads `start_url` from the manifest).

### Cache API vs. HTTP cache

We use the Cache API (`caches.open(...)`) for our custom routes, **not** the normal browser HTTP cache. This has two consequences:
- HTTP `Cache-Control` headers are irrelevant for our routes (overridden by the SW)
- Browser DevTools → "Disable cache" has NO effect — the SW intercepts before that

### Supabase storage image caching (Mira Cards) — opaque response trap

Mira card images live in the private bucket `mira-cards-images` and are loaded via a
signed URL (24h TTL). The SW caches them via a **dedicated matcher**
(`isMiraCardStorageUrl`, cacheName `mira-cards-images-v2`, `statuses: [200]`).

**Why `crossOrigin="anonymous"` is mandatory:** An `<img>` loads no-cors by default
→ the SW sees every response as *opaque* (status 0), even a 400
"file missing". Formerly status 0 was cacheable (`statuses: [0, 200]`) and with
`ignoreSearch` (token stripped) a one-off failed load stayed in the cache **permanently**
→ the card showed the placeholder forever (bug 2026-07). Fix: Mira images
load with `crossOrigin="anonymous"` (Supabase delivers `ACAO: *`) → real status
visible → only `[200]` cached → errors never cached.

**Rule:** New card images ALWAYS go into the bucket first, then deploy the code. All
other storage assets (adventure music, export refs, CMS, voice) continue to run
through the broad matcher with `[0, 200]` — don't touch. Matcher logic + tests:
`src/lib/pwa/storageMatchers.ts`, `tests/unit/pwa/storageMatchers.test.ts`.

### IndexedDB schema versions

Currently two versions are registered (1 for `blob-meta` only, 2 with the additional `book-manifests`). If while testing you notice the DB is in a strange state: DevTools → Application → IndexedDB → delete `scribomate-offline`, restart.

### "Forgotten" downloads

If a download aborts mid-execution (e.g. tab close), the manifest is not saved yet — the rollback logic in the service unclaims all already persisted blobs. So nothing **should** get stuck. If it does: Settings → Offline books → Delete.

### iOS Safari has partial audio API support

Our engine uses two `<HTMLAudioElement>`s ping-pong for gapless playback. iOS has some quirks:
- `play()` needs a user gesture (otherwise rejected) — the click comes at the start, afterwards OK
- Lock screen controls via MediaSession have worked reliably since iOS 17

Before iOS 17, MediaSession showed only the metadata, not the skip actions.

---

## When something is broken

1. **DevTools → Application → Service Workers → "Unregister"** + Application → Clear Storage
2. Production build again: `npm run build && npm run start`
3. Hard reload `Ctrl+Shift+R`

If that does not help: probably a real bug. Logs are in DevTools → Console; cache contents under Application → Cache Storage / IndexedDB.
