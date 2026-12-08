/**
 * ============================================================================
 * E2E Test: Character Image Pipeline (Full Flow)
 * ============================================================================
 *
 * Tests the COMPLETE character image generation pipeline as used in Export Studio:
 *
 *   Step 1: Extract Characters from section text (ExtractCharactersUnifiedUseCase)
 *   Step 2: Generate optimized portrait prompt (GenerateCharacterImagePromptUseCase)
 *   Step 3: Build final prompt with style-ref header + TTI generation
 *
 * Input: Raw section text (like the Export Studio receives)
 * Output: Character images with full prompt chain documented
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/test-character-image-pipeline.ts [options]
 *
 *   Options:
 *     --style <id>         Style reference ID (default: pencil-sketch)
 *     --style2 <id>        Optional second style reference ID
 *     --story <name>       Preset story: "robot", "teen" (default: robot)
 *     --skip-extract       Skip step 1, use preset character data directly
 *     --skip-prestep       Skip step 2, use raw visualDescription
 *     --skip-tti           Skip step 3, only show prompts
 *     --model <name>       LLM model for all steps (default: superBudget tier — currently gemini-3.1-flash-lite-preview)
 *     --lang <de|en>       Language for extraction (default: de)
 *     --char-index <n>     Only generate image for character at index N (default: all)
 *
 *   Examples:
 *     # Full pipeline: section text → character extraction → prompt → image
 *     npx tsx scripts/test-character-image-pipeline.ts --style pencil-sketch
 *
 *     # Skip TTI, just check extraction + prompt quality
 *     npx tsx scripts/test-character-image-pipeline.ts --skip-tti
 *
 *     # Skip extraction, use preset character, just test prompt + image
 *     npx tsx scripts/test-character-image-pipeline.ts --skip-extract --skip-tti
 *
 *     # Full pipeline with specific style
 *     npx tsx scripts/test-character-image-pipeline.ts --story robot --style watercolor-nature
 * 
 *     # Full flow with 2 style references + image generation
 *     npx tsx scripts/test-character-image-pipeline.ts --style pencil-sketch --style2 watercolor-nature --story robot --char-index 0
 *
 * ============================================================================
 * COST
 * ============================================================================
 *
 *   Step 1 (extract):   ~$0.002 (superBudget tier, ~2k input tokens)
 *   Step 2 (prompt):    ~$0.001 per character
 *   Step 3 (TTI):       ~$0.04  per character (gemini-flash-image)
 *   Full run (2 chars): ~$0.09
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
const OUTPUT_DIR = path.join(__dirname, '../output/test-character-pipeline');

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
// Test Stories (section text input - mirrors Export Studio)
// =============================================================================

interface TestStory {
  title: string;
  language: 'de' | 'en';
  sections: Array<{ title: string; content: string }>;
  styleTags: string[];
}

const TEST_STORIES: Record<string, TestStory> = {
  robot: {
    title: 'Ulrich und der Sternenstaub',
    language: 'de',
    styleTags: ['whimsical', 'fantastical'],
    sections: [
      {
        title: 'Der kleine Roboter',
        content: `Ulrich war ein kleiner Roboter, dessen Gehäuse vor Neugier auf das Leben nur so summte. Heute war ein ganz besonderer Tag, denn Ulrich wurde sechs Jahre alt und sein Herz pochte aufgeregt wie ein kleiner Kolibri. Sein Zuhause war ein gemütliches Raumschiff, das durch die unendliche Galaxie schwebte, vorbei an Nebeln, die wie bunte Zuckerwatte aussahen. Plötzlich erblickte Ulrich etwas Wunderbares: winzige, glitzernde Sternenstaubkörnchen tanzten im Weltall wie winzige Diamanten. „Oh, schau mal!", piepste Ulrich voller Bewunderung und vergaß für einen Moment, dass er unter Aufsicht bleiben sollte. Er hüpfte aus seinem Schiff auf einen weichen, violetten Planeten. Die Luft duftete süß wie reife Beeren, und die Gräser schimmerten im sanften Licht. Doch so schnell wie der Sternenstaub erschienen war, so schnell verschwand er auch wieder. Ulrich blickte sich um. Er war allein. Ein leises, besorgtes Summen begann in seinem Inneren.`,
      },
      {
        title: 'Die Kristallwesen',
        content: `Ulrichs kleine Lichter blinkten unsicher. Wo war er nur hingekommen? Die süße Beerenduft-Luft schien plötzlich kälter, und die violetten Gräser wirkten nicht mehr so freundlich. „Hallo?", piepste Ulrich leise, seine Stimme klang dünn. Da bemerkte er sie: kleine, schimmernde Wesen, die wie funkelnde Kristalle durch die Luft schwebten. Sie hatten viele zarte Tentakel, die im Licht der fernen Sonnen wie Regenbogenfarben leuchteten. Ein sanftes Zischen und Summen erfüllte die Luft, wie kleine Glocken, die im Wind läuten. Sie schienen Ulrich zu sehen und schwirrten neugierig um ihn herum. Eines der Kristallwesen tippte mit einem Tentakel in eine Richtung. „Wollt ihr mir helfen?", fragte Ulrich hoffnungsvoll. Die Wesen summten zustimmend und zogen langsam davon. Ulrich folgte ihnen. Sie führten ihn tiefer in den seltsamen Wald, doch der Weg wurde immer verwirrender. „Bist du sicher, dass das der richtige Weg ist?", fragte Ulrich besorgt. Er fühlte sich immer kleiner und verloren. Würde Ulrich jemals wieder sein warmes Raumschiff sehen?`,
      },
      {
        title: 'Der Weg nach Hause',
        content: `Ulrich verstand, dass die Kristallwesen ihm nicht ganz den Weg zum Raumschiff zeigen konnten. Er hatte ihnen nur vom Sternenstaub erzählt, aber nicht, dass er sich auch verirrt hatte. Mit einem kleinen Seufzer, der wie ein leises Piepsen klang, sagte Ulrich: „Ich habe den Sternenstaub verloren, aber ich habe auch den Weg zurück vergessen." Die Kristallwesen schienen ihn zu verstehen. Sie summten leise und führten Ulrich zu einer Stelle, wo plötzlich ein heller, leuchtender Pfad vor ihm erschien. Dieser funkelnde Weg war wie von den Sternen selbst gemalt. Ulrich folgte ihm mit großen Schritten, und siehe da: Vor ihm stand sein vertrautes Raumschiff. Seine Besatzung kam ihm sofort entgegen, ihre Lichter blinkten vor Erleichterung. Ulrich wusste nun, dass Ehrlichkeit, selbst wenn sie von einem kleinen verlorenen Sternenstaub handelte, der beste Weg war, um wieder sicher nach Hause zu finden. Er kuschelte sich an die warme Hülle seines Schiffes.`,
      },
    ],
  },
  teen: {
    title: 'Mias Sommer am Meer',
    language: 'de',
    styleTags: ['digital art', 'vibrant colors', 'rich detail'],
    sections: [
      {
        title: 'Die Ankunft',
        content: `Mia lehnte ihre Stirn gegen das kühle Autofenster und beobachtete, wie die Landschaft sich veränderte. Sanfte grüne Hügel wichen kargen Dünen unter einem weiten, blassen Himmel. Sie war sechzehn, und dieser Sommer fühlte sich anders an als alle zuvor. Ihre Eltern hatten beschlossen, drei Monate in dem alten Strandhaus ihrer Großmutter zu verbringen – einem Ort, den Mia seit ihrer Kindheit nicht mehr besucht hatte. „Wir sind fast da", sagte ihre Mutter vom Fahrersitz. Mia antwortete nicht. Sie dachte an ihre Freunde in der Stadt, an die Abende am Fluss, an alles, was sie zurückgelassen hatte. Das Haus stand am Ende eines sandigen Weges, umgeben von Strandhafer und dem ständigen Rauschen der Wellen.`,
      },
      {
        title: 'Der alte Leuchtturm',
        content: `Am nächsten Morgen lief Mia barfuß über den kühlen Sand. Die Luft roch nach Salz und Freiheit. Am Ende der Bucht ragte ein alter Leuchtturm auf, verwittert und stumm. Dort traf sie Leo – einen Jungen mit sonnengebleichten Haaren und einem verschmitzten Lächeln, der auf einem Felsen saß und ins Meer starrte. „Der Leuchtturm funktioniert nicht mehr, falls du das wissen wolltest", sagte er, ohne sich umzudrehen. Leo war siebzehn, trug ein verblichenes T-Shirt und zerschlissene Shorts, und seine Hände waren von Salzwasser rau. Er lebte das ganze Jahr hier und kannte jeden Stein, jede Strömung. Mia setzte sich neben ihn, und zum ersten Mal seit Wochen sprach sie mit jemandem, der nicht versuchte, sie aufzumuntern.`,
      },
    ],
  },
};

// Preset characters for --skip-extract mode
interface ExtractedCharacter {
  name: string;
  visualDescription: string;
  details?: {
    appearance: string;
    clothing: string;
    distinctiveFeatures: string;
    age: string;
    personality: string;
  };
}

const PRESET_CHARACTERS: Record<string, ExtractedCharacter[]> = {
  robot: [
    {
      name: 'Ulrich',
      visualDescription:
        'Ein kleiner, rundlicher Roboter mit einem glänzenden silbernen Gehäuse und großen, leuchtenden blauen Augen. ' +
        'Er hat kurze, stummelförmige Arme und Beine und kleine blinkende Lichter auf seiner Brust. ' +
        'Seine Antenne auf dem Kopf wippt neugierig hin und her.',
      details: {
        appearance: 'Rundliches, silbernes Metallgehäuse, große leuchtende blaue Augen, kurze Stummelarme',
        clothing: 'Kein Kleidung, blankes Metallgehäuse mit Nieten',
        distinctiveFeatures: 'Blinkende Lichter auf der Brust, wippende Antenne auf dem Kopf',
        age: '6 Jahre (Roboter)',
        personality: 'Neugierig nach vorne gebeugte Haltung, große staunende Augen',
      },
    },
    {
      name: 'Kristallwesen',
      visualDescription:
        'Ein kleines, schwebendes Wesen, das wie ein funkelnder Kristall aussieht. Es hat viele zarte, ' +
        'durchscheinende Tentakel, die im Licht wie Regenbogenfarben leuchten. Seine Form ist fließend ' +
        'und transluzent, mit einem sanften, summenden Leuchten.',
      details: {
        appearance: 'Kristalline, durchscheinende Form, leuchtende Tentakel, schwebend',
        clothing: 'Keins - kristalline Naturform',
        distinctiveFeatures: 'Regenbogen-leuchtende Tentakel, summendes Leuchten',
        age: 'Unbekannt',
        personality: 'Neugierig schwirrend, hilfsbereit, zart',
      },
    },
  ],
  teen: [
    {
      name: 'Mia',
      visualDescription:
        'A thoughtful 16-year-old girl with shoulder-length, tousled brown hair tucked behind one ear. ' +
        'She has inward-looking eyes that are slightly lowered, a slender build, and wears a light ' +
        'oversized sweater and jeans. Her posture is slightly hunched, conveying gentle melancholy.',
      details: {
        appearance: 'Shoulder-length tousled brown hair, soft features, slender build',
        clothing: 'Light oversized sweater, jeans, barefoot',
        distinctiveFeatures: 'Hair tucked behind one ear, slightly lowered gaze',
        age: '16 years',
        personality: 'Slightly hunched posture, thoughtful expression, inward gaze',
      },
    },
    {
      name: 'Leo',
      visualDescription:
        'A lanky 17-year-old boy with sun-bleached messy hair and a cheeky, lopsided smile. ' +
        'He has tanned skin, rough salt-weathered hands, and an athletic build. ' +
        'He wears a faded t-shirt and frayed shorts.',
      details: {
        appearance: 'Sun-bleached messy hair, tanned skin, athletic build',
        clothing: 'Faded t-shirt, frayed shorts',
        distinctiveFeatures: 'Rough salt-weathered hands, lopsided smile',
        age: '17 years',
        personality: 'Relaxed confident posture, cheeky grin, direct gaze',
      },
    },
  ],
};

// =============================================================================
// Step 1: Character Extraction (mirrors ExtractCharactersUnifiedUseCase)
// =============================================================================

function buildExtractionSystemMessage(mode: 'all-characters', locale: 'de' | 'en'): string {
  const core = locale === 'de'
    ? `Du bist ein visueller Charakterdesigner, spezialisiert auf Buch-Illustrationen.

Deine Aufgabe ist es, detaillierte VISUELLE Beschreibungen von Charakteren aus Geschichten zu extrahieren, die für die KI-Bildgenerierung verwendet werden können. Diese Beschreibungen müssen eine konsistente Darstellung der Charaktere in mehreren Illustrationen ermöglichen.

WICHTIGE REGELN:
1. Konzentriere dich NUR auf visuelle Details, die illustriert werden können
2. Sei spezifisch bei physischer Erscheinung, Kleidung und besonderen Merkmalen
3. Übersetze abstrakte Persönlichkeitseigenschaften in visuelle Hinweise
4. Halte Beschreibungen passend für den Illustrationsstil der Geschichte
5. Verwende einfache, konkrete visuelle Sprache

AUSGABEFORMAT: Nur JSON, kein zusätzlicher Text.`
    : `You are a visual character designer, specialized in book illustrations.

Your task is to extract detailed VISUAL descriptions of characters from stories that can be used for AI image generation. These descriptions must enable consistent character representation across multiple illustrations.

IMPORTANT RULES:
1. Focus ONLY on visual details that can be illustrated
2. Be specific about physical appearance, clothing, and distinctive features
3. Translate abstract personality traits into visual cues
4. Keep descriptions appropriate for the story's illustration style
5. Use simple, concrete visual language

OUTPUT FORMAT: Only JSON, no additional text.`;

  const modeGuidance = locale === 'de'
    ? `
EXTRAKTIONSMODUS: ALLE WICHTIGEN CHARAKTERE
- Extrahiere ALLE visuell unterscheidbaren Hauptcharaktere
- Maximum 5 Charaktere (priorisiert nach Wichtigkeit)
- Beginne mit dem Protagonisten`
    : `
EXTRACTION MODE: ALL IMPORTANT CHARACTERS
- Extract ALL visually distinguishable main characters
- Maximum 5 characters (prioritize by importance)
- Start with protagonist`;

  return `${core}\n${modeGuidance}`;
}

function buildExtractionUserMessage(story: TestStory): string {
  const locale = story.language;
  const sectionsText = story.sections
    .slice(0, 3)
    .map((s, i) => `${locale === 'de' ? 'Abschnitt' : 'Section'} ${i + 1}: "${s.title}"\n${s.content}`)
    .join('\n\n');

  const labels = locale === 'de'
    ? { title: 'TITEL DER GESCHICHTE', sections: 'ABSCHNITTE', format: 'AUSGABEFORMAT', extract: 'Extrahiere detaillierte visuelle Beschreibungen der Charaktere aus folgendem Geschichtsinhalt.' }
    : { title: 'STORY TITLE', sections: 'SECTIONS', format: 'OUTPUT FORMAT', extract: 'Extract detailed visual descriptions of characters from the following story content.' };

  const jsonSchema = `{
  "characters": [
    {
      "id": "string (generate a UUID)",
      "name": "string (character name)",
      "visualDescription": "string (2-3 sentences, detailed visual description for image generation)",
      "details": {
        "appearance": "string (physical features: hair, eyes, skin, build)",
        "clothing": "string (typical clothing)",
        "distinctiveFeatures": "string (accessories, scars, etc.)",
        "age": "string (estimated age)",
        "personality": "string (visual personality cues: posture, expression)"
      }
    }
  ]
}`;

  return `${labels.extract}

${labels.title}: ${story.title}

${labels.sections}:
${sectionsText}

${labels.format}:
Respond ONLY with valid JSON matching this schema:

${jsonSchema}`;
}

async function runExtraction(story: TestStory, model: string): Promise<ExtractedCharacter[]> {
  console.log('\n🔍 Step 1: Extracting characters from section text...');
  console.log(`   Story: "${story.title}" (${story.sections.length} sections, ${story.language})`);

  const systemMsg = buildExtractionSystemMessage('all-characters', story.language);
  const userMsg = buildExtractionUserMessage(story);

  console.log(`   System: ${systemMsg.length} chars | User: ${userMsg.length} chars`);

  const raw = await callLLM(systemMsg, userMsg, model, 'pipeline-extract-characters');
  const parsed = parseJsonResponse(raw);

  const characters: ExtractedCharacter[] = (parsed.characters || []).map((c: any) => ({
    name: c.name,
    visualDescription: c.visualDescription,
    details: c.details,
  }));

  console.log(`   ✅ Extracted ${characters.length} characters:`);
  for (const c of characters) {
    console.log(`      - ${c.name}: ${c.visualDescription.substring(0, 80)}...`);
  }

  return characters;
}

// =============================================================================
// Step 2: Character Prompt Optimization (mirrors GenerateCharacterImagePromptUseCase)
// =============================================================================

function getPromptSystemMessage(): string {
  return `You are an expert at creating optimized image generation prompts for single character portraits.

CORE TASK:
Transform a character's visual description into a clean, focused TTI prompt for generating a SINGLE CHARACTER portrait image.

CRITICAL RULES:

1. SINGLE CHARACTER ONLY
   - The output prompt must describe EXACTLY ONE character
   - REMOVE all references to other characters, companions, pets, sidekicks, or groups
   - Focus only on the physical appearance, clothing, and personality cues of the target character

2. PORTRAIT COMPOSITION
   - Full-body portrait, character standing in a neutral pose
   - Friendly, approachable expression
   - Clear view of face and outfit
   - No background or simple solid color background
   - High quality, detailed illustration

3. STYLE INTEGRATION
   - Integrate the provided style tags naturally at the end
   - Do NOT add "children's book" or any genre-specific style unless it appears in the style tags
   - Let the style tags and any style reference images define the visual style

4. DESCRIPTION QUALITY
   - Write as flowing, descriptive prose (not bullet points)
   - Be specific about physical features: hair color/style, eye color, skin tone, build
   - Include clothing details and distinctive features
   - Maximum 100 words

OUTPUT FORMAT: JSON only.
{
  "prompt": "The complete, optimized character portrait prompt"
}`;
}

function buildPromptUserMessage(character: ExtractedCharacter, styleTags: string[]): string {
  const styleInstruction = styleTags.length > 0 ? styleTags.join(', ') : 'detailed illustration';

  return `Create a single-character portrait prompt for "${character.name}".

ORIGINAL VISUAL DESCRIPTION:
${character.visualDescription}

STYLE TO APPLY:
${styleInstruction}

IMPORTANT: Extract ONLY the visual details of "${character.name}". Remove any mentions of other characters, companions, or groups.

Respond with JSON:
{
  "prompt": "Full-body portrait of [description]. Character standing in a neutral pose, friendly expression. [style]. No background or simple solid color background. High quality, detailed illustration."
}`;
}

async function runPromptOptimization(
  character: ExtractedCharacter,
  styleTags: string[],
  model: string
): Promise<string> {
  console.log(`\n📝 Step 2: Optimizing prompt for "${character.name}"...`);

  const raw = await callLLM(
    getPromptSystemMessage(),
    buildPromptUserMessage(character, styleTags),
    model,
    `pipeline-optimize-prompt-${character.name}`
  );

  const parsed = parseJsonResponse(raw);
  if (!parsed.prompt) throw new Error('Missing prompt field in LLM response');

  console.log(`   ✅ Optimized prompt (${parsed.prompt.length} chars)`);
  return parsed.prompt;
}

// =============================================================================
// Step 3: Style Ref Header + TTI
// =============================================================================

function buildStyleRefHeader(refCount: number): string {
  if (refCount === 0) return '';

  const indexWords = ['FIRST', 'SECOND'];
  const plural = refCount > 1;
  const refWord = plural
    ? `${indexWords.slice(0, refCount).join(' and ')} reference images`
    : 'FIRST reference image';

  let header = `Draw the following character in the EXACT art style shown in the ${refWord}.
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

function buildFinalPrompt(basePrompt: string, styleRefCount: number): string {
  if (styleRefCount > 0) {
    return `${buildStyleRefHeader(styleRefCount)}\n\n${basePrompt}`;
  }
  return basePrompt;
}

function buildFallbackPrompt(character: ExtractedCharacter, styleTags: string[]): string {
  const styleStr = styleTags.length > 0 ? styleTags.join(', ') : 'detailed illustration';
  return `Full-body portrait of ${character.visualDescription}.\nCharacter standing in a neutral pose, friendly expression.\n${styleStr}.\nNo background or simple solid color background.\nHigh quality, detailed illustration.`;
}

function loadStyleReference(styleId: string): { base64: string; mimeType: string } | null {
  const filePath = path.join(STYLE_REF_DIR, `${styleId}.png`);
  if (!fs.existsSync(filePath)) {
    console.error(`Style reference not found: ${filePath}`);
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
  styleRefs: Array<{ base64: string; mimeType: string }>,
  outputPath: string
): Promise<{ durationMs: number }> {
  console.log(`   📦 TTI Request: ${styleRefs.length} reference image(s)`);
  for (let i = 0; i < styleRefs.length; i++) {
    const sizeKB = Math.round(styleRefs[i].base64.length * 3 / 4 / 1024);
    console.log(`      [${i}] ${styleRefs[i].mimeType}, ~${sizeKB} KB`);
  }
  const request: TTIRequest = {
    prompt,
    model: 'gemini-flash-image',
    aspectRatio: '1:1',
    retry: true,
    referenceImages: styleRefs.map((ref) => ({ base64: ref.base64, mimeType: ref.mimeType })),
  };
  console.log(`   📦 referenceImages in request: ${request.referenceImages?.length ?? 0}`);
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
  skipExtract: boolean;
  skipPreStep: boolean;
  skipTTI: boolean;
  model: string;
  charIndex?: number;
}

function parseCLI(): CLIArgs {
  const args = process.argv.slice(2);
  const result: CLIArgs = {
    styleId: 'pencil-sketch',
    storyKey: 'robot',
    skipExtract: false,
    skipPreStep: false,
    skipTTI: false,
    model: 'gemini-3.1-flash-lite-preview',
  };
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--style': result.styleId = args[++i]; break;
      case '--style2': result.styleId2 = args[++i]; break;
      case '--story': result.storyKey = args[++i]; break;
      case '--skip-extract': result.skipExtract = true; break;
      case '--skip-prestep': result.skipPreStep = true; break;
      case '--skip-tti': result.skipTTI = true; break;
      case '--model': result.model = args[++i]; break;
      case '--char-index': result.charIndex = parseInt(args[++i], 10); break;
    }
  }
  return result;
}

// =============================================================================
// Main Pipeline
// =============================================================================

interface CharacterResult {
  name: string;
  visualDescription: string;
  optimizedPrompt: string;
  finalPrompt: string;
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
  console.log('Character Image Pipeline - Full E2E Test');
  console.log('='.repeat(70));
  console.log(`Story:    "${story.title}" (${story.sections.length} sections)`);
  console.log(`Style:    ${cli.styleId}${cli.styleId2 ? ` + ${cli.styleId2}` : ''}`);
  console.log(`Tags:     ${story.styleTags.join(', ')}`);
  console.log(`Model:    ${cli.model}`);
  console.log(`Steps:    ${cli.skipExtract ? '❌' : '✅'} Extract  ${cli.skipPreStep ? '❌' : '✅'} Optimize  ${cli.skipTTI ? '❌' : '✅'} Generate`);
  console.log('='.repeat(70));

  // Load style references
  const styleRefs: Array<{ base64: string; mimeType: string }> = [];
  const ref1 = loadStyleReference(cli.styleId);
  if (!ref1) process.exit(1);
  styleRefs.push(ref1);
  if (cli.styleId2) {
    const ref2 = loadStyleReference(cli.styleId2);
    if (ref2) styleRefs.push(ref2);
  }

  // Step 1: Extract characters
  let characters: ExtractedCharacter[];
  if (cli.skipExtract) {
    characters = PRESET_CHARACTERS[cli.storyKey] || [];
    if (characters.length === 0) {
      console.error(`No preset characters for story "${cli.storyKey}"`);
      process.exit(1);
    }
    console.log(`\n⏭️  Step 1 skipped. Using ${characters.length} preset characters.`);
  } else {
    characters = await runExtraction(story, cli.model);
  }

  // Filter to specific character if requested
  if (cli.charIndex !== undefined) {
    if (cli.charIndex >= characters.length) {
      console.error(`Character index ${cli.charIndex} out of range (${characters.length} characters)`);
      process.exit(1);
    }
    characters = [characters[cli.charIndex]];
    console.log(`\n🎯 Filtering to character #${cli.charIndex}: ${characters[0].name}`);
  }

  // Prepare output
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);

  const results: CharacterResult[] = [];
  let ttiService: TTIService | null = null;

  for (let i = 0; i < characters.length; i++) {
    const char = characters[i];
    console.log(`\n${'─'.repeat(70)}`);
    console.log(`Character ${i + 1}/${characters.length}: ${char.name}`);
    console.log(`${'─'.repeat(70)}`);
    console.log(`Visual description: ${char.visualDescription}`);
    if (char.details) {
      console.log(`Details: appearance="${char.details.appearance}", clothing="${char.details.clothing}"`);
    }

    // Step 2: Optimize prompt
    let optimizedPrompt: string;
    if (cli.skipPreStep) {
      optimizedPrompt = buildFallbackPrompt(char, story.styleTags);
      console.log(`\n⏭️  Step 2 skipped. Using fallback prompt.`);
    } else {
      optimizedPrompt = await runPromptOptimization(char, story.styleTags, cli.model);
    }

    console.log(`\n--- Optimized Prompt ---`);
    console.log(optimizedPrompt);

    // Step 3: Build final prompt + TTI
    const finalPrompt = buildFinalPrompt(optimizedPrompt, styleRefs.length);

    console.log(`\n--- Final Prompt (${finalPrompt.length} chars) ---`);
    console.log(finalPrompt);

    const result: CharacterResult = {
      name: char.name,
      visualDescription: char.visualDescription,
      optimizedPrompt,
      finalPrompt,
    };

    if (!cli.skipTTI) {
      const slug = char.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const outputPath = path.join(OUTPUT_DIR, `${timestamp}-${cli.storyKey}-${slug}-${cli.styleId}.png`);

      if (fs.existsSync(outputPath)) {
        console.log(`\n⏭️  Image exists: ${path.basename(outputPath)}`);
        result.outputFile = path.basename(outputPath);
      } else {
        console.log(`\n🎨 Step 3: Generating image for "${char.name}"...`);
        if (!ttiService) ttiService = createTTIService();
        try {
          const { durationMs } = await generateImage(ttiService, finalPrompt, styleRefs, outputPath);
          result.outputFile = path.basename(outputPath);
          result.durationMs = durationMs;
          console.log(`   ✅ Done in ${durationMs}ms → ${result.outputFile}`);
        } catch (err) {
          console.error(`   ❌ TTI failed:`, err instanceof Error ? err.message : err);
        }

        // Rate limit between images
        if (i < characters.length - 1) {
          console.log('   ⏳ Rate limit delay (25s)...');
          await new Promise((r) => setTimeout(r, 25000));
        }
      }
    } else {
      console.log(`\n⏭️  Step 3 skipped (--skip-tti)`);
    }

    results.push(result);
  }

  // Write results summary
  const summaryPath = path.join(OUTPUT_DIR, `${timestamp}-${cli.storyKey}-results.md`);
  const lines = [
    '# Character Image Pipeline - Full E2E Results',
    '',
    `**Date**: ${new Date().toISOString()}`,
    `**Story**: ${story.title}`,
    `**Style**: ${cli.styleId}${cli.styleId2 ? ` + ${cli.styleId2}` : ''}`,
    `**Tags**: ${story.styleTags.join(', ')}`,
    `**Model**: ${cli.model}`,
    `**Steps**: Extract=${!cli.skipExtract} | Optimize=${!cli.skipPreStep} | Generate=${!cli.skipTTI}`,
    '',
  ];

  for (const r of results) {
    lines.push(`## ${r.name}`);
    lines.push('');
    if (r.outputFile) lines.push(`**Image**: ${r.outputFile}`);
    if (r.durationMs) lines.push(`**TTI Duration**: ${r.durationMs}ms`);
    lines.push('');
    lines.push('### Visual Description (from extraction)');
    lines.push('```');
    lines.push(r.visualDescription);
    lines.push('```');
    lines.push('');
    lines.push('### Optimized Prompt (from LLM pre-step)');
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

  lines.push('## Source Sections');
  for (const s of story.sections) {
    lines.push(`### ${s.title}`);
    lines.push('```');
    lines.push(s.content);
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
    console.log(`  ${r.outputFile ? '✅' : '📝'} ${r.name}: ${r.outputFile || '(prompt only)'}`);
  }
  console.log('='.repeat(70));
}

main().catch((err) => {
  console.error('Pipeline failed:', err);
  process.exit(1);
});
