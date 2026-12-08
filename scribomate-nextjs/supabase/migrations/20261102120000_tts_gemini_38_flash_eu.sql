-- Single-voice TTS: gemini-3.1-flash-tts-preview -> gemini-3.8-flash-tts on the EU
-- multi-region. Decided 2026-11-02. Users narrate with Gemini 3.8 Flash-Lite TTS (premium tier,
-- required_role user); Gemini 3.8 Flash TTS is registered but admin-only and outside every tier.
-- Azure Dragon HD and Cartesia Sonic are deactivated (cfg_models rows are never deleted).
--
-- DEPLOY ORDER: the deployed app must run @loonylabs/tts-middleware >= 0.17.1 (0.17.0 works
-- but does not check the WAV format). Older middleware does not know the model, and its `eu`
-- location resolves to eu-aiplatform.googleapis.com, which Vertex rejects ("Invalid
-- hostname", measured 2026-11-02). Guard: tests/unit/tts/ttsMiddlewareVersionGuard.test.ts.
--
-- GAP: this migration retires 3.1 and activates 3.8 in one transaction, and
-- validateModelAccess / ModelConfigService only see active rows — so in either order
-- (database first, or app deploy first) TTS requests fail until both have landed (the build
-- takes up to ~25 min). Accepted on 2026-11-02 because the platform had no active audio
-- users at the time. Apply the migration and deploy the app back to back.
-- A zero-gap variant would insert 3.8 first and retire 3.1 in a second migration after
-- the deploy.
--
-- Region: Google's model page for gemini-3.8-flash-tts lists "ML processing:
-- Multiregional us, eu" (checked 2026-11-02); a call with location `eu` against
-- aiplatform.eu.rep.googleapis.com answered HTTP 200 the same day. The app pins
-- the location in code (GEMINI_TTS_REGION), not through VERTEX_AI_TTS_REGION.
--
-- Price (perCharacter, USD) = the list price Google charges from 2027-01-01,
-- i.e. WITHOUT the introductory discount (decision 2026-11-02). Google (Vertex
-- AI pricing page, checked 2026-11-02): Flash $18 / Flash-Lite $12 per 1M audio
-- output tokens, $1 per 1M text input tokens, from 2027-01-01 (until
-- 2026-12-31: $9 / $6, $0.50). Tokens per character MEASURED 2026-11-02 on three
-- German prose samples (943 characters, EU endpoint): audio 1.74 (Flash) and
-- 1.78 (Flash-Lite) tokens per character, text input 0.27 per character (incl.
-- the short style string). Flash:      1.74 * 18e-6 + 0.27 * 1e-6 = 0.0000316 -> 0.000032
--       Flash-Lite: 1.78 * 12e-6 + 0.27 * 1e-6 = 0.0000216 -> 0.000022
-- Small sample, German only; the earlier 3.1 value (0.00002 at $20 per 1M audio
-- tokens) assumed one token per character and was lower than this measurement.
-- quality/speed/cost scores below are heuristic, not measured.
--
-- capabilities.voices mirrors the OFFERED voices of GEMINI_VOICES (src/lib/voice/constants.ts;
-- gender classified by ear on 3.8, 2026-11-02) and defaultVoice mirrors DEFAULT_SINGLE_TTS_VOICE —
-- TTSSelectionContext reads both. Guard: tests/unit/voice/geminiVoiceCatalog.test.ts.
--
-- Routing: the wrapper sends the model name it is given (GEMINI_TTS_MODELS in
-- src/lib/voice/constants.ts), so Lite and Flash both work once their rows are active.
--
-- cfg_models lifecycle rule: the old row is deactivated, never deleted.

BEGIN;

-- 1. Retire 3.1 (frees the premium slot; the name stays for the usage history join).
UPDATE cfg_models
SET active = false, tier = NULL
WHERE model_name = 'gemini-3.1-flash-tts-preview';

-- 1b. Azure Dragon HD and Cartesia Sonic leave the admin picker (rows kept for the usage join).
UPDATE cfg_models
SET active = false, tier = NULL
WHERE model_name IN ('azure/dragon-hd', 'cartesia/sonic');

-- 2. Gemini 3.8 Flash TTS: admin-only (required_role admin, no tier).
INSERT INTO cfg_models (
  model_name, provider, model_type,
  quality_score, speed_score, cost_score,
  active, required_role, tier, capabilities, display
) VALUES (
  'gemini-3.8-flash-tts', 'gemini', 'tts',
  10, 8, 6,
  true, 'admin', NULL,
  '{
    "voices": [
      {"id": "Kore", "name": "Kore", "gender": "female", "character": "Firm"},
      {"id": "Leda", "name": "Leda", "gender": "female", "character": "Youthful"},
      {"id": "Aoede", "name": "Aoede", "gender": "female", "character": "Breezy"},
      {"id": "Callirrhoe", "name": "Callirrhoe", "gender": "female", "character": "Easy-going"},
      {"id": "Autonoe", "name": "Autonoe", "gender": "female", "character": "Bright"},
      {"id": "Despina", "name": "Despina", "gender": "female", "character": "Smooth"},
      {"id": "Erinome", "name": "Erinome", "gender": "female", "character": "Clear"},
      {"id": "Laomedeia", "name": "Laomedeia", "gender": "female", "character": "Upbeat"},
      {"id": "Achernar", "name": "Achernar", "gender": "female", "character": "Soft"},
      {"id": "Sulafat", "name": "Sulafat", "gender": "female", "character": "Warm"},
      {"id": "Charon", "name": "Charon", "gender": "male", "character": "Informative"},
      {"id": "Orus", "name": "Orus", "gender": "male", "character": "Firm"},
      {"id": "Enceladus", "name": "Enceladus", "gender": "male", "character": "Breathy"},
      {"id": "Iapetus", "name": "Iapetus", "gender": "male", "character": "Clear"},
      {"id": "Umbriel", "name": "Umbriel", "gender": "male", "character": "Easy-going"},
      {"id": "Algenib", "name": "Algenib", "gender": "male", "character": "Gravelly"},
      {"id": "Algieba", "name": "Algieba", "gender": "male", "character": "Smooth"},
      {"id": "Schedar", "name": "Schedar", "gender": "male", "character": "Even"},
      {"id": "Zubenelgenubi", "name": "Zubenelgenubi", "gender": "male", "character": "Casual"},
      {"id": "Sadachbia", "name": "Sadachbia", "gender": "male", "character": "Lively"},
      {"id": "Sadaltager", "name": "Sadaltager", "gender": "male", "character": "Knowledgeable"},
      {"id": "Alnilam", "name": "Alnilam", "gender": "male", "character": "Firm"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "Kore",
    "pricing": {"currency": "USD", "perCharacter": 0.000032},
    "geminiModel": "gemini-3.8-flash-tts",
    "region": "eu",
    "supportsAudioTags": true
  }'::jsonb,
  '{
    "badges": ["creative", "premium"],
    "actionName": "single-tts-gemini-3.8",
    "description": "Gemini 3.8 Flash TTS via Vertex AI (EU multi-region) - studio-quality narration, style direction, 130 languages",
    "displayName": "Gemini 3.8 Flash TTS",
    "modelFamily": "gemini-3.8-flash-tts"
  }'::jsonb
);

-- 3. Gemini 3.8 Flash-Lite TTS: the user-facing single-voice model (premium tier).
INSERT INTO cfg_models (
  model_name, provider, model_type,
  quality_score, speed_score, cost_score,
  active, required_role, tier, capabilities, display
) VALUES (
  'gemini-3.8-flash-lite-tts', 'gemini', 'tts',
  9, 9, 8,
  true, 'user', 'premium',
  '{
    "voices": [
      {"id": "Kore", "name": "Kore", "gender": "female", "character": "Firm"},
      {"id": "Leda", "name": "Leda", "gender": "female", "character": "Youthful"},
      {"id": "Aoede", "name": "Aoede", "gender": "female", "character": "Breezy"},
      {"id": "Callirrhoe", "name": "Callirrhoe", "gender": "female", "character": "Easy-going"},
      {"id": "Autonoe", "name": "Autonoe", "gender": "female", "character": "Bright"},
      {"id": "Despina", "name": "Despina", "gender": "female", "character": "Smooth"},
      {"id": "Erinome", "name": "Erinome", "gender": "female", "character": "Clear"},
      {"id": "Laomedeia", "name": "Laomedeia", "gender": "female", "character": "Upbeat"},
      {"id": "Achernar", "name": "Achernar", "gender": "female", "character": "Soft"},
      {"id": "Sulafat", "name": "Sulafat", "gender": "female", "character": "Warm"},
      {"id": "Charon", "name": "Charon", "gender": "male", "character": "Informative"},
      {"id": "Orus", "name": "Orus", "gender": "male", "character": "Firm"},
      {"id": "Enceladus", "name": "Enceladus", "gender": "male", "character": "Breathy"},
      {"id": "Iapetus", "name": "Iapetus", "gender": "male", "character": "Clear"},
      {"id": "Umbriel", "name": "Umbriel", "gender": "male", "character": "Easy-going"},
      {"id": "Algenib", "name": "Algenib", "gender": "male", "character": "Gravelly"},
      {"id": "Algieba", "name": "Algieba", "gender": "male", "character": "Smooth"},
      {"id": "Schedar", "name": "Schedar", "gender": "male", "character": "Even"},
      {"id": "Zubenelgenubi", "name": "Zubenelgenubi", "gender": "male", "character": "Casual"},
      {"id": "Sadachbia", "name": "Sadachbia", "gender": "male", "character": "Lively"},
      {"id": "Sadaltager", "name": "Sadaltager", "gender": "male", "character": "Knowledgeable"},
      {"id": "Alnilam", "name": "Alnilam", "gender": "male", "character": "Firm"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "Kore",
    "pricing": {"currency": "USD", "perCharacter": 0.000022},
    "geminiModel": "gemini-3.8-flash-lite-tts",
    "region": "eu",
    "supportsAudioTags": true
  }'::jsonb,
  '{
    "badges": ["budget", "creative"],
    "actionName": "single-tts-gemini-3.8-lite",
    "description": "Gemini 3.8 Flash-Lite TTS via Vertex AI (EU multi-region) - high-volume, low-latency single-voice narration",
    "displayName": "Gemini 3.8 Flash-Lite TTS",
    "modelFamily": "gemini-3.8-flash-lite-tts"
  }'::jsonb
);

-- 4. Fail loudly instead of leaving a half-applied state.
DO $$
DECLARE
  prem record;
  premium_count int;
BEGIN
  SELECT count(*) INTO premium_count
  FROM cfg_models WHERE model_type = 'tts' AND tier = 'premium' AND active = true;
  IF premium_count <> 1 THEN
    RAISE EXCEPTION 'expected exactly one active premium tts model, found %', premium_count;
  END IF;

  SELECT model_name, required_role, capabilities INTO prem
  FROM cfg_models WHERE model_type = 'tts' AND tier = 'premium' AND active = true;
  IF prem.model_name IS DISTINCT FROM 'gemini-3.8-flash-lite-tts' THEN
    RAISE EXCEPTION 'premium tts model is %, expected gemini-3.8-flash-lite-tts', prem.model_name;
  END IF;
  IF prem.required_role IS DISTINCT FROM 'user' THEN
    RAISE EXCEPTION 'gemini-3.8-flash-lite-tts required_role is %, expected user', prem.required_role;
  END IF;
  IF prem.capabilities->>'region' IS DISTINCT FROM 'eu' THEN
    RAISE EXCEPTION 'gemini-3.8-flash-lite-tts region is %, expected eu', prem.capabilities->>'region';
  END IF;
  IF (prem.capabilities->'pricing'->>'perCharacter')::numeric IS DISTINCT FROM 0.000022 THEN
    RAISE EXCEPTION 'gemini-3.8-flash-lite-tts perCharacter is %, expected 0.000022', prem.capabilities->'pricing'->>'perCharacter';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM cfg_models WHERE model_name = 'gemini-3.8-flash-tts' AND active AND required_role = 'admin' AND tier IS NULL) THEN
    RAISE EXCEPTION 'gemini-3.8-flash-tts must be active, admin-only and outside every tier';
  END IF;
  IF EXISTS (SELECT 1 FROM cfg_models WHERE model_name IN ('azure/dragon-hd', 'cartesia/sonic') AND active) THEN
    RAISE EXCEPTION 'azure/dragon-hd and cartesia/sonic must be inactive';
  END IF;
END $$;

COMMIT;
