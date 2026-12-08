/**
 * Voice-persona definitions (30 = Creator slot budget). Source-of-truth for the
 * batch generator + the eventual ELEVENLABS_VOICES catalog. Mirrors
 * docs/TTS-VOICE-PERSONAS.md (3 bands: Jung/Erwachsen/Old + Spezial + Disposition).
 *
 * "Jung" prompts describe timbre, not age: "youthful-sounding", "light" and
 * neutral persona nouns ("spirit"). Voice descriptions avoid age terms because
 * the provider restricts designing voices described as minors.
 */

export interface PersonaVoice {
  /** Stable key (also the results.json key). */
  key: string;
  /** Catalog name shown to the cast LLM. */
  name: string;
  gender: 'female' | 'male';
  /** Catalog `description` = timbre + cross-use examples (drives LLM matching). */
  description: string;
  /** ElevenLabs voiceDescription (design prompt). */
  designPrompt: string;
}

const G = 'Native German (neutral standard High German, no regional accent).';

export const PERSONAS: PersonaVoice[] = [
  // ── Jung (youthful timbre, no age terms) ──────────────────────────────────
  { key: 'ju1-lebhaft-w', name: 'JU1 lebhaft (w)', gender: 'female',
    description: 'high, light, fast, bubbly youthful voice — ANY lively/excitable young character (kid, eager critter)',
    designPrompt: `${G} Female, youthful-sounding, light and petite. Very good quality. Persona: bright lively spirit. Emotion: cheerful, eager, sparkly. A high, light, ringing timbre with a quick, bouncy pace and bubbly energy.` },
  { key: 'ju1-lebhaft-m', name: 'JU1 lebhaft (m)', gender: 'male',
    description: 'high, light, fast, bubbly youthful voice — ANY lively/excitable young character (kid, eager critter)',
    designPrompt: `${G} Male, youthful-sounding, light. Very good quality. Persona: bright lively spirit. Emotion: cheerful, eager, sparkly. A high, light timbre with a quick, bouncy pace and bubbly energy.` },

  { key: 'ju2-sanft-w', name: 'JU2 sanft (w)', gender: 'female',
    description: 'soft, breathy, shy youthful voice — gentle/timid young characters',
    designPrompt: `${G} Female, youthful-sounding, soft and light. Very good quality. Persona: gentle shy spirit. Emotion: soft, tender, hesitant. A soft, breathy, delicate timbre with a slow, careful pace.` },
  { key: 'ju2-sanft-m', name: 'JU2 sanft (m)', gender: 'male',
    description: 'soft, breathy, shy youthful voice — gentle/timid young characters',
    // NOTE: described as a soft young-adult tenor rather than with the female
    // twin's wording, which the provider declined for a male voice. Still gentle/shy.
    designPrompt: `${G} Male, young adult, soft-spoken and light. Very good quality. Persona: gentle shy spirit. Emotion: soft, tender, hesitant. A soft, gentle, light tenor timbre with a slow, careful pace.` },

  { key: 'ju3-frech-w', name: 'JU3 frech (w)', gender: 'female',
    description: 'bright with a raspy edge, cheeky youthful voice — sassy young characters',
    designPrompt: `${G} Female, youthful-sounding, bright and pert. Very good quality. Persona: cheeky sprightly spirit. Emotion: playful, sassy, bold. A bright timbre with a slightly raspy edge and a quick, teasing rhythm.` },
  { key: 'ju3-frech-m', name: 'JU3 frech (m)', gender: 'male',
    description: 'bright with a raspy edge, cheeky youthful voice — sassy young characters',
    designPrompt: `${G} Male, youthful-sounding, bright and pert. Very good quality. Persona: cheeky sprightly spirit. Emotion: playful, sassy, bold. A bright, slightly raspy timbre with a quick, teasing rhythm.` },

  { key: 'ju4-cool-w', name: 'JU4 cool (w)', gender: 'female',
    description: 'lower, husky, laid-back young-adult voice — cool/aloof older teens',
    designPrompt: `${G} Female, young adult. Very good quality. Persona: laid-back cool young adult. Emotion: relaxed, dry, easy. A lower, smooth, slightly husky timbre with a slow, casual pace.` },
  { key: 'ju4-cool-m', name: 'JU4 cool (m)', gender: 'male',
    description: 'lower, husky, laid-back young-adult voice — cool/aloof older teens',
    designPrompt: `${G} Male, young adult. Very good quality. Persona: laid-back cool young adult. Emotion: relaxed, dry, easy. A low, smooth, slightly husky timbre with a slow, casual pace.` },

  // ── Erwachsen ─────────────────────────────────────────────────────────────
  { key: 'e1-warm-w', name: 'E1 warm (w)', gender: 'female',
    description: 'round, warm, calm — warm caring adults, narrators, gentle mothers',
    designPrompt: `${G} Female, mid-30s. Studio quality. Persona: warm caring adult. Emotion: warm, gentle, kind. A round, warm mezzo timbre with a relaxed, soothing pace.` },
  { key: 'e1-warm-m', name: 'E1 warm (m)', gender: 'male',
    description: 'round, warm baritone, calm — warm caring adults, narrators, gentle fathers',
    designPrompt: `${G} Male, late-30s. Studio quality. Persona: warm caring adult. Emotion: warm, gentle, kind. A round, warm baritone with a relaxed, soothing pace.` },

  { key: 'e2-edel-w', name: 'E2 edel (w)', gender: 'female',
    description: 'resonant, elegant, dignified — adult noble figures (unicorn/horse mare, heroine, royalty)',
    designPrompt: `${G} Female, 30s. Studio quality. Persona: noble graceful figure. Emotion: dignified, warm, proud. A resonant, smooth, elegant timbre with a stately, measured pace.` },
  { key: 'e2-edel-m', name: 'E2 edel (m)', gender: 'male',
    description: 'resonant, noble, dignified — adult noble figures (unicorn/horse stallion, hero, royalty)',
    designPrompt: `${G} Male, 30s-40s. Studio quality. Persona: noble commanding figure. Emotion: dignified, proud, calm. A resonant, noble, commanding timbre with a stately, measured pace.` },

  { key: 'e3-markant-w', name: 'E3 markant (w)', gender: 'female',
    description: 'strong, gravelly alto — tough/weathered adult figures',
    designPrompt: `${G} Female, 40s. Good quality. Persona: tough seasoned figure. Emotion: firm, gritty, determined. A strong, slightly gravelly alto timbre with a forceful, grounded pace.` },
  { key: 'e3-markant-m', name: 'E3 markant (m)', gender: 'male',
    description: 'strong, gravelly, weathered — tough adult figures, warriors',
    designPrompt: `${G} Male, 40s. Good quality. Persona: tough seasoned figure. Emotion: firm, gritty, determined. A strong, gravelly, weathered timbre with a forceful, grounded pace.` },

  { key: 'e4-spritzig-w', name: 'E4 spritzig (w)', gender: 'female',
    description: 'bright, light, fast, enthusiastic — upbeat extroverted adults',
    designPrompt: `${G} Female, late-20s. Very good quality. Persona: upbeat energetic adult. Emotion: bright, enthusiastic, warm. A bright, light timbre with a quick, sparkling pace.` },
  { key: 'e4-spritzig-m', name: 'E4 spritzig (m)', gender: 'male',
    description: 'bright, lively, fast, enthusiastic — upbeat extroverted adults',
    designPrompt: `${G} Male, late-20s. Very good quality. Persona: upbeat energetic adult. Emotion: bright, enthusiastic, warm. A bright, lively timbre with a quick, sparkling pace.` },

  // ── Old ───────────────────────────────────────────────────────────────────
  { key: 'o1-weise-w', name: 'O1 weise (w)', gender: 'female',
    description: 'deep, gravelly, slow, sage — wise elders, mentors, owls',
    designPrompt: `${G} Female, 70s. Very good quality. Persona: wise elder. Emotion: calm, knowing, gentle. A deep-for-her, slightly gravelly, warm timbre with a slow, deliberate pace.` },
  { key: 'o1-weise-m', name: 'O1 weise (m)', gender: 'male',
    description: 'deep, gravelly, slow, sage — wise elders, wizards, grandfathers',
    designPrompt: `${G} Male, 70s. Very good quality. Persona: wise elder. Emotion: calm, knowing, gentle. A deep, gravelly, warm timbre with a slow, deliberate, sage-like pace.` },

  { key: 'o2-liebevoll-w', name: 'O2 liebevoll (w)', gender: 'female',
    description: 'soft, frail-warm, tender, slow — loving grandmothers, gentle elders',
    designPrompt: `${G} Female, 70s. Very good quality. Persona: loving grandmother. Emotion: tender, patient, warm. A soft, slightly frail but warm timbre with a slow, caring pace.` },
  { key: 'o2-liebevoll-m', name: 'O2 liebevoll (m)', gender: 'male',
    description: 'soft, frail-warm, tender, slow — loving grandfathers, gentle elders',
    designPrompt: `${G} Male, 70s. Very good quality. Persona: loving grandfather. Emotion: tender, patient, warm. A soft, slightly frail but warm timbre with a slow, caring pace.` },

  // ── Spezial (alterslos) ─────────────────────────────────────────────────────
  { key: 's1-winzig-w', name: 'S1 winzig (w)', gender: 'female',
    description: 'very high, squeaky, fluttery — tiny critters (mouse, sprite), excitable little ones',
    designPrompt: `${G} Female, sounds tiny. Good quality. Persona: tiny cute critter. Emotion: sweet, jittery, curious. A very high, light, squeaky timbre with quick, fluttery pacing.` },
  { key: 's1-winzig-m', name: 'S1 winzig (m)', gender: 'male',
    description: 'very high, squeaky, comical — tiny critters, excitable little ones',
    designPrompt: `${G} Male, sounds tiny. Good quality. Persona: tiny comical critter. Emotion: sweet, jittery, curious. A very high, squeaky, comical timbre with quick, fluttery pacing.` },

  // ── Disposition ─────────────────────────────────────────────────────────────
  { key: 'h1-jung-w', name: 'H1 hochnäsig jung (w)', gender: 'female',
    description: 'affected, sniffy, sing-song youthful voice — vain/snooty young characters (bratty princess)',
    designPrompt: `${G} Female, youthful-sounding. Very good quality. Persona: vain affected spirit. Emotion: smug, haughty, self-satisfied. A high, sing-song timbre with an affected, sniffy, slightly drawling delivery, as if looking down the nose.` },
  { key: 'h1-jung-m', name: 'H1 hochnäsig jung (m)', gender: 'male',
    description: 'affected, sniffy youthful voice — vain/snooty young characters',
    designPrompt: `${G} Male, youthful-sounding. Very good quality. Persona: vain affected spirit. Emotion: smug, haughty, self-satisfied. A high, affected, sniffy timbre with a slightly drawling, self-important delivery.` },

  { key: 'h1-erw-w', name: 'H1 hochnäsig erw (w)', gender: 'female',
    description: 'polished but affected, drawling, lofty — pompous noble ladies, vain adults',
    designPrompt: `${G} Female, 30s-40s. Studio quality. Persona: pompous noble lady. Emotion: haughty, grand, disdainful. A polished but affected, drawling timbre with a lofty, self-important pace.` },
  { key: 'h1-erw-m', name: 'H1 hochnäsig erw (m)', gender: 'male',
    description: 'grand, affected, drawling, pompous — eitle Adlige, Angeber',
    designPrompt: `${G} Male, 40s. Studio quality. Persona: pompous nobleman. Emotion: haughty, grand, disdainful. A grand, affected, drawling timbre with a pompous, self-important pace.` },

  { key: 'h2-jung-w', name: 'H2 verträumt jung (w)', gender: 'female',
    description: 'soft, slow, trailing youthful voice — dreamy/absent-minded young daydreamers',
    designPrompt: `${G} Female, youthful-sounding, light. Good quality. Persona: dreamy absent-minded spirit. Emotion: drowsy, calm, vague. A soft, light timbre with a slow, drawn-out, slightly trailing pace, as if daydreaming.` },
  { key: 'h2-jung-m', name: 'H2 verträumt jung (m)', gender: 'male',
    description: 'soft, slow, trailing youthful voice — dreamy/absent-minded young daydreamers',
    designPrompt: `${G} Male, youthful-sounding, light. Good quality. Persona: dreamy absent-minded spirit. Emotion: drowsy, calm, vague. A soft, light timbre with a slow, drawn-out, slightly trailing pace, as if daydreaming.` },

  // ── Narrator (dedicated storyteller timbres; the male twin narr-markant-m was
  //    pulled from an e3-markant-m roll via --as) ─────────────────────────────
  { key: 'narr-warm-markant-w', name: 'Narrator warm-markant (w)', gender: 'female',
    description: 'warm, rich alto with a gravelly edge — seasoned female narrator/storyteller voice',
    designPrompt: `${G} Female, 40s. Studio quality. Persona: warm seasoned storyteller. Emotion: warm, grounded, characterful. A warm, rich alto timbre with a slightly gravelly edge — rounded and inviting yet firm and resonant, with a calm, measured storytelling pace.` },
  { key: 'narr-warm-markant-w-jung', name: 'Narrator warm-markant jung (w)', gender: 'female',
    description: 'warm, rich younger timbre with a husky edge — younger female narrator/storyteller voice',
    designPrompt: `${G} Female, late-20s to early-30s. Studio quality. Persona: warm engaging storyteller. Emotion: warm, grounded, characterful. A warm, rich timbre with a subtle husky edge — rounded and inviting yet clear and present, with a calm, measured storytelling pace.` },
];
