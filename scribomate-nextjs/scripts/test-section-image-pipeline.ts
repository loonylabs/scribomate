/**
 * ============================================================================
 * E2E Test: Section Image Pipeline (Full Flow)
 * ============================================================================
 *
 * Tests the COMPLETE section/moment image generation pipeline as used in Export Studio:
 *
 *   Step 1: Generate optimized moment prompt (GenerateMomentImagePromptUseCase logic)
 *   Step 2: Build final prompt with style-ref header + character-ref mapping + TTI generation
 *
 * Input: Moment description + character data (like the Export Studio receives)
 * Output: Section images with full prompt chain documented
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/test-section-image-pipeline.ts [options]
 *
 *   Options:
 *     --style <id>         Style reference ID (default: pencil-sketch)
 *     --style2 <id>        Optional second style reference ID
 *     --story <name>       Preset story: "robot", "teen" (default: robot)
 *     --skip-prestep       Skip LLM optimization, use raw moment description
 *     --skip-tti           Skip TTI generation, only show prompts
 *     --model <name>       LLM model for optimization (default: superBudget tier — currently gemini-3.1-flash-lite-preview)
 *     --no-char-refs       Disable character reference images (standard mode)
 *     --moment-index <n>   Only generate image for moment at index N (default: all)
 *
 *   Examples:
 *     # Full pipeline with style refs + character refs
 *     npx tsx scripts/test-section-image-pipeline.ts --style pixel-art --style2 whimsical-folk
 *
 *     # Only style refs, no character refs (landscape/atmosphere mode)
 *     npx tsx scripts/test-section-image-pipeline.ts --style pencil-sketch --no-char-refs
 *
 *     # No style refs, only character refs
 *     npx tsx scripts/test-section-image-pipeline.ts --style none
 *
 *     # Prompt-only mode (no TTI cost)
 *     npx tsx scripts/test-section-image-pipeline.ts --skip-tti
 *
 *     # Single moment
 *     npx tsx scripts/test-section-image-pipeline.ts --moment-index 0 --style pixel-art
 *
 * ============================================================================
 * COST
 * ============================================================================
 *
 *   Step 1 (optimize):  ~$0.002 per moment (superBudget tier)
 *   Step 2 (TTI):       ~$0.04  per moment (gemini-flash-image)
 *   Full run (3 moments): ~$0.13
 *
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { TTIService, GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';
import type { TTIRequest } from '@loonylabs/tti-middleware';
import { LLMService, LLMProvider } from '@loonylabs/llm-middleware';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STYLE_REF_DIR = path.join(__dirname, '../output/style-references');
const CHAR_REF_DIR = path.join(__dirname, '../output/char-refs');
const OUTPUT_DIR = path.join(__dirname, '../output/test-section-pipeline');

// =============================================================================
// Environment
// =============================================================================

loadEnv();

function loadEnv() {
  for (const name of ['.env', '.env.local']) {
    const envPath = path.join(__dirname, '..', name);
    if (!fs.existsSync(envPath)) continue;
    fs.readFileSync(envPath, 'utf8').split('\n').forEach((rawLine) => {
      const line = rawLine.replace(/\r$/, '');
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^['"](.*)['"]$/, '$1');
        if (!process.env[key]) process.env[key] = value;
      }
    });
  }
}

// =============================================================================
// LLM Helper
// =============================================================================

async function callLLM(
  systemMessage: string,
  userMessage: string,
  model: string,
  debugContext: string
): Promise<string> {
  const llmService = new LLMService();
  const response = await llmService.callWithSystemMessage(userMessage, systemMessage, {
    model,
    temperature: 0.7,
    maxTokens: 4096,
    provider: LLMProvider.VERTEX_AI,
    region: 'europe-west1',
    reasoningEffort: 'none',
    debugContext,
  });

  if (!response) throw new Error('LLM returned null');

  const rawMessage = (response as any).message;
  const content: string =
    typeof rawMessage === 'string' ? rawMessage :
    typeof rawMessage?.content === 'string' ? rawMessage.content :
    (response as any).content || (response as any).text || '';

  if (!content) throw new Error('LLM returned empty content');
  return content;
}

function parseJsonResponse(raw: string): any {
  const clean = raw.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  return JSON.parse(clean);
}

// =============================================================================
// Test Data - Moments + Characters (mirrors Export Studio input)
// =============================================================================

interface CharacterRef {
  id: string;
  name: string;
  visualDescription: string;
  /** Filename in output/char-refs/ */
  refImageFile: string;
}

interface TestMoment {
  id: string;
  title: string;
  momentDescription: string;
  visualElements?: string[];
  mood?: string;
  characterIds: string[];
}

interface TestStory {
  title: string;
  language: 'de' | 'en';
  styleTags: string[];
  characters: CharacterRef[];
  moments: TestMoment[];
}

const TEST_STORIES: Record<string, TestStory> = {
  robot: {
    title: 'Ulrich und der Sternenstaub',
    language: 'de',
    styleTags: ['whimsical', 'fantastical'],
    characters: [
      {
        id: 'char-ulrich',
        name: 'Ulrich',
        visualDescription:
          'Ein kleiner, runder Roboter mit einem glatten, metallischen Gehäuse in einem freundlichen, hellen Farbton. Seine Augen sind zwei leuchtende Linsen, die Neugier und Aufregung widerspiegeln. Kleine, ausfahrbare Gliedmaßen ermöglichen ihm Bewegungen.',
        refImageFile: 'robot-pixel-art.png',
      },
      {
        id: 'char-kristallwesen',
        name: 'Kristallwesen',
        visualDescription:
          'Ein kleines, schwebendes Wesen, das wie ein funkelnder Kristall aussieht. Es hat viele zarte, durchscheinende Tentakel, die im Licht wie Regenbogenfarben leuchten. Seine Form ist fließend und transluzent, mit einem sanften, summenden Leuchten.',
        refImageFile: 'kristallwesen-pencil-sketch.png',
      },
    ],
    moments: [
      {
        id: 'moment-01',
        title: 'Der Sternenstaub',
        momentDescription:
          'Ulrich steht auf dem violetten Planeten und streckt seine kleinen Metallarme nach den glitzernden Sternenstaubkörnchen aus, die im Weltall tanzen. Seine Augen leuchten vor Neugier. Im Hintergrund schwebt sein Raumschiff.',
        visualElements: ['violetter Planet', 'glitzernder Sternenstaub', 'Raumschiff im Hintergrund'],
        mood: 'Staunen und Neugier',
        characterIds: ['char-ulrich'],
      },
      {
        id: 'moment-02',
        title: 'Begegnung mit den Kristallwesen',
        momentDescription:
          'Ulrich steht auf dem violetten Planeten, umgeben von mehreren schimmernden Kristallwesen, die neugierig um ihn herumschwirren. Eines der Wesen tippt mit einem zarten Tentakel in eine Richtung. Die violetten Gräser schimmern im Licht der fernen Sonnen.',
        visualElements: ['violette Gräser', 'schwebende Kristallwesen', 'ferne Sonnen'],
        mood: 'Hoffnung und Neugier',
        characterIds: ['char-ulrich', 'char-kristallwesen'],
      },
      {
        id: 'moment-03',
        title: 'Der leuchtende Pfad',
        momentDescription:
          'Ein heller, funkelnder Pfad erscheint vor Ulrich, der wie von den Sternen selbst gemalt wirkt. Am Ende des Pfades steht Ulrichs vertrautes Raumschiff. Die Kristallwesen summen leise neben ihm.',
        visualElements: ['leuchtender Pfad', 'Raumschiff', 'Kristallwesen'],
        mood: 'Erleichterung und Freude',
        characterIds: ['char-ulrich', 'char-kristallwesen'],
      },
    ],
  },
  teen: {
    title: 'Mias Sommer am Meer',
    language: 'de',
    styleTags: ['digital art', 'vibrant colors', 'rich detail'],
    characters: [
      {
        id: 'char-mia',
        name: 'Mia',
        visualDescription:
          'A thoughtful 16-year-old girl with shoulder-length, tousled brown hair tucked behind one ear. She has inward-looking eyes, a slender build, and wears a light oversized sweater and jeans.',
        refImageFile: 'robot-pixel-art.png', // placeholder
      },
      {
        id: 'char-leo',
        name: 'Leo',
        visualDescription:
          'A lanky 17-year-old boy with sun-bleached messy hair and a cheeky, lopsided smile. He has tanned skin, rough salt-weathered hands, and wears a faded t-shirt and frayed shorts.',
        refImageFile: 'kristallwesen-pencil-sketch.png', // placeholder
      },
    ],
    moments: [
      {
        id: 'moment-01',
        title: 'Am Leuchtturm',
        momentDescription:
          'Mia und Leo sitzen nebeneinander auf einem verwitterten Felsen vor dem alten Leuchtturm. Leo starrt aufs Meer, Mia blickt ihn von der Seite an. Die Abendsonne taucht die Szene in warmes Licht.',
        visualElements: ['alter Leuchtturm', 'Felsen', 'Meer', 'Abendsonne'],
        mood: 'Ruhig, nachdenklich',
        characterIds: ['char-mia', 'char-leo'],
      },
    ],
  },
};

// =============================================================================
// Step 1: Moment Prompt Optimization (mirrors GenerateMomentImagePromptUseCase)
// =============================================================================

/**
 * System message - identical to generate-moment-prompt.prompts.ts
 */
function getMomentPromptSystemMessage(): string {
  return `You are an expert at creating image generation prompts for book illustrations. Your task is to transform scene descriptions into optimized, narrative prompts for AI image models (like Gemini Flash Image).

CORE PRINCIPLE:
A narrative, descriptive paragraph will ALWAYS produce better images than a list of disconnected keywords.

RULES FOR THE PERFECT TTI PROMPT:

1. STATIC SCENE ONLY
   - Describe ONE frozen moment - a single snapshot in time
   - Use present continuous for ongoing actions ("is tumbling", "stands gazing", "reaches out")
   - NEVER use temporal words: "suddenly", "then", "next", "meanwhile", "as", "when"
   - NEVER describe movement sequences or changes

2. NARRATIVE PROSE
   - Write as flowing, descriptive text - NOT bullet points or lists
   - Start with the main subject and their current pose/action
   - Weave details naturally into sentences

3. CHARACTER INTEGRATION
   - Use the EXACT character names provided
   - Integrate their visual descriptions NATURALLY into the scene
   - Show what each character is DOING (pose, expression, gesture, interaction)
   - Example: "A small fluffy rabbit named Todd tumbles through the hatch, his wet fur dripping..."

4. SCENE COMPOSITION
   - Include environment, setting, and background
   - Describe lighting and atmosphere
   - Mention key objects that frame the scene

5. STYLE INTEGRATION
   - End with style instructions naturally integrated
   - Combine style tags into flowing description

6. LENGTH & CLARITY
   - Maximum 150 words
   - Every word should contribute to the visual
   - Be specific but not overly complex

OUTPUT FORMAT: JSON only with the optimized prompt.`;
}

/**
 * User message - mirrors buildGenerateMomentImagePromptUserMessage from prompts file
 */
function buildMomentPromptUserMessage(
  moment: TestMoment,
  characters: CharacterRef[],
  styleTags: string[],
  storyTitle: string
): string {
  const characterContext = characters.length > 0
    ? characters.map(c => `- "${c.name}": ${c.visualDescription}`).join('\n')
    : 'No named characters in this scene.';

  const styleInstruction = styleTags.length > 0
    ? styleTags.join(', ')
    : 'detailed illustration';

  const visualElementsContext = moment.visualElements?.length
    ? `\nVISUAL ELEMENTS (integrate naturally): ${moment.visualElements.join(', ')}`
    : '';
  const moodContext = moment.mood
    ? `\nMOOD/ATMOSPHERE (convey through description): ${moment.mood}`
    : '';

  return `Transform this scene into an optimized TTI prompt.
STORY: "${storyTitle}"

CHARACTERS (use exact names, integrate visual descriptions):
${characterContext}

ORIGINAL SCENE DESCRIPTION:
${moment.momentDescription}
${visualElementsContext}
${moodContext}

STYLE TO APPLY:
${styleInstruction}

Create a single, flowing narrative prompt that:
1. Describes a FROZEN MOMENT (no movement sequences)
2. Uses the exact character names
3. Integrates character visual descriptions naturally
4. Includes setting, lighting, and atmosphere
5. Ends with style instructions
6. Maximum 150 words

Respond with JSON:
{
  "prompt": "The complete, optimized TTI prompt as narrative prose",
  "mentionedCharacters": ["names", "of", "characters", "in", "prompt"]
}`;
}

async function runMomentOptimization(
  moment: TestMoment,
  characters: CharacterRef[],
  styleTags: string[],
  storyTitle: string,
  model: string
): Promise<{ prompt: string; mentionedCharacters: string[] }> {
  console.log(`\n📝 Step 1: Optimizing moment prompt "${moment.title}"...`);

  const raw = await callLLM(
    getMomentPromptSystemMessage(),
    buildMomentPromptUserMessage(moment, characters, styleTags, storyTitle),
    model,
    `pipeline-optimize-moment-${moment.id}`
  );

  const parsed = parseJsonResponse(raw);
  if (!parsed.prompt) throw new Error('Missing prompt field in LLM response');

  let prompt = parsed.prompt as string;
  if (prompt.length > 1500) {
    prompt = prompt.substring(0, 1500);
    console.log(`   ⚠️  Prompt trimmed to 1500 chars`);
  }

  console.log(`   ✅ Optimized prompt (${prompt.length} chars)`);
  return { prompt, mentionedCharacters: parsed.mentionedCharacters || [] };
}

// =============================================================================
// Step 2: Style Ref Header + Character Ref Mapping + TTI
// =============================================================================

/**
 * Builds the style reference header - mirrors section-image route's buildStyleReferenceHeader()
 * Adapts text based on refCount (1 or 2).
 */
function buildStyleReferenceHeader(styleRefCount: number): string {
  if (styleRefCount === 0) return '';

  const indexWords = ['FIRST', 'SECOND'];
  const plural = styleRefCount > 1;
  const refWord = plural
    ? `${indexWords.slice(0, styleRefCount).join(' and ')} reference images`
    : 'FIRST reference image';

  let header = `Draw the following in the EXACT art style shown in the ${refWord}.
The reference image${plural ? 's' : ''} define${plural ? '' : 's'} the target art style only:
- DO copy: line work, coloring technique, shading, texture, overall aesthetic
- DO NOT copy: characters, objects, or scene content from the reference${plural ? 's' : ''}`;

  if (plural) {
    header += `
- you MUST use both reference images as style guides.
- you MUST make use of both styles from the reference images in equal proportions.
- do NOT overweight the first reference image over the second one.
- make sure you have used the style from the second reference image as much as from the first one.`;
  }

  return header;
}

/**
 * Builds Raw Mode prompt with character reference mapping.
 * Mirrors section-image route's buildRawModePrompt().
 *
 * Reference image order: [style refs...] [character refs...]
 * Index words:           FIRST, SECOND,   THIRD, FOURTH, ...
 */
function buildRawModePrompt(
  characterRefs: CharacterRef[],
  optimizedPrompt: string,
  styleRefCount: number
): string {
  const indexWords = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH'];
  const offset = styleRefCount;

  const parts: string[] = [];

  if (styleRefCount > 0) {
    parts.push(buildStyleReferenceHeader(styleRefCount));
  }

  const characterMapping = characterRefs
    .map((char, index) => {
      const adjustedIndex = index + offset;
      const indexWord = indexWords[adjustedIndex] || `reference image ${adjustedIndex + 1}`;
      return `- "${char.name}" = ${indexWord} reference image`;
    })
    .join('\n');

  if (characterMapping) {
    parts.push(`CHARACTER REFERENCE IMAGES:\n${characterMapping}`);
  }

  parts.push(optimizedPrompt);

  return parts.join('\n\n').trim();
}

/**
 * Builds Standard Mode prompt (no character refs, optional style refs).
 */
function buildStandardModePrompt(optimizedPrompt: string, styleRefCount: number): string {
  if (styleRefCount > 0) {
    return `${buildStyleReferenceHeader(styleRefCount)}\n\n${optimizedPrompt}`;
  }
  return optimizedPrompt;
}

function buildFallbackPrompt(moment: TestMoment, styleTags: string[]): string {
  const styleStr = styleTags.length > 0 ? styleTags.join(', ') : 'detailed illustration';
  return `${moment.momentDescription}\n${styleStr}.\nHigh quality, detailed illustration.`;
}

// =============================================================================
// Image Loading
// =============================================================================

function loadStyleReference(styleId: string): { base64: string; mimeType: string } | null {
  if (styleId === 'none') return null;
  const filePath = path.join(STYLE_REF_DIR, `${styleId}.png`);
  if (!fs.existsSync(filePath)) {
    console.error(`Style reference not found: ${filePath}`);
    return null;
  }
  return { base64: fs.readFileSync(filePath).toString('base64'), mimeType: 'image/png' };
}

function loadCharacterRefImage(filename: string): { base64: string; mimeType: string } | null {
  const filePath = path.join(CHAR_REF_DIR, filename);
  if (!fs.existsSync(filePath)) {
    console.error(`Character ref image not found: ${filePath}`);
    return null;
  }
  return { base64: fs.readFileSync(filePath).toString('base64'), mimeType: 'image/png' };
}

function createTTIService(): TTIService {
  const service = new TTIService();
  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) { console.error('GOOGLE_CLOUD_PROJECT not set'); process.exit(1); }
  service.registerProvider(new GoogleCloudTTIProvider({ projectId, region: 'europe-west4' }));
  return service;
}

async function generateImage(
  ttiService: TTIService,
  prompt: string,
  referenceImages: Array<{ base64: string; mimeType: string }>,
  outputPath: string
): Promise<{ durationMs: number }> {
  console.log(`   📦 TTI Request: ${referenceImages.length} reference image(s)`);
  for (let i = 0; i < referenceImages.length; i++) {
    const sizeKB = Math.round(referenceImages[i].base64.length * 3 / 4 / 1024);
    console.log(`      [${i}] ${referenceImages[i].mimeType}, ~${sizeKB} KB`);
  }

  const request: TTIRequest = {
    prompt,
    model: 'gemini-flash-image',
    aspectRatio: '3:2',
    retry: true,
    referenceImages: referenceImages.map((ref) => ({ base64: ref.base64, mimeType: ref.mimeType })),
  };

  const startTime = Date.now();
  const response = await ttiService.generate(request);
  const durationMs = Date.now() - startTime;
  const imageData = response.images[0]?.base64;
  if (!imageData) throw new Error('No image data in TTI response');
  fs.writeFileSync(outputPath, Buffer.from(imageData, 'base64'));
  return { durationMs };
}

// =============================================================================
// CLI
// =============================================================================

interface CLIArgs {
  styleId: string;
  styleId2?: string;
  storyKey: string;
  skipPreStep: boolean;
  skipTTI: boolean;
  model: string;
  noCharRefs: boolean;
  momentIndex?: number;
}

function parseCLI(): CLIArgs {
  const args = process.argv.slice(2);
  const result: CLIArgs = {
    styleId: 'pencil-sketch',
    storyKey: 'robot',
    skipPreStep: false,
    skipTTI: false,
    model: 'gemini-3.1-flash-lite-preview',
    noCharRefs: false,
  };
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--style': result.styleId = args[++i]; break;
      case '--style2': result.styleId2 = args[++i]; break;
      case '--story': result.storyKey = args[++i]; break;
      case '--skip-prestep': result.skipPreStep = true; break;
      case '--skip-tti': result.skipTTI = true; break;
      case '--model': result.model = args[++i]; break;
      case '--no-char-refs': result.noCharRefs = true; break;
      case '--moment-index': result.momentIndex = parseInt(args[++i], 10); break;
    }
  }
  return result;
}

// =============================================================================
// Main Pipeline
// =============================================================================

interface MomentResult {
  title: string;
  momentDescription: string;
  characterNames: string[];
  optimizedPrompt: string;
  finalPrompt: string;
  mode: 'raw' | 'standard';
  styleRefCount: number;
  charRefCount: number;
  outputFile?: string;
  durationMs?: number;
}

async function main() {
  const cli = parseCLI();

  const story = TEST_STORIES[cli.storyKey];
  if (!story) {
    console.error(`Unknown story: ${cli.storyKey}. Available: ${Object.keys(TEST_STORIES).join(', ')}`);
    process.exit(1);
  }

  console.log('='.repeat(70));
  console.log('Section Image Pipeline - Full E2E Test');
  console.log('='.repeat(70));
  console.log(`Story:      "${story.title}" (${story.moments.length} moments)`);
  console.log(`Style:      ${cli.styleId}${cli.styleId2 ? ` + ${cli.styleId2}` : ''}`);
  console.log(`Tags:       ${story.styleTags.join(', ')}`);
  console.log(`Model:      ${cli.model}`);
  console.log(`Char Refs:  ${cli.noCharRefs ? '❌ disabled' : '✅ enabled'}`);
  console.log(`Steps:      ${cli.skipPreStep ? '❌' : '✅'} Optimize  ${cli.skipTTI ? '❌' : '✅'} Generate`);
  console.log('='.repeat(70));

  // Load style references
  const styleRefs: Array<{ base64: string; mimeType: string }> = [];
  if (cli.styleId !== 'none') {
    const ref1 = loadStyleReference(cli.styleId);
    if (ref1) styleRefs.push(ref1);
  }
  if (cli.styleId2) {
    const ref2 = loadStyleReference(cli.styleId2);
    if (ref2) styleRefs.push(ref2);
  }
  console.log(`\n📎 Style references loaded: ${styleRefs.length}`);

  // Load character reference images
  const charRefImages = new Map<string, { base64: string; mimeType: string }>();
  if (!cli.noCharRefs) {
    for (const char of story.characters) {
      const img = loadCharacterRefImage(char.refImageFile);
      if (img) {
        charRefImages.set(char.id, img);
        console.log(`📎 Char ref loaded: ${char.name} (${char.refImageFile})`);
      } else {
        console.warn(`⚠️  Char ref missing: ${char.name} (${char.refImageFile})`);
      }
    }
  }

  // Filter moments
  let moments = story.moments;
  if (cli.momentIndex !== undefined) {
    if (cli.momentIndex >= moments.length) {
      console.error(`Moment index ${cli.momentIndex} out of range (${moments.length} moments)`);
      process.exit(1);
    }
    moments = [moments[cli.momentIndex]];
    console.log(`\n🎯 Filtering to moment #${cli.momentIndex}: ${moments[0].title}`);
  }

  // Prepare output
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);

  const results: MomentResult[] = [];
  let ttiService: TTIService | null = null;

  for (let i = 0; i < moments.length; i++) {
    const moment = moments[i];

    // Resolve characters for this moment
    const momentChars = moment.characterIds
      .map(id => story.characters.find(c => c.id === id))
      .filter((c): c is CharacterRef => c !== undefined);

    // Determine which character refs we actually have images for
    const availableCharRefs = cli.noCharRefs
      ? []
      : momentChars.filter(c => charRefImages.has(c.id));

    const hasCharRefs = availableCharRefs.length > 0;
    const mode = hasCharRefs ? 'raw' : 'standard';

    console.log(`\n${'─'.repeat(70)}`);
    console.log(`Moment ${i + 1}/${moments.length}: ${moment.title} [${mode} mode]`);
    console.log(`  Characters: ${momentChars.map(c => c.name).join(', ') || '(none)'}`);
    console.log(`  Char refs:  ${availableCharRefs.map(c => c.name).join(', ') || '(none)'}`);
    console.log(`  Style refs: ${styleRefs.length}`);
    console.log(`${'─'.repeat(70)}`);

    // Step 1: Optimize moment prompt
    let optimizedPrompt: string;
    if (cli.skipPreStep) {
      optimizedPrompt = buildFallbackPrompt(moment, story.styleTags);
      console.log(`\n⏭️  Step 1 skipped. Using fallback prompt.`);
    } else {
      const result = await runMomentOptimization(
        moment,
        momentChars,
        story.styleTags,
        story.title,
        cli.model
      );
      optimizedPrompt = result.prompt;
    }

    console.log(`\n--- Optimized Prompt ---`);
    console.log(optimizedPrompt);

    // Step 2: Build final prompt
    let finalPrompt: string;
    if (hasCharRefs) {
      finalPrompt = buildRawModePrompt(availableCharRefs, optimizedPrompt, styleRefs.length);
    } else {
      finalPrompt = buildStandardModePrompt(optimizedPrompt, styleRefs.length);
    }

    console.log(`\n--- Final Prompt (${finalPrompt.length} chars, ${mode} mode) ---`);
    console.log(finalPrompt);

    // Build reference image array: [style refs...] [char refs...]
    const allRefImages: Array<{ base64: string; mimeType: string }> = [...styleRefs];
    if (hasCharRefs) {
      for (const char of availableCharRefs) {
        const img = charRefImages.get(char.id)!;
        allRefImages.push(img);
      }
    }

    console.log(`\n--- Reference Images Order ---`);
    for (let j = 0; j < allRefImages.length; j++) {
      const indexWords = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH'];
      const sizeKB = Math.round(allRefImages[j].base64.length * 3 / 4 / 1024);
      const label = j < styleRefs.length
        ? `STYLE REF ${j + 1}`
        : `CHAR REF: ${availableCharRefs[j - styleRefs.length]?.name}`;
      console.log(`   [${j}] ${indexWords[j] || j} = ${label} (~${sizeKB} KB)`);
    }

    const momentResult: MomentResult = {
      title: moment.title,
      momentDescription: moment.momentDescription,
      characterNames: momentChars.map(c => c.name),
      optimizedPrompt,
      finalPrompt,
      mode,
      styleRefCount: styleRefs.length,
      charRefCount: availableCharRefs.length,
    };

    if (!cli.skipTTI) {
      const slug = moment.title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
      const outputPath = path.join(OUTPUT_DIR, `${timestamp}-${cli.storyKey}-${slug}-${cli.styleId}.png`);

      if (fs.existsSync(outputPath)) {
        console.log(`\n⏭️  Image exists: ${path.basename(outputPath)}`);
        momentResult.outputFile = path.basename(outputPath);
      } else {
        console.log(`\n🎨 Step 2: Generating image for "${moment.title}"...`);
        if (!ttiService) ttiService = createTTIService();
        try {
          const { durationMs } = await generateImage(ttiService, finalPrompt, allRefImages, outputPath);
          momentResult.outputFile = path.basename(outputPath);
          momentResult.durationMs = durationMs;
          console.log(`   ✅ Done in ${durationMs}ms → ${momentResult.outputFile}`);
        } catch (err) {
          console.error(`   ❌ TTI failed:`, err instanceof Error ? err.message : err);
        }

        // Rate limit between images
        if (i < moments.length - 1) {
          console.log('   ⏳ Rate limit delay (25s)...');
          await new Promise((r) => setTimeout(r, 25000));
        }
      }
    } else {
      console.log(`\n⏭️  Step 2 skipped (--skip-tti)`);
    }

    results.push(momentResult);
  }

  // Write results summary
  const summaryPath = path.join(OUTPUT_DIR, `${timestamp}-${cli.storyKey}-results.md`);
  const lines = [
    '# Section Image Pipeline - Full E2E Results',
    '',
    `**Date**: ${new Date().toISOString()}`,
    `**Story**: ${story.title}`,
    `**Style**: ${cli.styleId}${cli.styleId2 ? ` + ${cli.styleId2}` : ''}`,
    `**Tags**: ${story.styleTags.join(', ')}`,
    `**Model**: ${cli.model}`,
    `**Char Refs**: ${cli.noCharRefs ? 'disabled' : 'enabled'}`,
    `**Steps**: Optimize=${!cli.skipPreStep} | Generate=${!cli.skipTTI}`,
    '',
  ];

  for (const r of results) {
    lines.push(`## ${r.title}`);
    lines.push('');
    lines.push(`**Mode**: ${r.mode} | **Style Refs**: ${r.styleRefCount} | **Char Refs**: ${r.charRefCount}`);
    if (r.outputFile) lines.push(`**Image**: ${r.outputFile}`);
    if (r.durationMs) lines.push(`**TTI Duration**: ${r.durationMs}ms`);
    lines.push(`**Characters**: ${r.characterNames.join(', ') || '(none)'}`);
    lines.push('');
    lines.push('### Moment Description (input)');
    lines.push('```');
    lines.push(r.momentDescription);
    lines.push('```');
    lines.push('');
    lines.push('### Optimized Prompt (from LLM)');
    lines.push('```');
    lines.push(r.optimizedPrompt);
    lines.push('```');
    lines.push('');
    lines.push('### Final Prompt (sent to TTI)');
    lines.push('```');
    lines.push(r.finalPrompt);
    lines.push('```');
    lines.push('');
  }

  fs.writeFileSync(summaryPath, lines.join('\n'));

  console.log(`\n${'='.repeat(70)}`);
  console.log('PIPELINE COMPLETE');
  console.log(`${'='.repeat(70)}`);
  console.log(`Summary: ${summaryPath}`);
  console.log(`Images:  ${OUTPUT_DIR}`);
  for (const r of results) {
    console.log(`  ${r.outputFile ? '✅' : '📝'} ${r.title} [${r.mode}]: ${r.outputFile || '(prompt only)'}`);
  }
  console.log('='.repeat(70));
}

main().catch((err) => {
  console.error('Pipeline failed:', err);
  process.exit(1);
});
