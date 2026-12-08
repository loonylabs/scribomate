-- =============================================================================
-- SEED DATA: Configuration Tables
-- =============================================================================
-- This file contains essential configuration data needed for the app to work.
-- It is automatically executed after migrations during `supabase db reset`.
--
-- Tables seeded:
-- - bill_tier_configs: Pricing tiers (free, registered)
-- - cfg_models: AI model configurations and pricing
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. BILLING TIERS
-- -----------------------------------------------------------------------------
INSERT INTO "public"."bill_tier_configs" ("tier", "display_name", "monthly_price", "profit_margin", "monthly_credits_included", "allowed_providers", "created_at", "updated_at") VALUES
	('unregistered', 'Unregistered', 0.00, 0.00, 0, '{ollama}', NOW(), NOW()),
	('registered', 'Registered', 0.00, 0.00, 0, '{ollama}', NOW(), NOW())
ON CONFLICT (tier) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. AI MODEL CONFIGURATIONS
-- -----------------------------------------------------------------------------
-- Note: Active Vertex AI LLMs and Google TTS models are inserted by migrations.
-- This seed only contains legacy/reference models that may be needed for testing.
-- Uses ON CONFLICT (model_name) to avoid duplicates with migrations.
--
-- The columns `description`, `model_family` and `properties` are gone: all three
-- moved into the `display` JSONB (`description`, `modelFamily`, `badges`). The
-- stale column list made this INSERT fail outright, so no seed run got past it.
-- `reasoning` is not carried over — that lives in `capabilities.extendedThinking`.

INSERT INTO "public"."cfg_models" ("model_name", "provider", "active", "quality_score", "speed_score", "cost_score", "required_role", "created_at", "updated_at", "display", "model_type", "capabilities") VALUES
	-- ===========================================
	-- INACTIVE: Legacy LLM Models (kept for reference/history)
	-- ===========================================
	-- Requesty-routed models (deactivated - replaced by direct Vertex AI)
	('bedrock/claude-haiku-4-5@eu-central-1', 'requesty', false, 4, 3, 7, 'user', NOW(), NOW(), '{"badges": ["balanced"], "description": "Claude 4.5 Haiku via Bedrock (EU)", "modelFamily": "claude-haiku-4-5"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 1.0000, "outputPerMillion": 5.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}, "extendedThinking": true}'),
	('azure/gpt-5-mini@swedencentral', 'requesty', false, 3, 3, 9, 'user', NOW(), NOW(), '{"badges": ["fast", "budget"], "description": "GPT-5 Mini via Azure Sweden (EU)", "modelFamily": "gpt-5-mini"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 0.2500, "outputPerMillion": 2.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}'),
	('azure/gpt-5.1@swedencentral', 'requesty', false, 6, 3, 4, 'user', NOW(), NOW(), '{"badges": ["verbose"], "description": "GPT-5.1 via Azure Sweden (EU)", "modelFamily": "gpt-5.1"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 1.2500, "outputPerMillion": 10.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}'),
	('bedrock/claude-sonnet-4-5@eu-central-1', 'requesty', false, 7, 3, 2, 'user', NOW(), NOW(), '{"badges": ["verbose"], "description": "Claude 4.5 Sonnet via Bedrock (EU)", "modelFamily": "claude-sonnet-4-5"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 3.0000, "outputPerMillion": 15.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}, "extendedThinking": true}'),
	-- Direct API models (deactivated - no EU data residency)
	('claude-sonnet-4-5-20250902', 'anthropic', false, 9, 6, 3, 'user', NOW(), NOW(), '{"badges": ["verbose"], "description": "Claude 4.5 Sonnet - Best for most tasks", "modelFamily": "claude-sonnet-4-5"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 3.0000, "outputPerMillion": 15.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}, "extendedThinking": true}'),
	('claude-haiku-4-5-20251001', 'anthropic', false, 7, 8, 7, 'user', NOW(), NOW(), '{"badges": ["balanced"], "description": "Claude 4.5 Haiku - Fast and cost-effective", "modelFamily": "claude-haiku-4-5"}', 'llm', '{"tools": true, "pricing": {"inputPerMillion": 1.0000, "outputPerMillion": 5.0000}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}, "extendedThinking": true}')
	-- Note: gemini-2.5-pro is now an ACTIVE Vertex model (inserted by migration 20260127180000)
ON CONFLICT (model_name) DO UPDATE SET
	provider = EXCLUDED.provider,
	active = EXCLUDED.active,
	quality_score = EXCLUDED.quality_score,
	speed_score = EXCLUDED.speed_score,
	cost_score = EXCLUDED.cost_score,
	required_role = EXCLUDED.required_role,
	display = EXCLUDED.display,
	model_type = EXCLUDED.model_type,
	capabilities = EXCLUDED.capabilities;

-- =============================================================================
-- TEST DATA: User Account + Content for Development/Testing
-- =============================================================================
-- This section creates a test user with realistic data for local development.
-- Includes data with OLD timestamps for testing cleanup cron jobs.
--
-- Test User: demo@scribomate.test (Google OAuth)
-- UUID: de300000-0000-4000-a000-000000000001
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 5. TEST USER (auth.users)
-- -----------------------------------------------------------------------------
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, invited_at, confirmation_token, confirmation_sent_at, recovery_token, recovery_sent_at, email_change_token_new, email_change, email_change_sent_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at, phone, phone_confirmed_at, phone_change, phone_change_token, phone_change_sent_at, email_change_token_current, email_change_confirm_status, banned_until, reauthentication_token, reauthentication_sent_at, is_sso_user, deleted_at, is_anonymous)
VALUES ('00000000-0000-0000-0000-000000000000', 'de300000-0000-4000-a000-000000000001', 'authenticated', 'authenticated', 'demo@scribomate.test', NULL, NOW(), NULL, '', NULL, '', NULL, '', '', NULL, NOW(), '{"provider": "google", "providers": ["google"]}', '{"iss": "https://accounts.google.com", "sub": "100000000000000000001", "name": "Demo User", "email": "demo@scribomate.test", "picture": "https://lh3.googleusercontent.com/a/default", "full_name": "Demo User", "avatar_url": "https://lh3.googleusercontent.com/a/default", "provider_id": "100000000000000000001", "email_verified": true, "phone_verified": false}', NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. TEST USER PROFILE
-- -----------------------------------------------------------------------------
INSERT INTO public.user_profiles (id, tier, email, display_name, avatar_url, created_at, updated_at, role)
VALUES ('de300000-0000-4000-a000-000000000001', 'registered', 'demo@scribomate.test', 'Demo User', NULL, NOW(), NOW(), 'user')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 7. TEST WORLDS
-- -----------------------------------------------------------------------------
-- NOTE: Story Spark and Whiteboard books use on-demand world creation pattern.
-- World is only created when entering BookCreator (via useEnsureBookWorld hook).
-- No worlds to seed for test books - they will be created on-demand.

-- -----------------------------------------------------------------------------
-- 8. TEST ENTITIES
-- -----------------------------------------------------------------------------
-- NOTE: Story Spark books no longer create entities
-- All story metadata is stored in book_data.storySparkConfig instead
-- No entities to insert for now (Story Spark was the only source)

-- -----------------------------------------------------------------------------
-- 9. TEST BOOKS
-- -----------------------------------------------------------------------------
INSERT INTO public.cnt_books (id, user_id, title, book_data, ui_state, is_active, version, created_at, last_modified_at, world_id) VALUES
  -- Story Spark book #1: With illustration data (protagonist already generated)
  ('de300000-0000-4000-a0b1-000000000001', 'de300000-0000-4000-a000-000000000001', 'Ilja und der Kürbis, der weglief', '{"book": {"bookType": "childrens_book", "bookLanguage": "de", "creationMode": "story-spark", "storySparkConfig": {"heroTag": "everyday_hero", "moodTag": "funny", "settingTag": "castle", "generatedAt": "2026-01-23T07:52:08.112Z", "personalization": {"childAge": 5, "childName": "Ilja", "storyLength": "short"}, "variationContext": {"conflictType": "Mut in einer schwierigen Situation beweisen", "emotionalCore": "dass Zusammenarbeit stärker macht", "settingFlavor": "Spuren im Matsch", "temporalContext": "an einem verregneten Herbstmorgen", "narrativeOpening": "mit einer Frage, die beantwortet werden muss", "unexpectedElement": "der vermeintliche Dieb wollte nur spielen"}}}, "concept": {"title": "Ilja und der Kürbis, der weglief", "premise": "Am Morgen vor dem Erntefest ist Iljas Riesenkürbis aus dem Burggarten verschwunden. Eine Spur im Matsch führt sie zu einer verspielten Ziege, und gemeinsam bringen die beiden den Kürbis zurück.", "chapters": [{"index": 0, "title": "Der leere Platz im Beet", "outline": "Es regnet seit dem Frühstück. Ilja zieht ihre gelben Gummistiefel an und läuft in den Gemüsegarten hinter der Burg. Morgen ist Erntefest, und ihr Riesenkürbis soll den ersten Preis gewinnen. Doch im Beet ist nur noch ein runder, nasser Fleck. Kein Kürbis! Dafür führt eine breite Rollspur durch den Matsch, quer über den Kiesweg und den Hügel hinunter. Neben der Spur sind kleine, spitze Hufabdrücke. Ilja hockt sich hin und zählt sie. Vier, acht, zwölf. Sie nimmt ihre Schubkarre und folgt der Spur."}, {"index": 1, "title": "Mecker am Burggraben", "outline": "Am Fuß des Hügels liegt der Burggraben, und mitten im Schilf steckt der Kürbis. Auf ihm steht eine kleine weiße Ziege und meckert stolz. \"Määäh! Das ist mein Ball!\" ruft die Ziege. Sie heißt Mecker und gehört dem Burgkoch. Ilja stemmt die Hände in die Hüften. \"Das ist kein Ball, das ist mein Erntefest-Kürbis!\" Mecker lässt die Ohren hängen. Sie habe nur spielen wollen, weil alle anderen Tiere im Regen schlafen. Ilja versteht das gut. Allein im Regen ist es langweilig."}, {"index": 2, "title": "Hinauf mit der Schubkarre", "outline": "Der Kürbis ist so schwer, dass Ilja ihn allein nicht bewegen kann. Mecker hat eine Idee: Sie stemmt ihre Hörner von hinten gegen den Kürbis, während Ilja vorne zieht. Mit einem Ruck kullert er in die Schubkarre. Gemeinsam schieben sie ihn den matschigen Hügel hinauf, Schritt für Schritt. Oben angekommen schenkt Ilja der Ziege einen kleinen Zierkürbis aus dem Nachbarbeet. \"Der ist ein richtiger Ball\", sagt sie. Mecker kickt ihn quer über die Wiese, und Ilja rennt lachend hinterher. Der Regen hat aufgehört."}], "mainCharacter": {"name": "Ilja", "traits": ["entschlossen", "verständnisvoll", "fleißig"], "description": "Eine entschlossene Fünfjährige, die ihren Gemüsegarten liebt."}}, "illustration": {"sections": {}, "styleTags": ["cartoon", "bright-colors", "simple-shapes", "playful"], "protagonist": {"imageUrl": "http://127.0.0.1:54321/storage/v1/object/sign/exp-book-images/de300000-0000-4000-a000-000000000001/de300000-0000-4000-a0b1-000000000001/1769154790012.png", "description": "A young child with a friendly expression and casual clothes, standing confidently.", "generatedAt": "2026-01-23T07:53:10.289+00:00", "storagePath": "de300000-0000-4000-a000-000000000001/de300000-0000-4000-a0b1-000000000001/protagonist.png"}, "protagonistDescription": {"details": {"age": "Young child", "clothing": "Casual everyday clothes", "appearance": "Average build for their age, friendly face", "personality": "Friendly and curious expression", "distinctiveFeatures": "None specified"}, "fullDescription": "A young child with a friendly expression and casual clothes, standing confidently.", "shortDescription": "A friendly young child in casual clothes"}}}', '{}', false, 1, NOW(), NOW(), NULL),
  -- Story Spark book #2: Clean test story WITHOUT illustration data (for testing Export Studio flow)
  ('de300000-0000-4000-a0b1-000000000002', 'de300000-0000-4000-a000-000000000001', 'Bruno und das Geheimnis des Guck-Guck-Schlosses', '{"book":{"bookType":"childrens_book","bookLanguage":"de","creationMode":"story-spark","storySparkConfig":{"heroTag":"animal","moodTag":"funny","settingTag":"castle","generatedAt":"2026-01-23T08:47:02.803Z","personalization":{"childAge":6,"childName":"Bruno","storyLength":"short"},"variationContext":{"conflictType":"jemandem in Not helfen","emotionalCore":"dass Ehrlichkeit am Ende gewinnt","settingFlavor":"ein geheimer Raum","temporalContext":"an einem ganz besonderen Tag (Geburtstag, Feiertag)","narrativeOpening":"mit einer Frage, die beantwortet werden muss","unexpectedElement":"ein ungewöhnlicher Helfer taucht auf"}}},"concept":{"title":"Bruno und das Geheimnis des Guck-Guck-Schlosses","premise":"Am Frühlingsfest im magischen Guck-Guck-Schloss entdeckt der kleine Welpe Bruno ein trauriges Geräusch. Er muss einem neuen Freund helfen, sein verlorenes Lachen wiederzufinden, und entdeckt dabei, dass Ehrlichkeit über alles steht.","chapters":[{"index":0,"title":"Die lustige Schnüffeltour","outline":"Es ist ein sonniger Feiertag im Guck-Guck-Schloss! Welpe Bruno wedelt mit dem Schwanz. Überall duftet es nach Kuchen. Plötzlich hört Bruno ein leises Wimmern. Wer weint hier nur? Neugierig tappt Bruno durch bunte Gänge. Er sieht lustige Türme. Er sieht glitzernde Fenster. Hinter einer großen, roten Tür, die sich quietschend öffnet, findet Bruno eine kleine Maus. \"Hallo?\" wedelt Bruno. Die Maus schaut ihn traurig an. \"Ich habe mein Lachen verloren\", schluchzt sie. Bruno will sofort helfen! \"Keine Sorge, wir finden es!\" bellt Bruno fröhlich."},{"index":1,"title":"Das Versteck der verlorenen Laute","outline":"Bruno und die kleine Maus, die Pip heißt, suchen nun das verlorene Lachen. \"Wo kann Lachen sein?\" fragt Bruno. Pip zuckt mit den winzigen Schultern. Bruno schnuppert unter einem Teppich. \"Nur Staub hier!\" bellt er. Sie schauen hinter einem großen Spiegel. \"Nur Spiegelbilder!\" miaut Bruno. Da hören sie ein Kichern. Es kommt aus einem engen Gang! \"Da!\" piepst Pip aufgeregt. Der Gang ist dunkel und duftet nach Keksen. Bruno schiebt die Nase vor. \"Huch, was ist das?\" Vorne sitzt ein flauschiges Kaninchen mit großen Ohren. Es hält etwas Glitzerndes in den Pfoten und kichert leise. Es ist ein echtes Lachen, das aus seiner Hand hüpft!"},{"index":2,"title":"Das ehrlichste Geräusch der Welt","outline":"Das Kaninchen erschrickt, als Bruno und Pip auftauchen. Es versteckt das Lachen hinter seinem Rücken. \"Ich wollte es nur kurz ausleihen\", flüstert es. Bruno versteht. \"Das ist nicht nett\", wedelt er. \"Pip vermisst ihr Lachen sehr.\" Das Kaninchen schaut auf seine Pfoten. \"Es tut mir leid\", sagt es leise. \"Ich habe mich einsam gefühlt. Aber es ist nicht mein Lachen.\" Ganz langsam gibt das Kaninchen das Lachen zurück. Es hüpft freudig aus seiner Pfote zu Pip. Pip lacht laut und herzlich! \"Danke, Bruno! Danke, Kaninchen!\" Bruno stupst das Kaninchen lieb an. \"Zusammen lachen ist am schönsten\", bellt er. Das Kaninchen nickt und lächelt endlich ehrlich."}],"mainCharacter":{"name":"Bruno","traits":["verspielt","hilfsbereit","mutig","ein bisschen tollpatschig"],"description":"Ein neugieriger, kleiner Welpe mit wedelndem Schwanz und lustigen Schlappohren."}}}', '{}', false, 1, NOW(), NOW(), NULL),
  -- Whiteboard book - NO WORLD (on-demand pattern, created when entering BookCreator)
  ('de300000-0000-4000-a0b1-000000000003', 'de300000-0000-4000-a000-000000000001', 'Whiteboard Test Book', '{"book": {"bookType": "childrens_book", "language": "de", "creationMode": "whiteboard"}}', '{}', true, 1, NOW(), NOW(), NULL)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9a. TEST BOOK SECTIONS (Story Spark chapters)
-- -----------------------------------------------------------------------------
-- Chapters for "Ilja und der Kürbis, der weglief" (with illustration data)
-- Chapters for "Bruno und das Geheimnis des Guck-Guck-Schlosses" (clean test story)
INSERT INTO public.cnt_book_sections (id, book_id, section_order, name, description, beats, selected_beat, drafts, selected_draft, critique_categories, rewrite, summary, suggestions, pinned_items, current_step, status, word_count, created_at, updated_at) VALUES
  -- Ilja chapters (3 chapters)
  ('de300000-0000-4000-a0b2-000000000001', 'de300000-0000-4000-a0b1-000000000001', 0, 'Der leere Platz im Beet', 'Es regnet seit dem Frühstück. Ilja zieht ihre gelben Gummistiefel an und läuft in den Gemüsegarten hinter der Burg. Morgen ist Erntefest, und ihr Riesenkürbis soll den ersten Preis gewinnen. Doch im Beet ist nur noch ein runder, nasser Fleck. Kein Kürbis! Dafür führt eine breite Rollspur durch den Matsch, quer über den Kiesweg und den Hügel hinunter. Neben der Spur sind kleine, spitze Hufabdrücke. Ilja hockt sich hin und zählt sie. Vier, acht, zwölf. Sie nimmt ihre Schubkarre und folgt der Spur.', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-0","title":"Der leere Platz im Beet","content":"Der Regen tropft vom Dach. Ilja zieht ihre gelben Stiefel an. Ab in den Garten! Morgen ist Erntefest. Ihr Riesenkürbis soll gewinnen. Aber das Beet ist leer! Nur ein runder Fleck im Matsch. Eine breite Spur führt den Hügel hinunter. Daneben sind kleine Hufe. Ilja zählt sie. Vier, acht, zwölf! Sie holt ihre Schubkarre. Los geht die Suche.","approach":"story-spark-direct","generatedAt":"2026-01-23T07:52:08.286Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 63, NOW(), NOW()),
  ('de300000-0000-4000-a0b2-000000000002', 'de300000-0000-4000-a0b1-000000000001', 1, 'Mecker am Burggraben', 'Am Fuß des Hügels liegt der Burggraben, und mitten im Schilf steckt der Kürbis. Auf ihm steht eine kleine weiße Ziege und meckert stolz. "Määäh! Das ist mein Ball!" ruft die Ziege. Sie heißt Mecker und gehört dem Burgkoch. Ilja stemmt die Hände in die Hüften. "Das ist kein Ball, das ist mein Erntefest-Kürbis!" Mecker lässt die Ohren hängen. Sie habe nur spielen wollen, weil alle anderen Tiere im Regen schlafen. Ilja versteht das gut. Allein im Regen ist es langweilig.', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-1","title":"Mecker am Burggraben","content":"Unten am Graben liegt der Kürbis. Mitten im Schilf! Oben drauf steht eine kleine Ziege. \"Määäh! Mein Ball!\", meckert sie.\n\n\"Das ist kein Ball\", sagt Ilja. \"Das ist mein Kürbis für das Fest!\" Die Ziege heißt Mecker. Sie wohnt beim Burgkoch.\n\nMecker lässt die Ohren hängen. \"Alle schlafen im Regen\", sagt sie leise. \"Ich wollte nur spielen.\" Ilja nickt. Allein spielen ist doof. Das kennt sie.","approach":"story-spark-direct","generatedAt":"2026-01-23T07:52:08.286Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 72, NOW(), NOW()),
  ('de300000-0000-4000-a0b2-000000000003', 'de300000-0000-4000-a0b1-000000000001', 2, 'Hinauf mit der Schubkarre', 'Der Kürbis ist so schwer, dass Ilja ihn allein nicht bewegen kann. Mecker hat eine Idee: Sie stemmt ihre Hörner von hinten gegen den Kürbis, während Ilja vorne zieht. Mit einem Ruck kullert er in die Schubkarre. Gemeinsam schieben sie ihn den matschigen Hügel hinauf, Schritt für Schritt. Oben angekommen schenkt Ilja der Ziege einen kleinen Zierkürbis aus dem Nachbarbeet. "Der ist ein richtiger Ball", sagt sie. Mecker kickt ihn quer über die Wiese, und Ilja rennt lachend hinterher. Der Regen hat aufgehört.', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-2","title":"Hinauf mit der Schubkarre","content":"Der Kürbis ist sooo schwer. Ilja zieht. Nichts passiert. \"Ich helfe!\", meckert Mecker. Sie schiebt mit den Hörnern. Hau ruck! Der Kürbis plumpst in die Schubkarre. Jetzt den Hügel hinauf. Ilja schiebt vorne, Mecker drückt hinten. Oben ist es geschafft! Ilja holt einen kleinen Kürbis aus dem Beet. \"Hier, dein eigener Ball!\" Mecker kickt ihn weit weg. Ilja rennt lachend hinterher. Der Regen ist vorbei.","approach":"story-spark-direct","generatedAt":"2026-01-23T07:52:08.286Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 70, NOW(), NOW()),
  -- Bruno chapters (3 chapters)
  ('de300000-0000-4000-a0b2-000000000004', 'de300000-0000-4000-a0b1-000000000002', 0, 'Die lustige Schnüffeltour', 'Es ist ein sonniger Feiertag im Guck-Guck-Schloss! Welpe Bruno wedelt mit dem Schwanz. Überall duftet es nach Kuchen. Plötzlich hört Bruno ein leises Wimmern. Wer weint hier nur? Neugierig tappt Bruno durch bunte Gänge. Er sieht lustige Türme. Er sieht glitzernde Fenster. Hinter einer großen, roten Tür, die sich quietschend öffnet, findet Bruno eine kleine Maus. "Hallo?" wedelt Bruno. Die Maus schaut ihn traurig an. "Ich habe mein Lachen verloren", schluchzt sie. Bruno will sofort helfen! "Keine Sorge, wir finden es!" bellt Bruno fröhlich.', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-0","title":"Die lustige Schnüffeltour","content":"Ein sonniger Tag im Schloss! Welpe Bruno wedelt fröhlich. Sein Schwanz wippt hin und her. Überall duftet es süß nach Kuchen. Mmmh, lecker! Bruno spitzt die Ohren. Er hört ein leises Wimmern. *Wäh, wäh.* Wer weint hier nur? Bruno tappt neugierig los. Bunte Gänge, welch ein Spaß! Bruno sieht lustige Türme. Sie sehen aus wie Eis. Glitzernde Fenster, wow! Hinter einer großen, roten Tür öffnet sich quietschend. Bruno schnuppert. Drinnen sitzt eine kleine Maus. \"Hallo?\", bellt Bruno. Seine Ohren wackeln. Die Maus schaut traurig. \"Ich habe mein Lachen verloren\", schluchzt sie. Bruno will helfen. \"Keine Sorge, wir finden es!\", bellt Bruno laut. Sein Schwanz wedelt noch mehr.","approach":"story-spark-direct","generatedAt":"2026-01-23T08:47:02.863Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 107, NOW(), NOW()),
  ('de300000-0000-4000-a0b2-000000000005', 'de300000-0000-4000-a0b1-000000000002', 1, 'Das Versteck der verlorenen Laute', 'Bruno und die kleine Maus, die Pip heißt, suchen nun das verlorene Lachen. "Wo kann Lachen sein?" fragt Bruno. Pip zuckt mit den winzigen Schultern. Bruno schnuppert unter einem Teppich. "Nur Staub hier!" bellt er. Sie schauen hinter einem großen Spiegel. "Nur Spiegelbilder!" miaut Bruno. Da hören sie ein Kichern. Es kommt aus einem engen Gang! "Da!" piepst Pip aufgeregt. Der Gang ist dunkel und duftet nach Keksen. Bruno schiebt die Nase vor. "Huch, was ist das?" Vorne sitzt ein flauschiges Kaninchen mit großen Ohren. Es hält etwas Glitzerndes in den Pfoten und kichert leise. Es ist ein echtes Lachen, das aus seiner Hand hüpft!', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-1","title":"Das Versteck der verlorenen Laute","content":"Bruno und Pip suchen weiter. \"Wo kann Lachen sein?\", fragt Bruno. Pip zuckt. Winzige Schultern. Bruno schnuppert unterm Teppich. \"Nur Staub hier!\", bellt Bruno. Sie schauen hinter einen Spiegel. \"Nur Spiegelbilder!\", sagt Bruno traurig. Da hören sie ein Kichern. Es kommt aus einem engen Gang! \"Da!\", piepst Pip aufgeregt. Bruno spürt die dunkle Luft. Sie duftet nach Keksen. Süß und lecker! Bruno schiebt die Nase vor. \"Huch, was ist das?\", fragt Bruno. Vorne sitzt ein flauschiges Kaninchen. Große, lange Ohren! Es hält etwas Glitzerndes fest. Ein echtes Lachen hüpft daraus hervor!","approach":"story-spark-direct","generatedAt":"2026-01-23T08:47:02.863Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 91, NOW(), NOW()),
  ('de300000-0000-4000-a0b2-000000000006', 'de300000-0000-4000-a0b1-000000000002', 2, 'Das ehrlichste Geräusch der Welt', 'Das Kaninchen erschrickt, als Bruno und Pip auftauchen. Es versteckt das Lachen hinter seinem Rücken. "Ich wollte es nur kurz ausleihen", flüstert es. Bruno versteht. "Das ist nicht nett", wedelt er. "Pip vermisst ihr Lachen sehr." Das Kaninchen schaut auf seine Pfoten. "Es tut mir leid", sagt es leise. "Ich habe mich einsam gefühlt. Aber es ist nicht mein Lachen." Ganz langsam gibt das Kaninchen das Lachen zurück. Es hüpft freudig aus seiner Pfote zu Pip. Pip lacht laut und herzlich! "Danke, Bruno! Danke, Kaninchen!" Bruno stupst das Kaninchen lieb an. "Zusammen lachen ist am schönsten", bellt er. Das Kaninchen nickt und lächelt endlich ehrlich.', '[]'::jsonb, NULL, '[]'::jsonb, '{"id":"ss-draft-2","title":"Das ehrlichste Geräusch der Welt","content":"Das Kaninchen zuckt zusammen. Hopp! Es versteckt das Lachen hinter dem Rücken. \"Ich wollte es nur kurz\", flüstert es. Bruno wedelt mit dem Schwanz. \"Das ist gar nicht nett\", bellt Bruno. \"Pip vermisst ihr Lachen sehr.\" Das Kaninchen schaut auf seine Pfoten. \"Tut mir leid\", sagt es leise. \"Ich fühlte mich einsam.\" Ganz langsam gibt das Kaninchen das Lachen zurück. Das Lachen hüpft froh aus der Pfote zu Pip. Pip lacht laut, juchu! \"Danke, Bruno! Danke, Kaninchen!\" Bruno stupst das Kaninchen lieb an. \"Zusammen lachen ist toll!\", bellt Bruno. Das Kaninchen nickt und lächelt ehrlich. Alle sind froh im Schloss.","approach":"story-spark-direct","generatedAt":"2026-01-23T08:47:02.863Z"}'::jsonb, '[]'::jsonb, NULL, NULL, '{}'::jsonb, '{}'::jsonb, 'summary', 'finalized', 100, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9b. TEST BOOK ENTITIES (Entity-Book relationships)
-- -----------------------------------------------------------------------------
-- NOTE: Story Spark books no longer have entity links
-- Book-entity relationships are only used by full BookCreator flow
-- No book_entities to insert for Story Spark books

-- -----------------------------------------------------------------------------
-- 10. TEST QUOTA BALANCE
-- -----------------------------------------------------------------------------
-- Note: Quota balance is automatically created by trigger when user_profile is inserted.
-- We update it with test credits instead of inserting.
UPDATE public.bill_quota_balances
SET credits = 199135, updated_at = NOW()
WHERE user_id = 'de300000-0000-4000-a000-000000000001';

-- -----------------------------------------------------------------------------
-- 11. TEST TOS ACCEPTANCES (incl. OLD record for cleanup test)
-- -----------------------------------------------------------------------------
INSERT INTO public.aud_tos_acceptances (id, user_id, email_at_acceptance, tos_version, accepted_at, ip_address, user_agent, acceptance_method, created_at) VALUES
  -- Current ToS acceptance
  ('de300000-0000-4000-a0b3-000000000001', 'de300000-0000-4000-a000-000000000001', 'demo@scribomate.test', '2025-12-10', NOW(), '127.0.0.1', 'Mozilla/5.0 Test Browser', 'checkbox', NOW()),
  -- OLD ToS acceptance (7 months ago) - IP should be cleaned up by cleanup-gdpr-data
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'de300000-0000-4000-a000-000000000001', 'demo@scribomate.test', '2025-06-01', NOW() - INTERVAL '7 months', '192.168.1.100', 'Old Browser', 'checkbox', NOW() - INTERVAL '7 months')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 12. TEST CREDIT LEDGER (must be BEFORE purchases due to FK)
-- -----------------------------------------------------------------------------
INSERT INTO public.bill_credit_ledger (id, user_id, ledger_type, amount_change, balance_before, balance_after, reference_type, reference_id, reason, metadata, created_at) OVERRIDING SYSTEM VALUE VALUES
  (1, 'de300000-0000-4000-a000-000000000001', 'purchase', 200000, 0, 200000, NULL, NULL, 'purchase', '{}', NOW())
ON CONFLICT (id) DO NOTHING;

SELECT setval('public.bill_credit_ledger_id_seq', 1, true);

-- -----------------------------------------------------------------------------
-- 13. TEST CREDIT PURCHASES (incl. OLD record for cleanup test)
-- -----------------------------------------------------------------------------
INSERT INTO public.bill_credit_purchases (id, user_id, email_at_purchase, package_id, credits_purchased, price_cents, discount_percent, display_savings_percent, payment_reference, payment_status, ledger_id, withdrawal_consent_given, withdrawal_consent_timestamp, withdrawal_consent_text, ip_address, ip_retention_extended, created_at, updated_at) VALUES
  -- Current purchase
  ('de300000-0000-4000-a0b3-000000000002', 'de300000-0000-4000-a000-000000000001', 'demo@scribomate.test', 'starter', 200000, 499, 0.00, 0.00, 'TEST-ORDER-0001', 'completed', 1, true, NOW(), 'Ich stimme zu...', '127.0.0.1', false, NOW(), NOW()),
  -- OLD purchase (8 months ago) - IP should be cleaned up by cleanup-gdpr-data
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'de300000-0000-4000-a000-000000000001', 'demo@scribomate.test', 'starter', 100000, 299, 0.00, 0.00, 'OLD-001', 'completed', NULL, true, NOW() - INTERVAL '8 months', 'Ich stimme zu...', '10.0.0.50', false, NOW() - INTERVAL '8 months', NOW() - INTERVAL '8 months')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 14. TEST USAGE LOGS (incl. OLD records for cleanup test)
-- -----------------------------------------------------------------------------
INSERT INTO public.bill_usage_logs (id, user_id, book_id, provider, endpoint, operation_type, model_name, input_tokens, output_tokens, cost_dollars, credits_deducted, success, meta, ledger_id, created_at) VALUES
  -- Current usage log
  ('de300000-0000-4000-a0b3-000000000003', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000001', 'vertex_ai', '/api/story-spark', 'llm_call', 'gemini-3-flash', 888, 835, 0.002949, 295, true, '{}', NULL, NOW()),
  -- OLD usage logs (7 months ago) - should be DELETED by cleanup-gdpr-data
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000001', 'vertex_ai', '/api/old-endpoint', 'llm_call', 'gemini-old', 100, 50, 0.001, 10, true, '{}', NULL, NOW() - INTERVAL '7 months'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000001', 'vertex_ai', '/api/old-endpoint-2', 'llm_call', 'gemini-old', 200, 100, 0.002, 20, true, '{}', NULL, NOW() - INTERVAL '8 months')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 15. (removed) TEST STORY SPARK SESSION
-- -----------------------------------------------------------------------------
-- `sess_story_spark` was dropped with Story Spark itself (replaced by Mira
-- Cards, 2026-05-26). The INSERT stayed here until 2026-08-01 and aborted every
-- seed run at this point.
--
-- The two books it belonged to are kept: they are ordinary seeded books now,
-- and `creationMode: story-spark` in their book_data is history, not a
-- dependency.

-- -----------------------------------------------------------------------------
-- 16. TEST WHITEBOARD SESSION
-- -----------------------------------------------------------------------------
INSERT INTO public.sess_whiteboard (id, user_id, book_id, session_id, current_phase, is_complete, session_data, created_at, updated_at)
VALUES ('de300000-0000-4000-a0b3-000000000004', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000003', 'test-session-id', 'phase1', false, '{"entryStrategy":"dialog","readinessScore":0.20,"conversationHistory":[],"tagCloud":["Kinderbuch","Abenteuer"],"smartOptions":["Option 1","Option 2"],"extractedPrompts":null,"context":{},"decompositionTags":[],"messagesSinceTopicSwitch":0}', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 17. TEST EXPORT JOBS (incl. EXPIRED record for cleanup test)
-- -----------------------------------------------------------------------------
-- Note: Storage files are NOT seeded - they must be created manually or via export.
-- The cleanup job handles missing storage files gracefully (logs warning, continues).
INSERT INTO public.sys_jobs_export (id, user_id, book_id, section_id, export_type, status, file_size_bytes, error_message, expires_at, created_at, completed_at) VALUES
  -- Current export job (not expired)
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000001', NULL, 'pdf', 'COMPLETED', 12345, NULL, NOW() + INTERVAL '180 days', NOW(), NOW()),
  -- EXPIRED export job (yesterday) - should be DELETED by cleanup-exports
  ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'de300000-0000-4000-a000-000000000001', 'de300000-0000-4000-a0b1-000000000001', NULL, 'pdf', 'COMPLETED', 54321, NULL, NOW() - INTERVAL '1 day', NOW() - INTERVAL '181 days', NOW() - INTERVAL '181 days')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 18. TEST AUDIT/DELETION LOG (incl. OLD record for cleanup test)
-- -----------------------------------------------------------------------------
INSERT INTO public.aud_deletion_log (id, table_name, deletion_type, records_affected, deletion_reason, executed_at) VALUES
  -- Recent deletion log
  ('11111111-1111-1111-1111-111111111111', 'bill_usage_logs', 'automatic', 5, 'Retention policy test', NOW()),
  -- OLD deletion log (4 years ago) - should be DELETED by cleanup-gdpr-data (3 year retention)
  ('22222222-2222-2222-2222-222222222222', 'bill_usage_logs', 'automatic', 100, 'Old cleanup', NOW() - INTERVAL '4 years')
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- E2E TEST USERS: Password-based users for Playwright security tests
-- =============================================================================
-- Used by local E2E security tests (playwright.local.config.ts).
-- UUIDs are deterministic for stable cross-referencing in tests.
--
-- User 1: Admin    | e2e-admin@scribomate.test    | Test-Admin-2026!
-- User 2: Approved | e2e-approved@scribomate.test  | Test-Approved-2026!
-- User 3: Pending  | e2e-pending@scribomate.test   | Test-Pending-2026!
-- =============================================================================

-- -----------------------------------------------------------------------------
-- E2E-1. AUTH USERS (email/password auth)
-- -----------------------------------------------------------------------------
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  is_super_admin, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  is_sso_user, is_anonymous
) VALUES
  -- Admin
  ('00000000-0000-0000-0000-000000000000', 'e2e00000-0000-4000-a000-000000000001',
   'authenticated', 'authenticated', 'e2e-admin@scribomate.test',
   crypt('Test-Admin-2026!', gen_salt('bf')), NOW(),
   '{"provider": "email", "providers": ["email"]}'::jsonb,
   '{"name": "E2E Admin"}'::jsonb,
   NULL, NOW(), NOW(), '', '', '', '', false, false),
  -- Approved User
  ('00000000-0000-0000-0000-000000000000', 'e2e00000-0000-4000-a000-000000000002',
   'authenticated', 'authenticated', 'e2e-approved@scribomate.test',
   crypt('Test-Approved-2026!', gen_salt('bf')), NOW(),
   '{"provider": "email", "providers": ["email"]}'::jsonb,
   '{"name": "E2E Approved"}'::jsonb,
   NULL, NOW(), NOW(), '', '', '', '', false, false),
  -- Pending User
  ('00000000-0000-0000-0000-000000000000', 'e2e00000-0000-4000-a000-000000000003',
   'authenticated', 'authenticated', 'e2e-pending@scribomate.test',
   crypt('Test-Pending-2026!', gen_salt('bf')), NOW(),
   '{"provider": "email", "providers": ["email"]}'::jsonb,
   '{"name": "E2E Pending"}'::jsonb,
   NULL, NOW(), NOW(), '', '', '', '', false, false)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- E2E-2. AUTH IDENTITIES (required for email/password login)
-- -----------------------------------------------------------------------------
INSERT INTO auth.identities (
  id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
) VALUES
  (gen_random_uuid(), 'e2e00000-0000-4000-a000-000000000001',
   'e2e-admin@scribomate.test', 'email',
   '{"sub": "e2e00000-0000-4000-a000-000000000001", "email": "e2e-admin@scribomate.test"}'::jsonb,
   NOW(), NOW(), NOW()),
  (gen_random_uuid(), 'e2e00000-0000-4000-a000-000000000002',
   'e2e-approved@scribomate.test', 'email',
   '{"sub": "e2e00000-0000-4000-a000-000000000002", "email": "e2e-approved@scribomate.test"}'::jsonb,
   NOW(), NOW(), NOW()),
  (gen_random_uuid(), 'e2e00000-0000-4000-a000-000000000003',
   'e2e-pending@scribomate.test', 'email',
   '{"sub": "e2e00000-0000-4000-a000-000000000003", "email": "e2e-pending@scribomate.test"}'::jsonb,
   NOW(), NOW(), NOW())
ON CONFLICT (provider_id, provider) DO NOTHING;

-- -----------------------------------------------------------------------------
-- E2E-3. USER PROFILES (override trigger defaults for role/account_status)
-- -----------------------------------------------------------------------------
-- handle_new_user trigger creates profiles with defaults (role=user, account_status=pending).
-- We use DO UPDATE to set correct values for each test persona.
INSERT INTO public.user_profiles (id, tier, email, display_name, avatar_url, created_at, updated_at, role, account_status)
VALUES
  ('e2e00000-0000-4000-a000-000000000001', 'registered', 'e2e-admin@scribomate.test', 'E2E Admin', NULL, NOW(), NOW(), 'admin', 'approved'),
  ('e2e00000-0000-4000-a000-000000000002', 'registered', 'e2e-approved@scribomate.test', 'E2E Approved', NULL, NOW(), NOW(), 'user', 'approved'),
  ('e2e00000-0000-4000-a000-000000000003', 'registered', 'e2e-pending@scribomate.test', 'E2E Pending', NULL, NOW(), NOW(), 'user', 'pending')
ON CONFLICT (id) DO UPDATE SET
  role = EXCLUDED.role,
  account_status = EXCLUDED.account_status,
  display_name = EXCLUDED.display_name,
  tier = EXCLUDED.tier;

-- -----------------------------------------------------------------------------
-- E2E-4. QUOTA BALANCES (credits for test actions)
-- -----------------------------------------------------------------------------
-- Quota rows are auto-created by handle_new_profile trigger. Just update credits.
UPDATE public.bill_quota_balances
SET credits = 50000, updated_at = NOW()
WHERE user_id IN (
  'e2e00000-0000-4000-a000-000000000001',
  'e2e00000-0000-4000-a000-000000000002',
  'e2e00000-0000-4000-a000-000000000003'
);

-- -----------------------------------------------------------------------------
-- E2E-5. TEST BOOKS
-- -----------------------------------------------------------------------------
-- One book per user, for the cross-user RLS tests: each must be invisible and
-- undeletable to the other.
--
-- Both were seeded with `is_public`, `slug` and `seo_description` until
-- 2026-08-01. Those columns no longer exist on cnt_books — publishing moved to
-- the CMS tables (`cms_channel_books` carries the slug) — and the stale column
-- list made this INSERT fail, which took every book-dependent seed row with it.
INSERT INTO public.cnt_books (id, user_id, title, book_data, ui_state, is_active, version, created_at, last_modified_at, world_id)
VALUES
  ('e2e00000-0000-4000-b001-000000000001', 'e2e00000-0000-4000-a000-000000000001',
   'Admin Test Book',
   '{"book": {"bookType": "childrens_book", "bookLanguage": "en", "creationMode": "book-creator"}}'::jsonb,
   '{}'::jsonb, false, 1, NOW(), NOW(), NULL),
  ('e2e00000-0000-4000-b001-000000000002', 'e2e00000-0000-4000-a000-000000000002',
   'Approved User Test Book',
   '{"book": {"bookType": "childrens_book", "bookLanguage": "en", "creationMode": "book-creator"}}'::jsonb,
   '{}'::jsonb, false, 1, NOW(), NOW(), NULL)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- E2E-6. TEST BOOK SECTIONS (1 per book for cascade tests)
-- -----------------------------------------------------------------------------
INSERT INTO public.cnt_book_sections (id, book_id, section_order, name, description, current_step, status, word_count, created_at, updated_at)
VALUES
  ('e2e00000-0000-4000-c001-000000000001', 'e2e00000-0000-4000-b001-000000000001',
   0, 'Admin Test Chapter', 'A test chapter for the admin book.', 'summary', 'finalized', 50, NOW(), NOW()),
  ('e2e00000-0000-4000-c001-000000000002', 'e2e00000-0000-4000-b001-000000000002',
   0, 'Approved Test Chapter', 'A test chapter for the approved user book.', 'summary', 'finalized', 50, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;
