/**
 * Text Analysis Unit Tests
 *
 * Tests for text analysis utilities used in Section Creator analytics.
 * Verifies word frequency counting, stopword filtering, and that narrative
 * personal pronouns (sie, er, es, wir) are NOT filtered out.
 *
 * @see src/lib/utils/textAnalysis.ts
 */

import { describe, it, expect } from 'vitest';
import {
  analyzeWordFrequency,
  analyzeText,
  prepareText,
  GERMAN_STOP_WORDS,
  analyzeFillerWords,
  analyzeWeakVerbs,
  analyzeSentenceLength,
  analyzeDialogues,
  countWordOccurrences,
  findWordPositions,
  countWords
} from '@/lib/utils/textAnalysis';

describe('Text Analysis - Personal Pronouns', () => {
  describe('Regression: Personal pronouns should appear in word repetitions', () => {
    it('counts "sie" repetitions in narrative text', () => {
      const text = `
        Clara sah Sophie an. Sie lächelte. Sophie sah zurück. Sie nickte.
        Clara ging näher. Sie flüsterte etwas. Sophie hörte zu. Sie verstand.
      `;

      const result = analyzeWordFrequency(text);

      // "sie" should be in the results (appears 4 times)
      const sieEntry = result.find(w => w.word === 'sie');
      expect(sieEntry).toBeDefined();
      expect(sieEntry?.count).toBe(4);
    });

    it('counts "er" repetitions in narrative text', () => {
      const text = `
        Max stand auf. Er ging zur Tür. Er öffnete sie langsam. Er trat hinaus. Er sah sich um.
        Er zögerte kurz. Er atmete tief durch. Er machte einen Schritt nach vorne.
      `;

      const result = analyzeWordFrequency(text, 20); // Increase limit to catch it

      const erEntry = result.find(w => w.word === 'er');
      expect(erEntry).toBeDefined();
      expect(erEntry!.count).toBeGreaterThanOrEqual(7); // At least 7 occurrences
    });

    it('counts "es" repetitions in narrative text', () => {
      const text = `
        Das Buch lag auf dem Tisch. Es war alt. Es roch nach Staub. Es faszinierte Clara.
        Es zog sie magisch an. Es schien zu pulsieren. Es flüsterte Geheimnisse.
      `;

      const result = analyzeWordFrequency(text, 20); // Increase limit to catch it

      const esEntry = result.find(w => w.word === 'es');
      expect(esEntry).toBeDefined();
      expect(esEntry!.count).toBeGreaterThanOrEqual(6); // At least 6 occurrences
    });

    it('counts "wir" repetitions in narrative text', () => {
      const text = `
        Wir liefen durch den Wald. Wir sahen die Hütte. Wir näherten uns.
      `;

      const result = analyzeWordFrequency(text);

      const wirEntry = result.find(w => w.word === 'wir');
      expect(wirEntry).toBeDefined();
      expect(wirEntry?.count).toBe(3);
    });
  });

  describe('GERMAN_STOP_WORDS configuration', () => {
    it('does NOT contain personal pronouns sie, er, es, wir', () => {
      expect(GERMAN_STOP_WORDS.has('sie')).toBe(false);
      expect(GERMAN_STOP_WORDS.has('er')).toBe(false);
      expect(GERMAN_STOP_WORDS.has('es')).toBe(false);
      expect(GERMAN_STOP_WORDS.has('wir')).toBe(false);
    });

    it('still contains reflexive/object pronouns (grammatical)', () => {
      // These remain filtered as they're more grammatical than narrative
      expect(GERMAN_STOP_WORDS.has('sich')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('mir')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('dir')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('ihm')).toBe(true);
    });

    it('still contains articles and prepositions', () => {
      expect(GERMAN_STOP_WORDS.has('der')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('die')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('das')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('und')).toBe(true);
      expect(GERMAN_STOP_WORDS.has('in')).toBe(true);
    });
  });
});

describe('analyzeWordFrequency', () => {
  it('returns top word repetitions sorted by count', () => {
    const text = `
      Clara ging zur Tür. Clara öffnete die Tür. Sophie kam herein.
      Clara begrüßte Sophie. Sophie lächelte.
    `;

    const result = analyzeWordFrequency(text, 5);

    // Clara: 3x, Sophie: 3x, Tür: 2x
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].word).toMatch(/^(clara|sophie)$/);
    expect(result[0].count).toBe(3);
  });

  it('filters out words appearing only once', () => {
    const text = 'Einzigwort andere andere andere';

    const result = analyzeWordFrequency(text);

    // "Einzigwort" should not appear (only 1 occurrence)
    expect(result.find(w => w.word === 'einzigwort')).toBeUndefined();

    // "andere" should appear (3 occurrences)
    expect(result.find(w => w.word === 'andere')).toBeDefined();
  });

  it('respects topN parameter', () => {
    const text = Array.from({ length: 20 }, (_, i) =>
      `word${i} word${i}`
    ).join(' ');

    const result = analyzeWordFrequency(text, 5);

    expect(result.length).toBeLessThanOrEqual(5);
  });

  it('calculates percentage correctly', () => {
    const text = 'wort wort wort andere andere test'; // 6 non-stopwords total

    const result = analyzeWordFrequency(text);

    const wortEntry = result.find(w => w.word === 'wort');
    expect(wortEntry?.percentage).toBeCloseTo(50, 1); // 3/6 = 50%

    const andereEntry = result.find(w => w.word === 'andere');
    expect(andereEntry?.percentage).toBeCloseTo(33.33, 1); // 2/6 = 33.33%
  });

  it('handles empty text', () => {
    const result = analyzeWordFrequency('');
    expect(result).toEqual([]);
  });

  it('is case-insensitive', () => {
    const text = 'Clara CLARA clara ClaRa';

    const result = analyzeWordFrequency(text);

    expect(result.length).toBe(1);
    expect(result[0].word).toBe('clara');
    expect(result[0].count).toBe(4);
  });
});

describe('prepareText', () => {
  it('converts to lowercase', () => {
    const result = prepareText('UPPER lower MiXeD');
    expect(result).toContain('upper');
    expect(result).toContain('lower');
    expect(result).toContain('mixed');
  });

  it('removes punctuation', () => {
    const result = prepareText('Hallo, Welt! Test geht\'s?');
    // Should keep words but remove punctuation
    expect(result).toContain('hallo');
    expect(result).toContain('welt');
    // Note: 'wie' is a stopword and gets filtered out
    expect(result).toContain('test');
    expect(result).toContain('geht');
  });

  it('filters words shorter than 2 characters', () => {
    const result = prepareText('a ab abc abcd');
    expect(result).not.toContain('a'); // 1 char filtered
    expect(result).toContain('ab'); // 2 chars OK (if not stopword)
    expect(result).toContain('abc');
    expect(result).toContain('abcd');
  });

  it('filters stopwords', () => {
    const result = prepareText('der die das und aber clara sophie');
    // Stopwords should be filtered
    expect(result).not.toContain('der');
    expect(result).not.toContain('die');
    expect(result).not.toContain('das');
    expect(result).not.toContain('und');

    // Names should remain
    expect(result).toContain('clara');
    expect(result).toContain('sophie');
  });

  it('filters pure numbers', () => {
    const result = prepareText('123 456 test 789');
    expect(result).not.toContain('123');
    expect(result).not.toContain('456');
    expect(result).not.toContain('789');
    expect(result).toContain('test');
  });

  it('keeps personal pronouns (sie, er, es, wir)', () => {
    const result = prepareText('sie ging kam liefen wir rannten');
    // Personal pronouns should be kept
    expect(result).toContain('sie');
    expect(result).toContain('wir');
    // Regular verbs should also be kept
    expect(result).toContain('ging');
    expect(result).toContain('kam');
    expect(result).toContain('liefen');
    expect(result).toContain('rannten');
    // Note: 'war' is still a stopword (it's also a weak verb), so it's filtered
  });
});

describe('analyzeFillerWords', () => {
  it('detects filler words', () => {
    const text = 'Das ist eigentlich irgendwie sehr kompliziert, vielleicht.';

    const result = analyzeFillerWords(text);

    expect(result.find(f => f.word === 'eigentlich')).toBeDefined();
    expect(result.find(f => f.word === 'irgendwie')).toBeDefined();
    expect(result.find(f => f.word === 'vielleicht')).toBeDefined();
  });

  it('counts filler word occurrences', () => {
    const text = 'Eigentlich ist das eigentlich sehr eigentlich interessant.';

    const result = analyzeFillerWords(text);

    const entry = result.find(f => f.word === 'eigentlich');
    expect(entry?.count).toBe(3);
  });

  it('handles empty text', () => {
    const result = analyzeFillerWords('');
    expect(result).toEqual([]);
  });

  it('is case-insensitive', () => {
    const text = 'EIGENTLICH Eigentlich eigentlich';

    const result = analyzeFillerWords(text);

    expect(result[0].count).toBe(3);
  });
});

describe('analyzeWeakVerbs', () => {
  it('detects weak verbs', () => {
    const text = 'Er war müde. Sie hatte Angst. Es wurde dunkel.';

    const result = analyzeWeakVerbs(text);

    expect(result.find(v => v.word === 'war')).toBeDefined();
    expect(result.find(v => v.word === 'hatte')).toBeDefined();
    expect(result.find(v => v.word === 'wurde')).toBeDefined();
  });

  it('counts weak verb occurrences', () => {
    const text = 'Sie war müde. Er war alt. Es war spät.';

    const result = analyzeWeakVerbs(text);

    const entry = result.find(v => v.word === 'war');
    expect(entry?.count).toBe(3);
  });

  it('sorts by count descending', () => {
    const text = 'war war war hatte ging';

    const result = analyzeWeakVerbs(text);

    expect(result[0].word).toBe('war');
    expect(result[0].count).toBe(3);
  });
});

describe('analyzeSentenceLength', () => {
  it('categorizes sentences correctly', () => {
    const text = `
      Kurz. Das ist ein normaler Satz mit guter Länge.
      Das ist ein extrem langer Satz der viel zu viele Wörter enthält und deshalb als zu lang kategorisiert werden sollte weil er über vierzig Wörter hat was wirklich sehr viel ist für einen einzigen Satz in narrativem Text und daher vermieden werden sollte.
    `;

    const result = analyzeSentenceLength(text);

    expect(result.tooShort).toBe(1); // "Kurz."
    expect(result.optimal).toBe(1); // Middle sentence
    expect(result.tooLong).toBe(1); // Long sentence
    expect(result.total).toBe(3);
  });

  it('calculates average length', () => {
    const text = 'Ein Satz. Zweiter Satz hier. Dritter Satz jetzt.';

    const result = analyzeSentenceLength(text);

    expect(result.averageLength).toBeGreaterThan(0);
    expect(result.total).toBe(3);
  });

  it('handles empty text', () => {
    const result = analyzeSentenceLength('');

    expect(result.tooShort).toBe(0);
    expect(result.optimal).toBe(0);
    expect(result.tooLong).toBe(0);
    expect(result.total).toBe(0);
    expect(result.averageLength).toBe(0);
  });
});

describe('analyzeText (integration)', () => {
  it('returns all analysis components', () => {
    const text = `
      Clara ging durch den alten Wald. Sie war eigentlich sehr müde.
      Sophie hatte einen Plan. Sie wollte die Höhle finden.
    `;

    const result = analyzeText(text);

    expect(result).toHaveProperty('wordRepetitions');
    expect(result).toHaveProperty('fillerWords');
    expect(result).toHaveProperty('sentenceLength');
    expect(result).toHaveProperty('weakVerbs');
    expect(result).toHaveProperty('dialogues');

    // Verify personal pronouns are counted
    expect(result.wordRepetitions.find(w => w.word === 'sie')).toBeDefined();
  });
});

describe('countWordOccurrences', () => {
  it('counts word occurrences', () => {
    const text = 'Clara sah Clara. Clara ging.';
    const count = countWordOccurrences(text, 'Clara');
    expect(count).toBe(3);
  });

  it('is case-insensitive', () => {
    const text = 'Clara CLARA clara';
    const count = countWordOccurrences(text, 'clara');
    expect(count).toBe(3);
  });

  it('uses word boundaries', () => {
    const text = 'Clara Clarabella';
    const count = countWordOccurrences(text, 'Clara');
    expect(count).toBe(1); // Should not match "Clarabella"
  });

  it('handles empty input', () => {
    expect(countWordOccurrences('', 'word')).toBe(0);
    expect(countWordOccurrences('text', '')).toBe(0);
  });
});

describe('findWordPositions', () => {
  it('finds all positions of a word', () => {
    const text = 'Clara ging. Clara kam zurück.';
    const positions = findWordPositions(text, 'Clara');

    expect(positions.length).toBe(2);
    expect(positions[0].start).toBe(0);
    expect(positions[0].end).toBe(5);
    expect(positions[1].start).toBe(12);
    expect(positions[1].end).toBe(17);
  });

  it('is case-insensitive', () => {
    const text = 'clara CLARA Clara';
    const positions = findWordPositions(text, 'clara');

    expect(positions.length).toBe(3);
  });

  it('uses word boundaries', () => {
    const text = 'test testing tested';
    const positions = findWordPositions(text, 'test');

    expect(positions.length).toBe(1); // Only exact "test", not "testing" or "tested"
  });

  it('handles empty input', () => {
    expect(findWordPositions('', 'word')).toEqual([]);
    expect(findWordPositions('text', '')).toEqual([]);
  });
});

describe('Real-world scenario from bug report', () => {
  it('analyzes the exact text from the screenshot', () => {
    const text = `
      Die Abendsonne warf lange Schatten über die schmale Pflasterstraße. Clara stand direkt vor dem
      Schaufenster des Antiquariats. In ihren Händen hielt sie einen zerknitterten Zeitungsartikel. Das
      Papier war gelb und roch nach altem Dachboden. Sie hielt es so fest, dass ihre Knöchel weiß
      hervortraten. Die Schlagzeile starrte sie förmlich an. Es war eine Spur, die sie den ganzen Tag
      verfolgt hatten. „Hier muss es sein", sagte Clara mit fester Stimme. Sie glättete das Papier auf ihrem
      Oberschenkel. Ihr Herz schlug laut wie eine Pauke.

      Sophie kam näher und schob ihre Brille hoch. Sie starrte auf den Artikel, als wollte
      sie die Buchstaben mit bloßer Logik auflösen. Dann schüttelte sie langsam den Kopf. „Das ist
      unmöglich, Clara", sagte sie streng. Ihre Stimme klang wie die einer Lehrerin, die einen Fehler
      korrigiert. „Zeitungen drucken manchmal Unsinn. Oder jemand erlaubt sich einen schlechten Scherz
      mit uns." Sie zeigte auf ein Datum im Text. „Schau doch mal. Das passt mathematisch überhaupt
      nicht zusammen. Magie gibt es nicht in Zeitungsberichten." Sophie verschränkte die Arme vor der
      Brust. Sie wollte nicht glauben, dass ihre Welt aus Zahlen und Fakten plötzlich Risse bekam.
    `;

    const result = analyzeWordFrequency(text, 15);

    // "sie" should appear prominently in the results
    const sieEntry = result.find(w => w.word === 'sie');

    expect(sieEntry).toBeDefined();
    expect(sieEntry!.count).toBeGreaterThanOrEqual(8); // At least 8-9 occurrences based on visual count

    // Verify it's ranked appropriately high
    const sieRank = result.findIndex(w => w.word === 'sie');
    expect(sieRank).toBeLessThan(10); // Should be in top 10
  });
});

describe('countWords', () => {
  it('counts words in a simple sentence', () => {
    const text = 'Das ist ein Test';
    expect(countWords(text)).toBe(4);
  });

  it('handles multiple spaces', () => {
    const text = 'Wort   mit    vielen   Spaces';
    expect(countWords(text)).toBe(4);
  });

  it('handles newlines and tabs', () => {
    const text = 'Erster Satz.\n\nZweiter Satz.\tDritter Teil.';
    // 6 words: Erster, Satz., Zweiter, Satz., Dritter, Teil.
    expect(countWords(text)).toBe(6);
  });

  it('returns 0 for empty string', () => {
    expect(countWords('')).toBe(0);
  });

  it('returns 0 for null', () => {
    expect(countWords(null)).toBe(0);
  });

  it('returns 0 for undefined', () => {
    expect(countWords(undefined)).toBe(0);
  });

  it('handles whitespace-only string', () => {
    expect(countWords('   \n\t   ')).toBe(0);
  });

  it('counts German narrative text correctly', () => {
    const text = `
      Clara stand vor dem alten Haus. Die Fenster waren dunkel.
      Sie zögerte kurz, dann klopfte sie an die Tür.
    `;
    // Expected: Clara, stand, vor, dem, alten, Haus, Die, Fenster, waren, dunkel,
    //           Sie, zögerte, kurz, dann, klopfte, sie, an, die, Tür = 19 words
    expect(countWords(text)).toBe(19);
  });

  it('handles single word', () => {
    expect(countWords('Einzelwort')).toBe(1);
  });
});

describe('analyzeDialogues', () => {
  it('detects standard double-quoted dialogues', () => {
    const text = 'Clara sagte: "Hallo, wie geht es dir?" Sophie antwortete: "Gut, danke."';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(2);
    expect(result.percentage).toBeGreaterThan(0);
  });

  it('detects German typographic quotes (opening „ closing ")', () => {
    const text = 'Clara sagte: „Hallo, wie geht es dir?" Sophie antwortete: „Gut, danke."';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(2);
  });

  it('detects curly double quotes ("…")', () => {
    const text = '\u201CHallo\u201D sagte Clara. \u201CWie geht es?\u201D fragte Sophie.';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(2);
  });

  it('calculates percentage correctly', () => {
    // 50 chars total, dialogue = "Hallo" (7 chars including quotes) = 14%
    const text = 'Text hier. "Hallo" sagte sie. Noch mehr Text hier.';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(1);
    expect(result.percentage).toBeGreaterThan(0);
    expect(result.percentage).toBeLessThan(100);
  });

  it('returns zero for text without dialogues', () => {
    const text = 'Clara ging durch den Wald. Sophie folgte ihr.';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(0);
    expect(result.percentage).toBe(0);
    expect(result.dialogueChars).toBe(0);
  });

  it('handles empty text', () => {
    const result = analyzeDialogues('');

    expect(result.count).toBe(0);
    expect(result.percentage).toBe(0);
  });

  it('counts dialogue chars including quotes', () => {
    const text = '"AB" rest';

    const result = analyzeDialogues(text);

    expect(result.count).toBe(1);
    expect(result.dialogueChars).toBe(4); // "AB" = 4 chars
  });

  it('handles multiple dialogues in a paragraph', () => {
    const text = `
      „Hier muss es sein", sagte Clara mit fester Stimme.
      „Das ist unmöglich, Clara", sagte Sophie streng.
      „Schau doch mal", forderte Clara auf.
    `;

    const result = analyzeDialogues(text);

    expect(result.count).toBe(3);
    expect(result.percentage).toBeGreaterThan(0);
  });
});
