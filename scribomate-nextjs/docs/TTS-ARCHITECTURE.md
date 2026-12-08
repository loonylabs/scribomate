# TTS Architecture

Two separate TTS pipelines:

- **Single-voice section audio → Gemini 3.8 Flash TTS** (Vertex AI, **EU multi-region
  `eu`**, all users; since 2026-11-02, before that Gemini 3.1 in `us-central1`/USA).
  Fallback if 3.8 stops answering: see "Emergency plan" below.
- **Multi-voice dialog → ElevenLabs v3** (`/v1/text-to-dialogue`, **admin-only, non-EU**).

They diverged on **2026-05-31** (previously both ran on Gemini). The split is by use
case, not by user preference: a section's narration audio is Gemini; the per-character
dialog render in the Multi-Voice editor is ElevenLabs.

**When to read this:** working on `ttsService`, `synthesizeDialog`, voice cast, dialog
parsing, voice previews, inline audio tags, or anything in `src/lib/voice/`.

---

## Single-voice section audio (Gemini 3.8)

`ttsService.synthesize()`, 1 speaker. The single-voice branch lives in
`ttsWrapper.service.ts` behind `isGeminiSingleVoice(modelName)` and routes to
`VERTEX_AI` with the bare Gemini voice name + `GEMINI_TTS_MODEL`
(`'gemini-3.8-flash-tts'`) + `GEMINI_TTS_REGION` (`'eu'`), both from
`@/lib/voice/constants`. Retired names (`RETIRED_GEMINI_TTS_MODELS`, i.e. 3.1) are
mapped to the current model by `canonicalTtsModel()` — in the two audio route schemas, in
the wrapper and when `TTSSelectionContext` loads saved selections (voice is kept).

**Request shape (Gemini 3.8, Google migration guide):** the style travels as
`speechMetadata.style` — a direction, *not* text in front of the transcript, which is
spoken verbatim. The wrapper passes `stylePrompt` (middleware ≥ 0.17.0 maps it) after
`normalizeGeminiStyle()` (drops the trailing colon of the old prefix-style presets).
`temperature` is **not** sent: 3.8 rejects it with `INVALID_ARGUMENT`. `languageCode`
(`de-DE`/`en-US`, `LANGUAGE_MAP`) is sent explicitly. Inline tags would be angle-bracket
(`<sigh>`, `<short pause>`); single-voice text carries none today.
**Narrator presets** (`stylePromptPresets.ts`, rewritten 2026-11-02 after a listening
comparison on Kore): gender-free delivery directions — Google's guide says not to put age,
gender or names in `speech_metadata.style` (the voice fixes them), so there is one list per
book type and locale for male and female voices. Recipe: mood + "wie eine professionelle …
Erzählstimme" + "jede Nuance der Szene perfekt interpretierend". The children's-book default
was the clear winner by ear ("interpretiert den Dialog emotionaler"); German is listened to
for that one preset only, the other German and all English texts follow the recipe untested,
and the recipe is confirmed on a female voice only. Books may still store a retired
gender-specific preset as `audioNarratorStylePrompt`; `resolveNarratorStylePrompt()` maps an
exact match (`legacyNarratorPresets.ts`, 40 texts) to its successor, custom text passes
through. Comparison tool: `scripts/compare-gemini-38-styles.ts` (output git-ignored).

Admin-only single-voice providers (Azure Dragon HD, Cartesia Sonic, ElevenLabs v3)
are exposed via `cfg_models.required_role='admin'` + the provider tab in
`TTSVoiceSelectorV2`; catalog in `src/lib/voice/adminProviderVoices.ts`.

### Region and model status (checked 2026-11-02)

- **EU:** Google's model page lists `gemini-3.8-flash-tts` / `-flash-lite-tts` with
  "ML processing: Multiregional us, eu". A call with location `eu` (host
  `aiplatform.eu.rep.googleapis.com`; `eu-aiplatform.googleapis.com` is invalid) answered
  HTTP 200 on 2026-11-02. The location is pinned in code (`GEMINI_TTS_REGION`), not via
  `VERTEX_AI_TTS_REGION` — the middleware default is `us-central1` and a missing env var
  would silently move processing to the USA. Guard: `ttsWrapper.service.test.ts`.
  Until 2026-11-02 this path ran Gemini 3.1 in `us-central1` (USA).
- Voice design / replication (custom voices) is `global` only — not usable under the EU-residency rule.
- **2 speakers per request** (measured 2026-11-02: 3 → `INVALID_ARGUMENT`) — the reason
  multi-voice dialog stays on ElevenLabs.
- **Price:** `cfg_models.capabilities.pricing.perCharacter` = Google's list price from
  **2027-01-01** (no introductory discount): Flash $18 / Flash-Lite $12 per 1M audio output
  tokens, $1 per 1M text input tokens; measured 1.74 / 1.78 audio tokens and 0.27 input
  tokens per character on German prose (3 samples, 943 characters) → 0.000032 / 0.000022.
  Until 2026-12-31 Google charges an introductory $9 / $6; the configured price uses the
  list price throughout.
- `gemini-3.8-flash-lite-tts` is registered in `cfg_models` but inactive, admin-only and
  outside every tier (prepared, not integrated).
- Needs `@loonylabs/tts-middleware >= 0.17.0` (guard: `ttsMiddlewareVersionGuard.test.ts`).
  Migration: `20261102120000_tts_gemini_38_flash_eu.sql`.

### Emergency plan: Gemini 2.5 TTS in the EU

For the case that 3.8 stops answering in the EU. (Written when the switch to 3.8 was not
yet possible; the steps name 3.1 / the old constants — adapt them to the 3.8 names.)
Kept minimal on purpose (decision 2026-10-15): no code is prepared, only the path is verified.

**Verified 2026-10-15:** one call with `gemini-2.5-flash-tts` (GA, EU regions
europe-west1/-west4/-north1/-central2/-southwest1) through the installed tts-middleware
0.16.1, voice `Kore`, with only `VERTEX_AI_TTS_REGION=europe-west4` set — 3.4 s, valid MP3
(4.0 s audio). Older generation than 3.1: expect plainer prosody; inline tags are
documented for 2.5 but were not listened to.

Switch:
1. `cfg_models`: deactivate `gemini-3.1-flash-tts-preview` (`active=false, tier=NULL`),
   insert `gemini-2.5-flash-tts` (provider `gemini`, `model_type='tts'`, tier `premium`,
   `capabilities.geminiModel='gemini-2.5-flash-tts'`). Pricing: Google lists 2.5 Flash TTS
   at half of 3.1 ($0.50 / $10 vs $1 / $20 per 1M text / audio tokens), so
   `perCharacter` 0.00001 — halved in proportion, not measured per character.
2. Code: `GEMINI_TTS_MODEL` in `src/lib/voice/constants.ts` and `headerTtsModel` in
   `src/lib/config/exports.config.ts`. `isGeminiSingleVoice()` compares the cfg_models
   row name with `GEMINI_TTS_MODEL` — both must change together, or the wrapper falls
   through to the Cloud TTS provider.
3. Railway: `VERTEX_AI_TTS_REGION=europe-west4` (with `--skip-deploys`, then deploy).
4. Update any privacy documentation that names the speech processing region.

---

## Multi-voice dialog (ElevenLabs v3)

Single API call per section via `ttsService` / `ElevenLabsProvider.synthesizeDialog()`
(`tts-middleware ≥ 0.16.1`) → ElevenLabs **Text to Dialogue** (`eleven_v3` only).
Service: `src/lib/services/tts/dialogTTS.service.ts`.

**Model constant:** `DIALOG_TTS_MODEL = 'elevenlabs/v3'` in `@/lib/voice/constants`
— it must equal the `cfg_models.model_name` (billing). The synthesis `model_id` passed
to the middleware is `'eleven_v3'`. Never hardcode either elsewhere.

**`buildDialogRequest` (the core mapping):**
- All turns across all segments are **flattened into one `segments:[{ turns }]`** call.
  ElevenLabs handles multi-speaker natively (≤10 voices) and chunks ≤2000 chars
  internally — so there is **no 2-speaker limit, no narrator isolation, no per-turn
  splitting, no alias sanitizing** (the Gemini workarounds are gone).
- `speakers[].voice` = ElevenLabs voice **id**.
- Turn text = `turn.ttsText` (preferred) ?? `prependTagsToText(text, suggestedTags)`.
- `providerOptions = { model_id: 'eleven_v3', language_code: <locale>, stability: 0.5 }`.
  ⚠️ `language_code` is **ISO-639-1** (`'de'`/`'en'`), NOT `'de-DE'`.
- Defensive net: a turn speaker missing from `speakers[]` is appended with a fallback
  voice (never crashes the whole dialog).

**No per-segment style prompts.** ElevenLabs ignores `stylePrompt`. Expressiveness comes
entirely from **inline audio tags** the parser embeds in each turn's `ttsText`.

### Inline audio tags (ElevenLabs v3)

Open, free-form vocabulary placed inline at natural positions (before/after the phrase),
English bracket form even in German text:

```
[whispers]  [softly]  [reassuringly]  [excited]  [sighs]  [short pause]  [laughs]  …
```

`INLINE_AUDIO_TAGS` in `@/lib/voice/constants` is a **curated reference list** (UI badge
palette + prompt examples); `InlineAudioTag` is an **open `string`** — v3 infers
contextually-appropriate variants beyond the catalog. Adopts ElevenLabs' enhancement
directives: tags are **additive and auditory-only** (no `[grinning]`/`[music]`/SFX), the
original words are never changed.

### Tag model — `ttsText` vs `text` (offset-safe)

Each `VoiceAssignmentTurn` keeps **two** text fields:
- `text` — **verbatim** section substring (`sectionText.slice(start,end) === text`). The
  editor's range model + the parse route's offset matching anchor on this.
- `ttsText` — the **enriched** rendering (verbatim text + inline tags + light emphasis),
  emitted by the parser. Synthesis prefers it; falls back to `prependTagsToText`.

This decoupling lets v3 mid-sentence tags + emphasis (caps/`…`/`!`/`?`) work without
breaking offsets. If `ttsText` ever drifts from `text`, only synthesis is affected
(cosmetic) — offset matching stays robust.

### Dialog parser (`parse-dialog`)

`ParseDialogUseCase` (`src/usecases/ai-usecases/voice/dialog-parser.usecase.ts`) does
**two jobs in one LLM call**: (A) speaker attribution + (B) ElevenLabs v3 audio-tag
enhancement (`ttsText` per turn). DE/EN system prompts in
`src/lib/ai/prompts/{de,en}/voice/dialog-parser.prompts.ts`. Strict roster enforcement
(`allowedSpeakers` → `UNKNOWN_SPEAKERS` 409) is unchanged. The route
(`/api/voice-assignments/parse/initiate`) offset-matches each verbatim `text`, carries
`ttsText` + `suggestedTags`, and persists via `rangesToAssignments`. **No style-prompt
expansion** (the whole `expandSegmentStyle` / voice-phrase / bridge-context layer is
gone).

### Voice casting

`cast-book-characters` (`src/usecases/ai-usecases/voice/cast-characters.usecase.ts`)
assigns **ElevenLabs voices**. The LLM picks a friendly catalog **name** (e.g. "Sarah");
the UseCase maps name → opaque ElevenLabs **id** and enforces the gender pool. Persisted
to `cnt_books.voice_config.adhocSpeakers[].voiceName` (= id).

- Catalog: `ELEVENLABS_VOICES` in `adminProviderVoices.ts` (+ `ELEVENLABS_VOICE_IDS`,
  `ELEVENLABS_NAME_TO_ID`, `ELEVENLABS_VOICE_BY_ID`, `DEFAULT_NARRATOR_VOICE_ID`).
  **Thin (7 voices, 4f/3m)** — expand via `tts-middleware/scripts/list-elevenlabs-voices.ts`
  before heavy use.
- `voicePool.ts` (`MALE_VOICES`/`FEMALE_VOICES`/`voicesForGender`/`isStrictGender`) derives
  from the ElevenLabs catalog.
- Voice type is provider-agnostic **`VoiceId = string`** (`src/lib/voice/types.ts`), not
  the closed Gemini union. `GeminiVoice`/`GEMINI_VOICES` remain reserved for single-voice.

### Voice cascade

`resolveSpeakerVoices()` in `@/lib/voice/cascadeResolver` (unchanged hierarchy):

```
Narrator → entity → book.adhocSpeakers → world → series → deterministic fallback
```

`pickUnusedVoice` fallback draws from `ELEVENLABS_VOICE_IDS`.

### Editor UI

`MultiVoiceEditorCore` + `VoiceRangeSidebar` (admin-only gate in `ChapterDetail.tsx`
unchanged). Range detail exposes **speaker re-assignment + audio-tag toggles** only — the
style-prompt textarea, section-style, narrator-style dialog, and the "🪄 Vorschläge"
3-stance variants are **removed**. `SpeakerVoiceRow` picks from the ElevenLabs catalog via
an inline `<select>` (no preview MP3 — ElevenLabs voices have none in our bucket).

### Hard limits / preflight

`validateAssignments()` (`@/lib/voice/preflightValidator`) still caps ≤2 speakers per
segment + byte budgets. `rangesToAssignments` keeps segments within those bounds, so the
preflight does not false-fail; the limits are vestigial for ElevenLabs (the middleware
chunks ≤2000 chars and has a 10-voice cap). Relaxing them is optional follow-up.

### Source markers

`SectionTranslationTTS.source`: `'dialog-v2'` (multi-voice, now ElevenLabs) ·
`'single-v2-gemini-3.1'` (single-voice Gemini) · *absent* (legacy).

### Credit actions / billing

| Action | Purpose | Billing |
|---|---|---|
| `dialog-tts-elevenlabs` | Multi-voice synthesis | Character-based (`elevenlabs/v3` `perCharacter`, provider `elevenlabs`) |
| `single-tts-gemini-3.8` | Single-voice section audio | Character-based (Gemini) |
| `parse-dialog` | LLM dialog parser + tag enhancement | LLM-call |

ElevenLabs v3 is ~$300/1M chars (≫ Gemini) and **non-EU below Enterprise** — hence
admin-only (cfg_models badge `non-eu`).

---

## Voice catalog (single-voice Gemini)

**Code is the source of truth: `GEMINI_VOICES` in `@/lib/voice/constants`** (29 voices).
`cfg_models.capabilities.voices` is legacy playback metadata only. Voice IDs are bare
names (`'Aoede'`). `UNSTABLE_FALLBACK_VOICES` is an (empty) extension point.

## Voice previews (Gemini single-voice)

Naming `{lang}-Gemini31-{Voice}.mp3` via `voicePreviewKey()`; playback via
`useVoicePreview()`. ElevenLabs catalog voices have no preview MP3s.

## Selector UI

`TTSVoiceSelectorV2` — single-voice Gemini picker (gender tabs + preview) + the admin
provider tab. The multi-voice cast roster uses `SpeakerVoiceRow`'s ElevenLabs `<select>`.

---

## Empirical debugging scripts

In the `scripts/` folder of the `@loonylabs/tts-middleware` repository:

| Script | Purpose |
|---|---|
| `manual-test-elevenlabs-dialog.ts` | ElevenLabs Text-to-Dialogue multi-speaker benchmark |
| `manual-test-elevenlabs.ts` | ElevenLabs single-voice |
| `list-elevenlabs-voices.ts` | List voice ids + labels (catalog expansion) |
| `manual-test-gemini-dialog*.ts` | Legacy Gemini dialog references (pre-migration) |
