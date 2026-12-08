-- =============================================================================
-- DEMO CONTENT: one finished book for a fresh local database
-- =============================================================================
-- Loaded after seed.sql (config.toml, [db.seed] sql_paths), so a fresh
-- `npx supabase start` / `npx supabase db reset` shows a real book instead of
-- an empty library.
--
-- Owner: e2e-approved@scribomate.test (e2e00000-0000-4000-a000-000000000002),
-- created in seed.sql. Sign in as that user to see the book.
--
-- Book: "The Monocle in the Mud" (English, 5 chapters, ~1,800 words).
-- Characters: Quentin (a fox), Grizzletight (a badger), Pipistrelle (a magpie)
-- and Quentin's Conscience (the narrator voice). Written by the app's agent
-- pipeline from a one-line concept; the brainstorm in sess_whiteboard is the
-- pipeline's AI-to-AI dialogue. All names are invented; no personal data.
--
-- Rows: cnt_worlds 1, cnt_books 1, cnt_entities 4, cnt_book_entities 4,
-- cnt_book_sections 5, sess_whiteboard 1.
--
-- Not included: illustrations, covers, audio, adventures, export jobs. Those
-- live in external storage that a clone does not have. The book shows the
-- CSS cover; /listen shows its "generate chapter 1" empty state.
--
-- The whiteboard session is load-bearing: its entryStrategy routes the book
-- from the dashboard to /whiteboard/conversation (story view). Without it the
-- click lands on /mode-type-selection, whose buttons overwrite bookType and
-- creationMode.
--
-- IDs are fixed (prefix de300000-0000-4000-), every INSERT is
-- ON CONFLICT DO NOTHING: running the file again changes nothing.
-- Timestamps are fixed literals, with one exception: inserting the session
-- fires touch_book_from_whiteboard, which sets cnt_books.last_modified_at to
-- the seed time. That makes this book the most recent one, i.e. the dashboard
-- hero for the approved test user.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. WORLD
-- -----------------------------------------------------------------------------
INSERT INTO public.cnt_worlds (
  id, user_id, name, description, default_genre, default_tone, cover_image_url,
  tags, world_data, voice_config, created_at, updated_at
) VALUES (
  'de300000-0000-4000-a0d1-000000000001', 'e2e00000-0000-4000-a000-000000000002',
  'The Monocle in the Mud''s World', NULL, NULL::jsonb, NULL, NULL,
  '{}'::text[], '{}'::jsonb, NULL::jsonb, '2026-07-07 16:23:54.569875+00', '2026-07-07 16:23:54.569875+00'
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. BOOK
-- -----------------------------------------------------------------------------
INSERT INTO public.cnt_books (
  id, user_id, title, status, is_active, version, sort_order, tags, device_id,
  world_id, series_id, ui_state, translations, voice_config, created_at, last_modified_at,
  book_data
) VALUES (
  'de300000-0000-4000-b0d1-000000000001', 'e2e00000-0000-4000-a000-000000000002', 'The Monocle in the Mud', 'in_progress', false, 2, 0, '{}'::text[], NULL,
  'de300000-0000-4000-a0d1-000000000001', NULL, '{}'::jsonb, '{}'::jsonb, NULL::jsonb, '2026-07-07 16:20:00.234679+00', '2026-07-07 16:25:34.701622+00',
  $json${
    "book": {
        "bookType": "novel",
        "language": "en",
        "creationMode": "whiteboard-story",
        "audioNarratorVoice": "Leda",
        "whiteboardStoryConfig": {
            "concept": {
                "plot": {
                    "premise": "Quentin, an extraordinarily sophisticated and posh fox, is determined to attend the prestigious Great Forest Solstice Social. To fit his grand standards, he must find a group of refined friends in a muddy, chaotic forest, only to discover that true connection is far messier than he ever anticipated.",
                    "keyMoments": [
                        "Quentin polishes his pristine silver tray in his spotless den, lamenting the lack of polite society in the woods.",
                        "Quentin attempts to invite a grumpy badger to an elegant afternoon tea, which ends with the badger snoring.",
                        "Quentin tries to instruct chaotic local squirrels in the art of dancing a proper, dignified minuet.",
                        "Quentin attempts to iron a giant pile of damp, messy autumn leaves to tidy up the forest floor.",
                        "A mischievous magpie swoops down and steals Quentin's beloved silver polish mid-conversation.",
                        "A sudden forest mud-slide threatens Quentin's belongings, and the grumpy badger jumps in to save his cherished silver tray.",
                        "Quentin arrives at the Great Forest Solstice Social, only to discover it is actually a loud, wild swamp rave.",
                        "Quentin slips and falls face-first into a giant mud puddle while attempting a formal waltz.",
                        "The badger and magpie join Quentin in the mud, turning his fall into a chaotic, joyous, puddle-wrestling dance.",
                        "Quentin deliberately sets aside his muddy monocle, realizing he is finally having the time of his life."
                    ]
                },
                "genre": {
                    "name": "Children's Humorous Fiction",
                    "description": "An engaging, funny, and heartwarming narrative for younger readers. It features anthropomorphic animal characters, witty wordplay, situational comedy, and an underlying message of friendship and self-acceptance."
                },
                "title": "The Monocle in the Mud",
                "setting": {
                    "name": "The Thistlewood Gutter",
                    "atmosphere": "Bustling, humid, noisy, and delightfully unpolished.",
                    "description": "A dense, wet woodland where giant fern leaves drip with dew, pathways are permanently slicked with thick clay, and ancient, gnarled roots trip up anyone trying to walk with dignity. It is a bustling, chaotic ecosystem that is unapologetically wild, noisy, and damp.",
                    "visualAesthetic": "A vibrant, moss-laden wetland forest bursting with earthy tones, squelching mud puddles, overgrown brambles, and glowing bioluminescent fungi that light up the damp forest floor."
                },
                "sections": [
                    {
                        "index": 1,
                        "title": "A Very Polished Problem",
                        "outline": "Quentin spends his morning meticulously polishing his beloved silver tray in his spotless den, ignoring the muddy wilderness outside. He receives a golden leaf invitation to the Great Forest Solstice Social and realizes, with horror, that he has no refined peers to accompany him. Determined to curate a proper high-society inner circle, he decides to venture into the Thistlewood Gutter to recruit his neighbors."
                    },
                    {
                        "index": 2,
                        "title": "Etiquette in the Mud",
                        "outline": "Quentin sets up an exquisite outdoor tea station, hoping to charm Grizzletight the badger, but the grumpy beast promptly falls asleep and snores. His afternoon worsens when Pipistrelle the magpie swoops down, steals his jar of silver polish, and flies off cackling. Desperate to find decorum, Quentin tries to iron a messy pile of damp leaves, only to be thoroughly ridiculed by a passing patrol of wild squirrels."
                    },
                    {
                        "index": 3,
                        "title": "The Lessons of the Minuet",
                        "outline": "Quentin attempts to teach the hyperactive squirrels how to dance a proper court minuet, which quickly descends into a chaotic acorn-throwing fight. Pipistrelle returns to harass him, dangling his monocle just out of reach while Grizzletight watches with weary amusement. Despite the absolute disaster, Quentin refuses to give up his quest for elegance, stubbornly planning a rehearsal dinner that nobody wants to attend."
                    },
                    {
                        "index": 4,
                        "title": "The Gravity of Mud",
                        "outline": "A sudden rainstorm triggers a squelching mud-slide down the slope of the Gutter, threatening to sweep Quentin's prized silver tray into the swamp forever. To Quentin's shock, Grizzletight dives headfirst into the muck to save the tray, demonstrating a fierce, wordless loyalty. Quentin is deeply moved, beginning to realize that true friendship is found in actions rather than immaculate table manners."
                    },
                    {
                        "index": 5,
                        "title": "The Squelch of the Solstice",
                        "outline": "Quentin arrives at the Great Forest Solstice Social, only to discover it is a chaotic swamp rave lit by glowing moss. When he slips on a wet root and plunges face-first into a giant mud puddle, Grizzletight and Pipistrelle leap in alongside him to help. Transforming his fall into a wild, puddle-wrestling dance, Quentin willingly tosses aside his monocle and joins the muddy celebration, finding true belonging at last."
                    }
                ],
                "narrativeStyle": {
                    "tone": "Warm and satirical with a playful, ironic undercurrent.",
                    "tense": "Past tense throughout.",
                    "perspective": "Third-person omniscient.",
                    "linguisticStyle": "A playful contrast between Quentin's elevated, flowery speech and the narrator's witty, modern-winking observations.",
                    "temporalStructure": "Strictly chronological, ticking down the days to the Solstice Social.",
                    "narrativeTechnique": "Linear chronological with comedic dramatic irony, highlighting the gap between Quentin's posh assumptions and the raw, messy reality of the forest.",
                    "sentenceComplexity": "Varied, shifting between Quentin's long, overly formal sentences and short, punchy comedic observations from the narrator."
                },
                "writingGuidance": {
                    "avoidances": "Avoid high-society cliches that paint the locals as malicious; they are messy and wild but never cruel. Avoid moralizing lectures about being clean; keep the lessons focused on the joy of sharing experiences. Avoid graphic animal realism.",
                    "descriptionDensity": "Atmospherically dense during setting transitions, but predominantly driven by dialogue and physical comedy in key interaction scenes."
                }
            },
            "generatedAt": "2026-07-07T16:23:54.201Z",
            "sectionCount": 5,
            "sectionDensity": "compact",
            "sourceSessionId": "agent-de300000-0000-4000-b0d1-000000000001",
            "conversationRounds": 8
        }
    },
    "_meta": {
        "version": "3.0",
        "saveTime": "2026-07-07T16:23:54.317Z",
        "saveCount": 2,
        "currentMode": "book"
    },
    "_agent": {
        "concept": "a fox is sitting in the wood and need some friends. it should be a comedy",
        "generated": true
    }
}$json$::jsonb
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. CHARACTERS (cnt_entities, world-scoped)
-- -----------------------------------------------------------------------------
INSERT INTO public.cnt_entities (
  id, user_id, world_id, entity_type, name,
  description,
  tags, display_order, is_template, created_at, updated_at,
  data
) VALUES
  ('de300000-0000-4000-a0d2-000000000001', 'e2e00000-0000-4000-a000-000000000002', 'de300000-0000-4000-a0d1-000000000001', 'character', 'Quentin',
   'An incredibly sophisticated, high-society fox who values etiquette, cleanliness, and intellectual conversation above all else, often struggling to maintain his composure amidst the chaos of the forest.',
   '{}'::text[], 0, false, '2026-07-07 16:23:57.170435+00', '2026-07-07 16:23:57.170435+00',
   $json${
    "age": "adult",
    "role": "Protagonist",
    "gender": "male",
    "persona": {
        "traits": [
            "Sophisticated",
            "Prissy",
            "Well-meaning",
            "Fastidious"
        ],
        "updatedAt": "2026-07-07T16:23:57.124Z",
        "sourceUseCase": "extract-character-persona",
        "speakingStyle": "Articulate, refined, and overly formal."
    },
    "species": "fox",
    "isProtagonist": true
}$json$::jsonb),
  ('de300000-0000-4000-a0d2-000000000002', 'e2e00000-0000-4000-a000-000000000002', 'de300000-0000-4000-a0d1-000000000001', 'character', 'Quentin''s Conscience',
   'An unseen, omniscient storyteller who deeply appreciates Quentin''s sweetness but cannot help but laugh at his absurdity.',
   '{}'::text[], 0, false, '2026-07-07 16:23:57.354653+00', '2026-07-07 16:23:57.354653+00',
   $json${
    "age": "unknown",
    "role": "Narrative Voice",
    "gender": "unknown",
    "persona": {
        "traits": [
            "Witty",
            "Wry",
            "Warm",
            "Teasing"
        ],
        "updatedAt": "2026-07-07T16:23:57.310Z",
        "sourceUseCase": "extract-character-persona",
        "speakingStyle": "Amused, observant, and conversational."
    },
    "species": "none",
    "isProtagonist": false
}$json$::jsonb),
  ('de300000-0000-4000-a0d2-000000000003', 'e2e00000-0000-4000-a000-000000000002', 'de300000-0000-4000-a0d1-000000000001', 'character', 'Grizzletight',
   'A gruff, mud-loving old badger who values quiet, hard work, and direct action over fancy words, serving as a grounded anchor to Quentin''s idealism.',
   '{}'::text[], 0, false, '2026-07-07 16:23:57.618338+00', '2026-07-07 16:23:57.618338+00',
   $json${
    "age": "elder",
    "role": "The Straight-Man and Unlikely Savior",
    "gender": "male",
    "persona": {
        "traits": [
            "Grumpy",
            "Loyal",
            "No-nonsense",
            "Kindhearted"
        ],
        "updatedAt": "2026-07-07T16:23:57.468Z",
        "sourceUseCase": "extract-character-persona",
        "speakingStyle": "Low, gravelly, and brief."
    },
    "species": "badger",
    "isProtagonist": false
}$json$::jsonb),
  ('de300000-0000-4000-a0d2-000000000004', 'e2e00000-0000-4000-a000-000000000002', 'de300000-0000-4000-a0d1-000000000001', 'character', 'Pipistrelle',
   'A hyperactive, highly distractible magpie who is utterly obsessed with anything that sparkles, shines, or makes a clinking noise, constantly disrupting Quentin''s attempts at order.',
   '{}'::text[], 0, false, '2026-07-07 16:23:57.809149+00', '2026-07-07 16:23:57.809149+00',
   $json${
    "age": "young",
    "role": "The Chaotic Foil",
    "gender": "female",
    "persona": {
        "traits": [
            "Mischievous",
            "Exuberant",
            "Obsessive",
            "Erratic"
        ],
        "updatedAt": "2026-07-07T16:23:57.764Z",
        "sourceUseCase": "extract-character-persona",
        "speakingStyle": "Rapid, shrill, and unpredictable."
    },
    "species": "magpie",
    "isProtagonist": false
}$json$::jsonb)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. BOOK <-> CHARACTER LINKS (cnt_book_entities)
-- -----------------------------------------------------------------------------
-- role 'protagonist' is what the dashboard hero reads as the main character.
INSERT INTO public.cnt_book_entities (
  id, book_id, entity_id, role, overrides, variants, notes, display_order, created_at
) VALUES
  ('de300000-0000-4000-a0d3-000000000001', 'de300000-0000-4000-b0d1-000000000001', 'de300000-0000-4000-a0d2-000000000001', 'protagonist', '{}'::jsonb, '[]'::jsonb, NULL, 0, '2026-07-07 16:23:57.291846+00'),
  ('de300000-0000-4000-a0d3-000000000002', 'de300000-0000-4000-b0d1-000000000001', 'de300000-0000-4000-a0d2-000000000002', 'Narrative Voice', '{}'::jsonb, '[]'::jsonb, NULL, 1, '2026-07-07 16:23:57.45222+00'),
  ('de300000-0000-4000-a0d3-000000000003', 'de300000-0000-4000-b0d1-000000000001', 'de300000-0000-4000-a0d2-000000000003', 'The Straight-Man and Unlikely Savior', '{}'::jsonb, '[]'::jsonb, NULL, 2, '2026-07-07 16:23:57.749565+00'),
  ('de300000-0000-4000-a0d3-000000000004', 'de300000-0000-4000-b0d1-000000000001', 'de300000-0000-4000-a0d2-000000000004', 'The Chaotic Foil', '{}'::jsonb, '[]'::jsonb, NULL, 3, '2026-07-07 16:23:57.885907+00')
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. CHAPTERS (cnt_book_sections)
-- -----------------------------------------------------------------------------
-- The text lives in selected_draft.content (paragraphs separated by a blank
-- line). word_count is not maintained by a trigger; the dashboard sums it.
-- No translations: translations.<lang>.ttsAudio would point at audio files.
-- The editor columns (beats, drafts, ...) are NULL, as the agent pipeline
-- leaves them, not the column defaults.
-- replace(..., E'\r', ''): with core.autocrlf=true git checks this file out
-- with CRLF, which would put a \r into every line of the dollar-quoted text.
INSERT INTO public.cnt_book_sections (
  id, book_id, section_order, name,
  description,
  status, current_step, word_count, created_at, updated_at,
  beats, drafts, critique_categories, suggestions, pinned_items,
  selected_draft
) VALUES
  ('de300000-0000-4000-b0d2-000000000001', 'de300000-0000-4000-b0d1-000000000001', 0, 'A Very Polished Problem',
   'Quentin spends his morning meticulously polishing his beloved silver tray in his spotless den, ignoring the muddy wilderness outside. He receives a golden leaf invitation to the Great Forest Solstice Social and realizes, with horror, that he has no refined peers to accompany him. Determined to curate a proper high-society inner circle, he decides to venture into the Thistlewood Gutter to recruit his neighbors.',
   'finalized', 'summary', 341, '2026-07-07 16:24:15.777578+00', '2026-07-07 16:24:15.777578+00',
   NULL, NULL, NULL, NULL, NULL,
   jsonb_build_object(
     'id', 'ws-draft-0', 'title', 'A Very Polished Problem', 'approach', 'whiteboard-story-direct', 'generatedAt', '2026-07-07T16:24:15.746Z',
     'content', replace($txt$Inside the impeccably clean hollow of his den, Quentin the fox hummed a soft, melodic tune while working a chamois cloth over his prized silver tray. Every flicker of morning light that dared to creep through the entrance was captured and mirrored by the polished metal, reflecting a home that was far too tidy for a place as damp as the Thistlewood Gutter. Quentin sighed, his whiskers twitching with a mixture of pride and profound solitude.

"Another streak, another day of unparalleled refinement," he murmured to the empty room, buffing a stubborn smudge until the surface glowed like moonlight on a still pond. "One simply cannot host a dinner without a surface that encourages self-reflection, can one?"

He carefully set the tray upon a velvet-lined stump, only to have his routine interrupted by a sharp fluttering at his door. A golden leaf, crisp and embossed with elegant, swirling calligraphy, drifted onto his mahogany floor. Quentin leaned down, his monocle held firmly in place by a sophisticated arch of his brow, and read the invitation to the Great Forest Solstice Social aloud.

"The Solstice Social! A night of poise, orchestral chirping, and—oh dear heavens," he gasped, clutching his chest. "It specifically requests a party of three for the opening waltz. A party!"

Quentin looked at the dark, dripping walls of his den, then out into the chaotic, vine-choked expanse of the forest. The Thistlewood Gutter was a land of mud, unkempt fur, and creatures who lacked the basic sense to wipe their paws before entering a conversation. He paced the small perimeter of his home, his tail swishing with agitated grace.

"It is a logistical nightmare," he declared, snapping his silver tray into a leather carrying case. "If I am to grace the Social with my presence, I must curate a circle of refined companions. I shall have to venture into the Gutter and identify, or perhaps cultivate, some semblance of high society. Surely, beneath all that leaf litter, there is a badger or a bird capable of holding a fork correctly."$txt$, E'\r', ''))),
  ('de300000-0000-4000-b0d2-000000000002', 'de300000-0000-4000-b0d1-000000000001', 1, 'Etiquette in the Mud',
   'Quentin sets up an exquisite outdoor tea station, hoping to charm Grizzletight the badger, but the grumpy beast promptly falls asleep and snores. His afternoon worsens when Pipistrelle the magpie swoops down, steals his jar of silver polish, and flies off cackling. Desperate to find decorum, Quentin tries to iron a messy pile of damp leaves, only to be thoroughly ridiculed by a passing patrol of wild squirrels.',
   'finalized', 'summary', 366, '2026-07-07 16:24:15.777578+00', '2026-07-07 16:24:15.777578+00',
   NULL, NULL, NULL, NULL, NULL,
   jsonb_build_object(
     'id', 'ws-draft-1', 'title', 'Etiquette in the Mud', 'approach', 'whiteboard-story-direct', 'generatedAt', '2026-07-07T16:24:15.746Z',
     'content', replace($txt$Quentin selected a flat, moss-draped stump in a quiet, relatively dry clearing. With a flourish, he unpacked his tea service. He laid out a lace doily, two bone-china cups, and a silver pot of chamomile. Grizzletight the badger trundled into the clearing, his fur caked in thick, gray clay. He looked at the dainty setup with profound confusion.

"Tea? At this hour?" the badger grunted, his voice sounding like two heavy stones grinding together. He sank onto the forest floor, seemingly unbothered by the dampness.

"It is an essential component of social refinement, Grizzletight," Quentin insisted, adjusting his bowtie. "Proper etiquette requires a gentle environment for discourse. If one cannot appreciate the delicate aroma of chamomile, one cannot appreciate the nuance of life."

Quentin poured a steaming cup. He turned to gesture toward a comfortable log, only to find the badger had already curled into a tight, dusty ball. A rhythmic, wheezing snore echoed through the trees, vibrating the china cups.

"Grizzletight? My dear fellow, the tea is cooling!" Quentin sighed. "It appears the art of conversation is lost on the sedentary."

Suddenly, a streak of iridescent blue and black descended like a lightning bolt. Pipistrelle the magpie snatched the jar of precious silver polish from the stump, her wings beating a frantic, erratic rhythm.

"Shiny! Clinky! Mine!" she shrieked, her voice a sharp, manic needle in the quiet air.

"Stop that at once, you feathered bandit!" Quentin shouted, waving a damp linen napkin. "That polish is imported!"

He watched helplessly as the bird banked sharply, cackling as she vanished into the canopy with his prized possession. Trembling, Quentin turned his attention to the forest floor. It was a disgrace. Leaves were strewn about in a chaotic, soggy mess. If he couldn't have decorum, he would have order. He pulled a portable, heavy iron from his kit and began pressing the damp leaves flat.

"Look at the fox!" a squirrel chattered from above. "He is ironing the forest!" A chorus of high-pitched, mocking laughter erupted as a dozen squirrels scampered down the trunks, pelting him with empty acorn shells. Quentin stood amidst his pressed leaves, his monocle fogging with indignation. "This," he muttered, "is entirely unacceptable."$txt$, E'\r', ''))),
  ('de300000-0000-4000-b0d2-000000000003', 'de300000-0000-4000-b0d1-000000000001', 2, 'The Lessons of the Minuet',
   'Quentin attempts to teach the hyperactive squirrels how to dance a proper court minuet, which quickly descends into a chaotic acorn-throwing fight. Pipistrelle returns to harass him, dangling his monocle just out of reach while Grizzletight watches with weary amusement. Despite the absolute disaster, Quentin refuses to give up his quest for elegance, stubbornly planning a rehearsal dinner that nobody wants to attend.',
   'finalized', 'summary', 363, '2026-07-07 16:24:15.777578+00', '2026-07-07 16:24:15.777578+00',
   NULL, NULL, NULL, NULL, NULL,
   jsonb_build_object(
     'id', 'ws-draft-2', 'title', 'The Lessons of the Minuet', 'approach', 'whiteboard-story-direct', 'generatedAt', '2026-07-07T16:24:15.746Z',
     'content', replace($txt$Quentin stood amidst his perfectly pressed leaf-patch, his paws dusted with dirt and his patience worn thin. He cleared his throat, directing his gaze toward the dozen squirrels now perched precariously on a low-hanging oak branch. "Gentlemen, if I may," Quentin announced, his voice straining for elegance. "The minuet is a dance of restraint. One does not hop, one glides. One does not chatter, one curtsies. Please, mimic my lead: forward, step, and bow."

He glided forward with exaggerated poise, his tail held at a precise, regal angle. The squirrels stared, blinking rapidly before one launched an acorn directly at Quentin’s left ear.

"That is not a curtsy!" Quentin cried as a barrage of shells rained down upon his carefully arranged clearing. "It is a dance of the court, not a skirmish in the trenches!"

Suddenly, a flash of metallic blue darted from the gloom, hovering just inches above his snout. Pipistrelle the magpie cackled, her claws dancing in the air as she dangled Quentin’s monocle by its golden chain. "Fancy circles! Shiny fox! Round and round we go!" she shrieked, darting just out of his frantic reach.

Quentin swiped at the air, stumbling over his own feet as the squirrels began a synchronized, mocking imitation of his glide, ending each sequence with a flurry of acorn-based projectiles. "Oh, do desist! This is a rehearsal of the highest order!"

From beneath the roots of a nearby fern, Grizzletight watched through half-closed lids, his heavy frame unmoving. A low, gravelly chuckle rumbled in the badger’s chest. "You look like a dancing moth in a gale, fox," the badger muttered, his whiskers twitching with weary amusement.

Quentin straightened his bowtie, refusing to yield to the encroaching bedlam. He smoothed his fur with a dignified sniff. "The absurdity of your behavior does not change the requirement for a rehearsal dinner, Grizzletight. We shall convene at sunset. I expect punctuality, a basic understanding of table etiquette, and a complete cessation of airborne legumes. Do try to practice your composure before then, won't you?"

He turned on his heel, marching toward his den with a stiff, insulted gait, ignoring the continued pelting of acorns against his retreating tail.$txt$, E'\r', ''))),
  ('de300000-0000-4000-b0d2-000000000004', 'de300000-0000-4000-b0d1-000000000001', 3, 'The Gravity of Mud',
   'A sudden rainstorm triggers a squelching mud-slide down the slope of the Gutter, threatening to sweep Quentin''s prized silver tray into the swamp forever. To Quentin''s shock, Grizzletight dives headfirst into the muck to save the tray, demonstrating a fierce, wordless loyalty. Quentin is deeply moved, beginning to realize that true friendship is found in actions rather than immaculate table manners.',
   'finalized', 'summary', 358, '2026-07-07 16:24:15.777578+00', '2026-07-07 16:24:15.777578+00',
   NULL, NULL, NULL, NULL, NULL,
   jsonb_build_object(
     'id', 'ws-draft-3', 'title', 'The Gravity of Mud', 'approach', 'whiteboard-story-direct', 'generatedAt', '2026-07-07T16:24:15.746Z',
     'content', replace($txt$The skies above Thistlewood Gutter bruised to a deep, ominous violet, followed by a sudden, torrential downpour that turned the ground into a treacherous, sliding slurry. Quentin stood near his temporary staging area, frantically shielding his leather carrying case with a large, broad burdock leaf. Suddenly, a rhythmic, deep-seated rumble shook the earth. A surge of wet, dark clay broke loose from the ridge above, hurtling toward the clearing like a hungry, sludge-filled wave.

"My tray! The silver! It is being reclaimed by the Gutter!" Quentin shrieked, his composure shattering as the mud surged toward his precious belongings. He scrambled backward, his paws slipping on the slick, churning earth.

Without a single word, a hulking shape barreled past him. Grizzletight the badger dove headfirst into the oncoming flow, his powerful claws digging into the bedrock beneath the sliding mass. He heaved, his sturdy, mud-caked frame acting as an anchor against the landslide, until his large, calloused paw snapped shut around the handle of the silver tray just as it was about to vanish into the abyss.

"Got it, fox!" the badger grunted, his voice muffled by a mouthful of silt as he hauled himself out, gasping and shivering, and shoved the muddy, dripping tray toward Quentin.

Quentin stood frozen, his eyes widening as he surveyed the badger. Grizzletight was covered head-to-toe in foul, gray muck, his fur matted and dripping, yet he offered only a tired, sideways nod. The silver tray was smeared with grime, its once-mirrored surface clouded and dull.

"You... you risked your coat for a piece of cutlery?" Quentin whispered, his voice trembling with a sudden, overwhelming humbleness. "It is utterly ruined, Grizzletight. You are completely covered in filth."

Grizzletight shook himself like a wet rug, sending a spray of liquid mud onto Quentin’s pristine vest. "Cutlery is just metal, Quentin. You looked like you were going to chase it into the swamp. Didn't want you getting lost."

Quentin looked from the bedraggled badger to the sullied tray, a warm, unfamiliar sensation blossoming in his chest. "I suppose the polish can wait," he murmured, finally allowing his tail to droop into the damp, messy earth.$txt$, E'\r', ''))),
  ('de300000-0000-4000-b0d2-000000000005', 'de300000-0000-4000-b0d1-000000000001', 4, 'The Squelch of the Solstice',
   'Quentin arrives at the Great Forest Solstice Social, only to discover it is a chaotic swamp rave lit by glowing moss. When he slips on a wet root and plunges face-first into a giant mud puddle, Grizzletight and Pipistrelle leap in alongside him to help. Transforming his fall into a wild, puddle-wrestling dance, Quentin willingly tosses aside his monocle and joins the muddy celebration, finding true belonging at last.',
   'finalized', 'summary', 361, '2026-07-07 16:24:15.777578+00', '2026-07-07 16:24:15.777578+00',
   NULL, NULL, NULL, NULL, NULL,
   jsonb_build_object(
     'id', 'ws-draft-4', 'title', 'The Squelch of the Solstice', 'approach', 'whiteboard-story-direct', 'generatedAt', '2026-07-07T16:24:15.746Z',
     'content', replace($txt$Quentin navigated the final stretch of the Gutter with a heavy heart and a mud-caked tail. He reached the clearing designated for the Solstice Social, expecting a symphony of poise. Instead, he found a cacophony of sound. The air pulsed with the rhythmic thrum of croaking frogs, while glowing fungi draped over the trees cast an eerie, neon-green haze over the revelers. It was not a ballroom; it was a wild, glorious swamp rave.

"Is this the pinnacle of forest culture?" Quentin whispered, his monocle trembling against his brow. "It is utterly, magnificently chaotic."

He attempted to weave through the gyrating throng of moles and hedgehogs, but a slick, protruding root caught his heel. His legs splayed outward, and with a undignified yelp, he plummeted face-first into a crater of thick, lukewarm silt. The sound of his landing was a wet, resonant *thwack* that silenced the nearest dancers.

"Oh, glorious mud!" a shrill voice shrieked. Pipistrelle dived from the canopy, landing squarely on Quentin’s back and splashing a tidal wave of sludge onto his ears. "The fox is dancing! The fox is dancing!"

Quentin sputtered, wiping grit from his nose, ready to offer a scathing lecture on the hazards of gravity. Before he could speak, a massive, muscular form splashed down beside him. Grizzletight didn't offer a hand; he simply did a cannonball into the puddle, sending a fresh plume of muck into the air.

"The party’s in the pit, Quentin!" the badger rumbled, a wide, toothy grin splitting his muddy face. "Don't just lie there like a discarded napkin."

Quentin looked at his friends—the bird chirping with glee and the badger wrestling a clump of moss. The absurdity of it hit him with the force of a landslide, and for the first time, he laughed. It was a genuine, boisterous sound that echoed against the trees. With a theatrical flourish, he plucked the monocle from his eye and tossed it into the tall grass.

"Very well!" Quentin shouted, tackling the badger into a splashy embrace. "Let us see if the minuet can be performed in the slop!" The three of them swirled in the mud, finally in perfect, messy rhythm.$txt$, E'\r', '')))
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. WHITEBOARD SESSION (sess_whiteboard)
-- -----------------------------------------------------------------------------
-- The brainstorm the agent pipeline ran before writing the story (both sides
-- are model output; the first user turn wraps the one-line concept). Phase
-- 'complete' opens /whiteboard/conversation in review mode with the story tab.
INSERT INTO public.sess_whiteboard (
  id, user_id, book_id, session_id, current_phase, is_complete, generated_content,
  created_at, updated_at, session_data
) VALUES (
  'de300000-0000-4000-b0d3-000000000001', 'e2e00000-0000-4000-a000-000000000002', 'de300000-0000-4000-b0d1-000000000001', 'agent-de300000-0000-4000-b0d1-000000000001', 'complete', true, NULL::jsonb,
  '2026-07-07 16:20:01.495442+00', '2026-07-07 16:23:57.944773+00',
  $json${
    "context": {
        "bookTypeContext": "[Book Type: Novel]"
    },
    "smartOptions": [
    ],
    "entryStrategy": "dialog",
    "readinessScore": 0.85,
    "extractedPrompts": null,
    "decompositionTags": [
    ],
    "conversationHistory": [
        {
            "role": "user",
            "content": "I have an idea for a children's book and I'd like to brainstorm with you. Here's my concept: a fox is sitting in the wood and need some friends. it should be a comedy\n\nWhat do you think? Do you have ideas for how we could develop the characters and world?",
            "timestamp": "2026-07-07T16:23:08.370Z"
        },
        {
            "role": "assistant",
            "content": "It's wonderful to meet you! A fox seeking companionship in the woods is a classic, evocative starting point, and infusing it with comedy offers some fantastic creative possibilities. I love the potential for gentle humor or even some 'fish out of water' scenarios.\n\nTo help us build a solid foundation, could you tell me a little more about this fox? Is he perhaps a bit awkward, overly sophisticated, or maybe just very unlucky in his search for friendship? Also, are we aiming for a picture book for younger children, or something a bit more narrative for older readers?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.25
            },
            "timestamp": "2026-07-07T16:23:10.227Z"
        },
        {
            "role": "user",
            "content": "I'm thinking our fox, Quentin, is incredibly sophisticated and posh—he wears a little monocle—but he's trying to make friends in a very muddy, unrefined forest. Since it's a novel for younger readers, I'd love for him to keep misinterpreting the wild animals around him, like trying to invite a grumpy badger to tea. What kind of setting do you think would make his posh personality clash the most?",
            "timestamp": "2026-07-07T16:23:11.981Z"
        },
        {
            "role": "assistant",
            "content": "Quentin is a delightful character! That contrast between his refined, monocle-wearing sensibility and the grit of a 'muddy, unrefined' forest is perfect for comedy—it reminds me a bit of the 'fish out of water' dynamic that makes for such great storytelling. \n\nTo make his posh personality clash even more, we could place him in an environment where 'etiquette' is not just ignored, but actively detrimental. Perhaps the 'Thistlewood Gutter' or a patch of the woods dominated by a chaotic, bustling, and perpetually messy community of creatures? Think of an environment where silence is rare and good manners are considered a suspicious luxury.\n\nTo deepen this, let’s consider: what is the most 'Quentin' thing that could happen during one of his attempts to host tea? Does he have a specific possession—maybe a pristine silver tray—that gets hilariously ruined in the mud, or is his struggle more about his inability to communicate with the 'unrefined' animals?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.35
            },
            "timestamp": "2026-07-07T16:23:14.200Z"
        },
        {
            "role": "user",
            "content": "I love the idea of his silver tray getting constantly caked in mud—it's such a perfect symbol for his struggle! To give the story more momentum, what if there's an actual event or deadline, like the 'Great Forest Solstice Social,' that Quentin is desperate to attend? Maybe he needs to find a group of friends by then, or he'll be forced to spend it completely alone?",
            "timestamp": "2026-07-07T16:23:15.751Z"
        },
        {
            "role": "assistant",
            "content": "That is an excellent addition! Introducing the 'Great Forest Solstice Social' gives Quentin’s journey a ticking clock, which naturally elevates the stakes from a mere walk in the woods to a frantic, high-pressure mission. It makes his quest to find 'proper' company not just a whim, but a necessity for his social survival. \n\nIf we have this deadline, we now have a structural backbone: The story can unfold in stages leading up to the big night. For instance, he might try a 'rehearsal' dinner with a neighbor that goes disastrously wrong. \n\nSince we are moving into the development phase, let’s consider the environment again: What kind of social standards does the 'Great Forest Solstice Social' have? Is it a fancy affair that Quentin assumes will be high-society, or does he arrive at this gathering only to realize that the 'Solstice' is actually a loud, messy, and extremely chaotic rave held in the swamp? Let's solidify this contrast—what do you imagine the vibe of this final party actually looks like compared to what Quentin has in his head?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.45
            },
            "timestamp": "2026-07-07T16:23:18.045Z"
        },
        {
            "role": "user",
            "content": "I love the idea of a swamp rave! In Quentin’s mind, the Social is probably a ballroom affair with string quartets, but in reality, it's likely a muddy, loud, and wild festival where 'dancing' involves wrestling in puddles. Do you think Quentin should try to 'fix' the party to make it posh, or does he eventually realize that he needs to loosen his tie—and his standards—to finally fit in?",
            "timestamp": "2026-07-07T16:23:19.666Z"
        },
        {
            "role": "assistant",
            "content": "That is a brilliant narrative arc! Watching Quentin attempt to 'fix' a swamp rave—perhaps by trying to conduct a chorus of bullfrogs like a philharmonic orchestra or laying out a tablecloth over a patch of moss—creates wonderful physical comedy. However, his ultimate character growth would be far more poignant if he learns to exchange his monocle for a bit of mud.\n\nIn literary terms, we call this a 'coming-of-age' shift: he starts the story seeking *social standing* and ends it discovering *belonging*. \n\nTo move us toward a more structured plot, let's look at the emotional bridge between his 'posh' mindset and the 'wild' reality. If he realizes he needs to loosen his tie, what is the 'breaking point' moment? Is there a specific interaction with one of the messy local creatures—perhaps the very badger we discussed earlier—that finally makes Quentin laugh at himself or drop his act?\n\nAlso, since we have the setting, the conflict, and the character arc, let's briefly touch upon his 'voice.' How formal or flowery do you want the narration to be? Should it mimic Quentin's posh language, or should we have an omniscient narrator who occasionally winks at the reader about how ridiculous Quentin is being?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.55
            },
            "timestamp": "2026-07-07T16:23:22.086Z"
        },
        {
            "role": "user",
            "content": "I love the idea of an omniscient narrator who finds Quentin’s formality endearing but absurd—it would let us contrast his 'high-society' internal monologue with the chaotic reality of the woods. For the 'breaking point,' what if the badger—who is actually quite kind—saves Quentin’s silver tray from a mud-slide, forcing Quentin to see that 'manners' don't necessarily mean a warm heart? Does that feel like a strong enough shift for him to finally let his guard down?",
            "timestamp": "2026-07-07T16:23:23.850Z"
        },
        {
            "role": "assistant",
            "content": "That moment with the badger is perfect. It works so well because it shifts the value of 'manners' from an aesthetic surface-level thing—something you can polish like a silver tray—to an act of genuine character. By saving his tray, the badger demonstrates a kindness that isn't polite in the way Quentin understands, but is deeply loyal. That is a powerful anchor for his transformation.\n\nNow that we have the arc and the voice, let's look at the structure to ensure we have a solid backbone for your book. Using a standard three-act structure as our framework, how does this sound for a start:\n\n1. **Act I (The Setup):** We establish Quentin’s pristine, lonely world, his obsession with the Solstice Social, and the initial, disastrous attempts to curate his perfect group of friends.\n2. **Act II (The Struggle):** Quentin enters the 'real' woods, tries to 'fix' the messy environment, experiences the mud-slide/badger incident, and eventually reaches his breaking point when he tries to impose his standards on the upcoming Social.\n3. **Act III (The Resolution):** Quentin realizes his mistake, perhaps arrives at the rave as the 'old' Quentin, but undergoes a hilarious, mud-filled transformation that results in him finally finding genuine community.\n\nDoes this flow work for you, or do you see any specific obstacles we need to weave into the middle that would keep the comedy fresh? Also, since we're refining the picture, do you have a title in mind yet, or should we save that for once the outline is fully baked?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.75
            },
            "timestamp": "2026-07-07T16:23:26.516Z"
        },
        {
            "role": "user",
            "content": "The three-act structure feels solid! To keep the comedy fresh during the second act, maybe he keeps accidentally 'improving' things that the other animals actually love being messy—like trying to iron a pile of leaves or teach squirrels how to dance a minuet. Does that pacing sound right to you, and do you have any initial thoughts on a title that captures this posh-fox-in-a-mud-puddle vibe?",
            "timestamp": "2026-07-07T16:23:28.210Z"
        },
        {
            "role": "assistant",
            "content": "That 'improving' arc for Act II is perfect—it creates a wonderful 'comic escalation.' The more he tries to 'help' by ironing leaves or teaching squirrels to be refined, the more chaotic the forest becomes. It highlights his complete lack of self-awareness, which is the engine of all good physical comedy. By the time he reaches the swamp rave, the reader will be desperate to see his bubble burst.\n\nRegarding the title: we need something that captures the clash between his 'pomp' and the 'mud.' How about one of these?\n\n*   *Quentin’s Bedraggled Banquet*\n*   *The Monocle in the Mud*\n*   *Quentin and the Beastly Solstice*\n*   *A Fox of Refinement (and Quite a Lot of Sludge)*\n\nDo any of those strike the right tone for you? And as a final check on our structure—do you think the Badger should be a recurring character throughout the 'improvement' phase, maybe as a long-suffering witness to his antics, or should he only appear as the 'savior' during the climax? Deciding on this will help us understand if the relationship dynamic needs more time to build before that critical moment of change.",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.75
            },
            "timestamp": "2026-07-07T16:23:30.575Z"
        },
        {
            "role": "user",
            "content": "I love 'The Monocle in the Mud'—it's punchy and perfectly highlights the contrast! For the Badger, I think he should be a recurring, long-suffering witness; it makes the moment he saves the tray feel earned, like the payoff to a long-running joke. Does having them interact throughout the second act feel like enough to ground the story, or should we add one more recurring character to really round out his 'friendship' experiments?",
            "timestamp": "2026-07-07T16:23:32.735Z"
        },
        {
            "role": "assistant",
            "content": "‘The Monocle in the Mud’ is fantastic—it has a classic, timeless ring to it! Making the Badger a long-suffering, recurring witness is a brilliant choice. It adds a layer of emotional resonance to their final interaction because the audience will know exactly how much the Badger has put up with throughout Quentin’s shenanigans.\n\nTo answer your question about rounding out his friendship experiments: I think one additional character could act as a perfect foil to the Badger. While the Badger is the 'straight man' who represents steady, quiet, and kind loyalty, you could introduce a character who is pure, unadulterated chaos. Perhaps a Magpie who loves shiny things—Quentin wants to discuss philosophy, but the Magpie is only interested in stealing his silver polish or the monocle itself. This gives Quentin two 'worlds' to clash with: the grounded, honest world of the Badger and the dizzying, messy world of the Magpie.\n\nAdding this second dynamic would make Quentin’s eventual 'unraveling' at the swamp rave feel much more earned because he's being pulled in two different directions. \n\nSince we have the structure, the title, and the character dynamics in place, let's take a look at the finish line: how do you want the final scene to play out at the swamp rave? Does Quentin arrive expecting disaster, only to be surprised by a moment of genuine joy, or does the transformation happen in a more slapstick way, like a dance-off that turns into a mud-wrestling match?",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.75
            },
            "timestamp": "2026-07-07T16:23:35.395Z"
        },
        {
            "role": "user",
            "content": "I love the idea of the Magpie as a chaotic foil! I think the final scene should be a mix of both: Quentin tries to perform a 'proper' dance, but when he accidentally slips into a mud puddle, the Badger and Magpie join in to help him 'correct' his form. It turns into a chaotic but joyful mud-wrestling dance, and for the first time, Quentin realizes he's having the time of his life without his monocle. How does that sound for our big finale?",
            "timestamp": "2026-07-07T16:23:37.092Z"
        },
        {
            "role": "assistant",
            "content": "That sounds absolutely perfect. The image of the sophisticated fox performing a 'proper' dance, only for it to spiral into a mud-caked, rhythmic frenzy with his two new friends, is the quintessential 'heartwarming comedy' ending. It honors his character by letting him keep his passion for dance, but sheds the rigid constraints that kept him lonely. It’s earned, chaotic, and deeply endearing.\n\nNow that we have the full arc—from the pristine, lonely woods to the glorious, muddy mess of the swamp rave—you are in a fantastic position to start drafting. We have the characters (Quentin, the patient Badger, and the chaotic Magpie), the inciting incident (the Solstice Social), and a thematic anchor (the shift from manners to true belonging). \n\nBefore we wrap up this phase, do you feel like you have enough clarity on how the story begins, or should we quickly outline the ‘opening image’ to make sure we hit the ground running with that tone? Or, if you’re feeling ready, I can help you summarize this whole structure into a 'Story Bible' snippet for your project file.",
            "metadata": {
                "smartOptions": [
                ],
                "readinessScore": 0.85
            },
            "timestamp": "2026-07-07T16:23:39.360Z"
        }
    ],
    "messagesSinceTopicSwitch": 8
}$json$::jsonb
)
ON CONFLICT DO NOTHING;
