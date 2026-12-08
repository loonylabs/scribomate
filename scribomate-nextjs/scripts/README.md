# Scripts

## Audio Mastering — Manual Tuning (AM01+)

`master-audio-test.ts` runs the audio-mastering pipeline against a local MP3
and writes the mastered output next to the input. Used during the post-AM01
tuning loop (listen → tweak `profiles.config.ts` → re-run).

```bash
cd scribomate-nextjs

# Default profile (tts-narration)
npx tsx scripts/master-audio-test.ts ./samples/section_42.mp3

# Multi-voice dialog profile (tighter LRA=7)
npx tsx scripts/master-audio-test.ts ./samples/dialog.mp3 tts-dialog

# User-upload profile (more aggressive denoise)
npx tsx scripts/master-audio-test.ts ./samples/voice-memo.mp3 user-upload
```

Output is written to `<input>_mastered.mp3` and the script prints input/output
LUFS, true peak, LRA, and duration so you can track tuning progress.

ffmpeg must be on `PATH` (already required by Whisper / Remotion / audioCutter).

## Voice Preview Workflow

Voice previews let users hear a short sample of each TTS voice before selecting it.

### Files

| File | Purpose |
|------|---------|
| `generate-voice-previews-v2.ts` | Generates one MP3 per Gemini voice and locale (DE/EN) with Gemini TTS via `@loonylabs/tts-middleware`; shared settings in `lib/voicePreviewShared.ts` |
| `upload-previews-to-supabase.ts` | Uploads the MP3s to a public Supabase bucket |

### Complete Workflow

```bash
cd scribomate-nextjs

# 1. Set Google Cloud credentials and project
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
export GOOGLE_CLOUD_PROJECT=<your-gcp-project>

# 2. Generate preview MP3s (default model: Flash-Lite; --model=flash for Flash)
npx tsx scripts/generate-voice-previews-v2.ts

# 3. Upload to Supabase
npx tsx scripts/upload-previews-to-supabase.ts --source-dir output/previews-v2
```

The generator skips files that already exist in `output/previews-v2`; run it with a
language (`de`/`en`) and a voice name to produce a single preview.

### Adding New Voices

Voices come from `GEMINI_VOICE_NAMES` in `src/lib/voice/constants.ts`. Add the voice there,
re-run the generator (it only creates the missing files) and upload the new MP3s.

### Storage

- **Bucket**: `tts-voice-previews` (public, no auth required)
- **URL Pattern**: `{SUPABASE_URL}/storage/v1/object/public/tts-voice-previews/{file}.mp3`

### Cost

Not re-measured for the current model; the generator synthesises one short sentence per
voice and locale, so a full run is small. Check your provider's current TTS pricing.
