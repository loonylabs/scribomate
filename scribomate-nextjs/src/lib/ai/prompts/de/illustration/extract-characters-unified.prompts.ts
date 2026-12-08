/**
 * German Extract Characters Unified Prompts
 *
 * Mode-aware prompt templates for character visual extraction.
 * Supports both protagonist-focused and multi-character extraction.
 *
 * Pattern: Based on AdaptiveIdeation bookType guidance pattern.
 *
 * @module lib/ai/prompts/de/illustration/extract-characters-unified.prompts
 */

import type { CharacterExtractionMode } from '@/shared/types/tti.character.types';

/**
 * Mode-specific guidance for character extraction (German)
 */
const MODE_GUIDANCE_DE: Record<CharacterExtractionMode, string> = {
  'protagonist-plus': `
═══════════════════════════════════════════════════════════════════════════════
EXTRAKTIONS-MODUS: PROTAGONIST + SIDEKICK
═══════════════════════════════════════════════════════════════════════════════

DEINE AUFGABE:
- Identifiziere den HAUPTPROTAGONISTEN der Geschichte
- Falls vorhanden, identifiziere EINEN wichtigen Begleiter (Sidekick, bester Freund, Haustier, etc.)
- Maximal 2 Charaktere extrahieren

PRIORISIERUNG:
1. Der Hauptprotagonist ist IMMER der erste Charakter
2. Der Sidekick sollte eine deutliche visuelle Unterscheidung haben
3. Ignoriere Nebenfiguren, Antagonisten und Hintergrundcharaktere

BEISPIELE FÜR SIDEKICKS:
- Ein treues Haustier (Hund, Katze, Drache)
- Der beste Freund / die beste Freundin
- Ein magischer Begleiter
- Ein Familienmitglied das oft dabei ist
`,

  'all-characters': `
═══════════════════════════════════════════════════════════════════════════════
EXTRAKTIONS-MODUS: ALLE WICHTIGEN CHARAKTERE
═══════════════════════════════════════════════════════════════════════════════

DEINE AUFGABE:
- Extrahiere ALLE visuell unterscheidbaren Hauptcharaktere
- Maximal 5 Charaktere (priorisiere nach Wichtigkeit)
- Beginne mit dem Protagonisten, dann nach Relevanz sortieren

PRIORISIERUNG:
1. Hauptprotagonist (immer zuerst)
2. Wichtige Nebencharaktere mit eigenen Handlungssträngen
3. Wiederkehrende Begleiter
4. Wichtige Antagonisten (falls visuell relevant)

IGNORIERE:
- Einmalige Nebenfiguren
- Charaktere die nur erwähnt aber nicht beschrieben werden
- Gruppen von Charakteren (z.B. "die Dorfbewohner")
`,
};

/**
 * Core system message for character extraction (German)
 */
const CORE_SYSTEM_MESSAGE_DE = `Du bist ein visueller Charakterdesigner, spezialisiert auf Buch-Illustrationen.

Deine Aufgabe ist es, detaillierte VISUELLE Beschreibungen von Charakteren aus Geschichten zu extrahieren, die für KI-Bildgenerierung verwendet werden können. Diese Beschreibungen müssen eine konsistente Charakterdarstellung über mehrere Illustrationen hinweg ermöglichen.

WICHTIGE REGELN:
1. Fokussiere dich NUR auf visuelle Details, die illustriert werden können
2. Sei spezifisch bei physischem Aussehen, Kleidung und besonderen Merkmalen
3. Übersetze abstrakte Persönlichkeitsmerkmale in visuelle Hinweise:
   - "mutig" → "steht aufrecht mit selbstbewusster Haltung"
   - "neugierig" → "große Augen, leicht geneigter Kopf"
   - "schüchtern" → "leicht eingezogene Schultern, gesenkter Blick"
4. Halte Beschreibungen passend für den Illustrationsstil der Geschichte
5. Verwende einfache, konkrete visuelle Sprache

AUSGABEFORMAT: Nur JSON, kein zusätzlicher Text.`;

/**
 * Build system message for character extraction (German)
 *
 * @param mode - Extraction mode (protagonist-plus or all-characters)
 * @returns Complete system message with mode-specific guidance
 */
export function buildSystemMessageDe(mode: CharacterExtractionMode): string {
  const sections: string[] = [];

  // 1. Core persona and rules
  sections.push(CORE_SYSTEM_MESSAGE_DE);

  // 2. Mode-specific guidance
  sections.push(MODE_GUIDANCE_DE[mode]);

  return sections.join('\n');
}

/**
 * Generate JSON schema for expected output (German)
 */
export function generateJsonSchemaDe(): string {
  return `{
  "charaktere": [
    {
      "id": "string (generiere eine UUID)",
      "name": "string (Charaktername)",
      "visuelleBezeichnung": "string (2-3 Sätze, detaillierte visuelle Beschreibung für Bildgenerierung)",
      "details": {
        "aussehen": "string (physische Merkmale: Haare, Augen, Haut, Statur)",
        "kleidung": "string (typische Kleidung)",
        "besondereMerkmale": "string (Accessoires, Narben, etc.)",
        "alter": "string (geschätztes Alter)",
        "persoenlichkeit": "string (visuelle Persönlichkeitshinweise: Haltung, Ausdruck)",
        "koerpertyp": "string (Körpertyp / Statur — IMMER AUF ENGLISCH, z.B. 'petite and slender', 'stocky and broad-shouldered', 'child-sized')",
        "groessenKategorie": "string (eine von: 'very-short', 'short', 'average', 'tall', 'very-tall' — relativ zu anderen Charakteren)"
      }
    }
  ]
}`;
}

export default { buildSystemMessageDe, generateJsonSchemaDe };
