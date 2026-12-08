/**
 * TextChunkerService Unit Tests
 *
 * Tests for text chunking logic used in TTS audio generation.
 *
 * @since TTS Chunking Feature v1.0
 */

import { describe, it, expect } from 'vitest';
import {
  TextChunkerService,
  textChunkerService,
  type ChunkResult,
} from '@/lib/services/tts/textChunker.service';

describe('TextChunkerService', () => {
  describe('splitIntoChunks', () => {
    it('should return single chunk for short text', () => {
      const text = 'This is a short text.';
      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunks).toHaveLength(1);
      expect(result.chunks[0]).toBe(text);
      expect(result.chunkCount).toBe(1);
      expect(result.totalCharacters).toBe(text.length);
    });

    it('should return single chunk for text at max limit', () => {
      const text = 'A'.repeat(3600);
      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunks).toHaveLength(1);
      expect(result.chunkCount).toBe(1);
    });

    it('should split long text into multiple chunks', () => {
      // Create text that exceeds 3600 characters
      const sentence = 'This is a test sentence that will be repeated. ';
      const text = sentence.repeat(100); // ~4700 characters

      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunkCount).toBeGreaterThan(1);
      expect(result.chunks.length).toBeGreaterThan(1);
    });

    it('should respect sentence boundaries when splitting', () => {
      const text =
        'First sentence. Second sentence. Third sentence. Fourth sentence. ' +
        'Fifth sentence. Sixth sentence. Seventh sentence. Eighth sentence. ' +
        'Ninth sentence. Tenth sentence. ' +
        'A'.repeat(3500); // Force split

      const result = textChunkerService.splitIntoChunks(text);

      // Each chunk should end with proper punctuation (sentence boundary)
      result.chunks.forEach((chunk, index) => {
        // Last chunk might not end with punctuation
        if (index < result.chunks.length - 1) {
          const lastChar = chunk.trim().slice(-1);
          expect(['.', '!', '?', 'A']).toContain(lastChar);
        }
      });
    });

    it('should not exceed maxChunkSize for any chunk', () => {
      const service = new TextChunkerService({
        minChunkSize: 3000,
        maxChunkSize: 3600,
        hardLimit: 4096,
      });

      // Very long text
      const text = 'Word '.repeat(2000); // ~10000 characters

      const result = service.splitIntoChunks(text);

      result.chunks.forEach((chunk) => {
        expect(chunk.length).toBeLessThanOrEqual(3600);
      });
    });

    it('should handle text with only periods as sentence endings', () => {
      const text =
        'Sentence one. Sentence two. Sentence three. ' + 'More text here. '.repeat(200);

      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunkCount).toBeGreaterThanOrEqual(1);
      result.chunks.forEach((chunk) => {
        expect(chunk.length).toBeLessThanOrEqual(3600);
      });
    });

    it('should handle text with exclamation and question marks', () => {
      const text =
        'Is this working? Yes it is! And it continues. ' + 'More content here! '.repeat(200);

      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunkCount).toBeGreaterThanOrEqual(1);
    });

    it('should handle text with quotes after punctuation', () => {
      const text =
        '"Hello," she said. "How are you?" he asked. ' + '"Great!" she replied. '.repeat(150);

      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunkCount).toBeGreaterThanOrEqual(1);
    });

    it('should normalize whitespace and line endings', () => {
      const text = 'Line one.\r\n\r\n\r\nLine two.    Multiple   spaces.';
      const result = textChunkerService.splitIntoChunks(text);

      // Should normalize multiple newlines and spaces
      expect(result.chunks[0]).not.toContain('\r');
      expect(result.chunks[0]).not.toContain('    ');
    });

    it('should handle empty text', () => {
      const text = '';
      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunks).toHaveLength(1);
      expect(result.chunks[0]).toBe('');
      expect(result.totalCharacters).toBe(0);
    });

    it('should handle whitespace-only text', () => {
      const text = '   \n\n   ';
      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunks).toHaveLength(1);
      expect(result.chunks[0]).toBe('');
    });

    it('should handle German text with umlauts', () => {
      const text =
        'Das ist ein deutscher Text mit Ümlauten. ' +
        'Er enthält Wörter wie Größe, Müller und Österreich. ' +
        'Außerdem gibt es noch mehr Text hier. '.repeat(100);

      const result = textChunkerService.splitIntoChunks(text);

      expect(result.chunkCount).toBeGreaterThanOrEqual(1);
      // Umlauts should be preserved
      expect(result.chunks.join('')).toContain('Ü');
    });
  });

  describe('validateChunks', () => {
    it('should validate valid chunks', () => {
      const chunks = ['Short chunk.', 'Another chunk.'];
      const result = textChunkerService.validateChunks(chunks);

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should detect chunks exceeding hard limit', () => {
      const chunks = ['A'.repeat(5000)]; // Exceeds 4096 hard limit
      const result = textChunkerService.validateChunks(chunks);

      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('exceeds hard limit');
    });

    it('should detect empty chunks', () => {
      const chunks = ['Valid chunk.', '', 'Another valid chunk.'];
      const result = textChunkerService.validateChunks(chunks);

      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('empty'))).toBe(true);
    });
  });

  describe('estimateChunkCount', () => {
    it('should return 1 for short text', () => {
      const text = 'Short text.';
      const estimate = textChunkerService.estimateChunkCount(text);

      expect(estimate).toBe(1);
    });

    it('should estimate multiple chunks for long text', () => {
      const text = 'A'.repeat(10000);
      const estimate = textChunkerService.estimateChunkCount(text);

      expect(estimate).toBeGreaterThan(1);
      // ~10000 chars / 3000 min chunk size = ~4 chunks
      expect(estimate).toBeGreaterThanOrEqual(3);
    });
  });

  describe('custom configuration', () => {
    it('should respect custom chunk sizes', () => {
      const service = new TextChunkerService({
        minChunkSize: 500,
        maxChunkSize: 1000,
        hardLimit: 2000,
      });

      const text = 'Sentence. '.repeat(200); // ~2000 characters

      const result = service.splitIntoChunks(text);

      result.chunks.forEach((chunk) => {
        expect(chunk.length).toBeLessThanOrEqual(1000);
      });
    });
  });
});

describe('splitIntoDurationChunks', () => {
  it('should return single chunk for short text below duration threshold', () => {
    // ~10 words → well under 75s threshold at 120 WPM
    const text = 'This is a short sentence. It has only a few words.';
    const result = textChunkerService.splitIntoDurationChunks(text);

    expect(result.chunkCount).toBe(1);
    expect(result.chunks[0]).toBe(text.trim());
  });

  it('should produce evenly distributed chunks with no tiny tail', () => {
    // Build text that forces N=3 chunks: needs > 2 * 71s = 142s → > 284 words at 120 WPM
    // Use 60 sentences of 6 words each = 360 words → ~180s → N = ceil(180/71) = 3
    const sentence = 'One two three four five six.';
    const text = (sentence + ' ').repeat(60).trim();

    const result = textChunkerService.splitIntoDurationChunks(text);

    expect(result.chunkCount).toBeGreaterThanOrEqual(2);

    const lengths = result.chunks.map(c => c.length);
    const maxLen = Math.max(...lengths);
    const minLen = Math.min(...lengths);

    // No chunk should be less than 50% of the largest chunk (no tiny tail)
    expect(minLen).toBeGreaterThan(maxLen * 0.5);
  });

  it('should distribute chunks within 30% of each other for uniform sentences', () => {
    // 90 sentences × 5 words = 450 words → ~225s → N = ceil(225/71) = 4 chunks
    const sentence = 'Alpha beta gamma delta epsilon.';
    const text = (sentence + ' ').repeat(90).trim();

    const result = textChunkerService.splitIntoDurationChunks(text);

    const wordCounts = result.chunks.map(c => c.trim().split(/\s+/).length);
    const avg = wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length;

    wordCounts.forEach(count => {
      expect(Math.abs(count - avg) / avg).toBeLessThan(0.3);
    });
  });

  it('should handle text with a naturally short last sentence', () => {
    // 10 long sentences + 1 very short sentence at the end
    const longSentence = 'This is a longer sentence with more words in it to fill up space. ';
    const shortTail = 'Done.';
    const text = longSentence.repeat(10) + shortTail;

    const result = textChunkerService.splitIntoDurationChunks(text);

    // The short tail should be absorbed into a previous chunk, not isolated
    const minChunkLength = Math.min(...result.chunks.map(c => c.length));
    const maxChunkLength = Math.max(...result.chunks.map(c => c.length));

    expect(minChunkLength).toBeGreaterThan(maxChunkLength * 0.4);
  });
});

describe('splitIntoDurationChunks — various text lengths', () => {
  // At 120 WPM and 71s target: N = ceil(wordCount / 142)
  // Each case uses uniform 5-word sentences for predictable word counts.
  const cases: Array<{ label: string; words: number; expectedN: number }> = [
    { label: 'N=2 (200 words)',  words: 200, expectedN: 2 },
    { label: 'N=3 (360 words)',  words: 360, expectedN: 3 },
    { label: 'N=4 (500 words)',  words: 500, expectedN: 4 },
    { label: 'N=5 (640 words)',  words: 640, expectedN: 5 },
    { label: 'N=6 (780 words)',  words: 780, expectedN: 6 },
    { label: 'N=7 (920 words)',  words: 920, expectedN: 7 },
  ];

  it.each(cases)('$label: chunk count ≈ N and balanced', ({ words, expectedN }) => {
    const WORDS_PER_SENTENCE = 5;
    const sentence = 'One two three four five.';
    const text = (sentence + ' ').repeat(Math.ceil(words / WORDS_PER_SENTENCE)).trim();

    const result = textChunkerService.splitIntoDurationChunks(text);

    // Chunk count should be within ±1 of expected N due to sentence boundaries
    expect(result.chunkCount).toBeGreaterThanOrEqual(expectedN - 1);
    expect(result.chunkCount).toBeLessThanOrEqual(expectedN + 1);

    // Balance: smallest chunk must be at least 50% of the largest
    const lengths = result.chunks.map(c => c.length);
    const minLen = Math.min(...lengths);
    const maxLen = Math.max(...lengths);
    expect(minLen).toBeGreaterThan(maxLen * 0.5);
  });
});

describe('splitIntoDurationChunks — mixed sentence lengths', () => {
  it('should balance chunks with alternating short and long sentences', () => {
    const short = 'Short sentence here.';
    const long = 'This is a much longer sentence with many more words in it to test distribution.';
    const parts: string[] = [];
    for (let i = 0; i < 60; i++) parts.push(i % 3 === 0 ? long : short);
    const text = parts.join(' ');

    const result = textChunkerService.splitIntoDurationChunks(text);

    if (result.chunkCount > 1) {
      const lengths = result.chunks.map(c => c.length);
      expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.4);
    }
  });

  it('should handle many short dialog-style sentences', () => {
    const dialogs = ['Yes.', 'No way.', 'Really?', 'Of course.', 'Tell me.', 'Okay fine.', 'Let us go.'];
    const text = Array.from({ length: 200 }, (_, i) => dialogs[i % dialogs.length]).join(' ');

    const result = textChunkerService.splitIntoDurationChunks(text);

    if (result.chunkCount > 1) {
      const lengths = result.chunks.map(c => c.length);
      expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.4);
    }
  });

  it('should handle sentences of wildly different lengths', () => {
    // Simulates real book text: mix of 2-word and 25-word sentences
    const tiny = ['Ja.', 'Nein.', 'Gut.', 'Wirklich?'];
    const huge = [
      'Dies ist ein sehr langer Satz der viele Wörter enthält und die Verteilung des Chunkers auf die Probe stellt.',
      'Eine weitaus ausgedehntere Passage mit zahlreichen Kommas, Gedankenstrichen und einem ausführlichen Inhalt, der sich über mehrere Zeilen erstreckt.',
    ];
    const parts: string[] = [];
    for (let i = 0; i < 100; i++) {
      parts.push(i % 5 === 0 ? huge[i % 2] : tiny[i % tiny.length]);
    }
    const text = parts.join(' ');

    const result = textChunkerService.splitIntoDurationChunks(text);

    // Just verify no chunk is utterly isolated (< 20% of largest)
    if (result.chunkCount > 1) {
      const lengths = result.chunks.map(c => c.length);
      expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.2);
    }
  });
});

// ─── Realistic book text fixtures ────────────────────────────────────────────

const ADELINE_TEXT = `Am Montag nach dem Erntemarkt hing der Geruch von verbranntem Zucker noch immer über dem Dorfplatz von Tannfelde. Adeline stand hinter der Theke ihrer Bäckerei, zählte die Brötchen in der Auslage zum dritten Mal und tat so, als hätte sie die Tafel vor dem Laden gegenüber nicht gesehen. Dort stand in großen Kreidebuchstaben: Heute frische Apfeltaschen – die besten im Tal.

"Die schreibt das jede Woche", murmelte ihr Lehrling Benno und wischte Mehl vom Tresen.

"Dann soll sie", sagte Adeline. "Hol mir die große Schüssel aus dem Keller. Und die Zimtdose. Wir machen heute Schneckennudeln, so viele, wie in den Ofen passen."

Sie wusste genau, warum. Am Samstag hatte die Jury beim Erntemarkt Konstantins Apfeltaschen gelobt und ihre Mohnzöpfe nur freundlich genannt. Freundlich war schlimmer als schlecht. Gegen Mittag duftete die ganze Straße nach Zimt, und vor ihrer Tür bildete sich eine Schlange, die bis zum Brunnen reichte.

"Na, Adeline, rüstest du auf?", rief der Schmied, der ganz vorne stand, und rieb sich die Hände. "Ich hab gehört, drüben gibt es heute nur noch halbe Bleche."

Ein paar Leute lachten. Adeline lachte mit, etwas zu laut. "Halbe Bleche passen ja auch gut zu halben Rezepten", sagte sie. "Wer Äpfel in Teig wickelt, hat noch lange nicht backen gelernt."

In diesem Moment ging die Ladentür auf, und Konstantin stand im Rahmen, eine Schürze über der Schulter und ein Glas Sauerteig im Arm. Er hatte offenbar jedes Wort gehört. Er sagte nichts, sondern stellte das Glas vorsichtig auf die Theke, als könnte es zerbrechen, wenn man es zu schnell bewegte.

Der Schmied räusperte sich. "Na, das passt ja. Wir reden gerade über halbe Rezepte, Meister Konstantin."

Konstantin sah nur Adeline an. "Mein Ofen ist heute Nacht gerissen", sagte er ruhig. "Ich wollte fragen, ob ich bei dir backen darf, bis der Ofensetzer kommt. Der Teig hier ist von meiner Großmutter. Er stirbt, wenn er drei Tage nicht gefüttert wird."

Adeline spürte, wie ihre Wangen heiß wurden, heißer als die Ofentür hinter ihr. Alle schauten sie an. "Und das soll ich dir glauben? Gestern noch die besten im Tal und heute ein Bittsteller mit einem Marmeladenglas?"

Konstantin nahm das Glas wieder an sich, ganz langsam. "Die Tafel hat mein Neffe geschrieben", sagte er. "Ich habe sie jeden Morgen abgewischt. Er schreibt sie jeden Abend neu. Ich dachte, das weißt du."

"Woher denn?", fuhr sie auf und stieß dabei fast die Zimtdose um. "Du redest ja nie mit jemandem. Du stehst nur hinter deinem Fenster und lächelst, als wüsstest du alles besser."

"Ich lächle, weil ich dich backen sehe", sagte Konstantin leise und ging zur Tür. "Seit zehn Jahren. Viel Glück mit den Schneckennudeln, Adeline. Sie riechen bis zu mir hinüber, auch ohne Ofen."

Die Tür fiel ins Schloss, und die Glocke darüber bimmelte noch lange nach. Der Schmied kratzte sich am Kopf. "Komischer Kauz", sagte er. "Also, ich nehme sechs Stück."

Adeline packte die Schneckennudeln ein, eine nach der anderen, und gab das Wechselgeld falsch heraus. Draußen schien die Sonne auf die leere Bäckerei gegenüber, und zum ersten Mal sah die Kreidetafel nicht wie eine Kampfansage aus, sondern wie etwas, das jemand jeden Morgen geduldig weggewischt hatte.`;

const KONSTANTIN_TEXT = `In der ausgekühlten Backstube roch es nach Ruß und kaltem Stein. Konstantin saß auf einem umgedrehten Mehlsack und betrachtete den Riss, der sich quer über das Ofengewölbe zog, als hätte jemand mit einem Stock in nassen Sand gemalt. Neben ihm brummte der alte Ofensetzer Hollmann und klopfte mit einem Hammer die Ziegel ab.

"Drei Wochen", sagte Hollmann schließlich und wischte sich die Stirn. "Eher vier. Die Ziegel müssen erst trocknen, sonst springt dir das Ganze beim ersten Feuer wieder auf."

Konstantin nickte, als hätte er nichts anderes erwartet. "Vier Wochen ohne Brot. Die Leute werden sich daran gewöhnen, drüben einzukaufen. Und der Sauerteig hält das nicht durch."

Hollmann legte den Hammer weg. "Du hast doch gestern bei der Konkurrenz angeklopft. Was hat sie gesagt?"

"Nichts, was ich wiederholen möchte", antwortete Konstantin und drehte das Glas mit dem Teig in den Händen. "Sie dachte, ich will mich über sie lustig machen. Wegen der Tafel. Ich hätte die Tafel längst in den Keller tragen sollen, statt sie jeden Morgen abzuwischen."

"Und warum hast du es nicht getan?", fragte Hollmann und setzte sich neben ihn. "Du bist doch sonst nicht so zimperlich. Wenn dir etwas nicht passt, dann sagst du es. Oder du knetest so lange, bis es passt."

Konstantin zuckte mit den Schultern. Die Müdigkeit von zwei schlaflosen Nächten saß ihm in den Armen. "Weil mein Neffe sich so gefreut hat, als er sie zum ersten Mal geschrieben hat. Und weil ich dachte, sie liest sie ohnehin nicht."

Am anderen Ende des Dorfes stand Adeline zur selben Zeit vor ihrem eigenen Ofen und zog ein Blech heraus, auf dem die Schneckennudeln an den Rändern schwarz geworden waren. Benno sah erst das Blech an, dann sie, und sagte vorsichtig gar nichts.

"Das passiert, wenn man zu viele auf einmal macht", sagte sie schließlich und warf die verbrannten Stücke in den Eimer für die Hühner. "Hol die Waage, Benno. Wir wiegen den Rest neu ab."

Benno rührte sich nicht. "Der Herr Konstantin hat früher immer Brot für den Schmied mitgebacken, als dessen Frau krank war", sagte er. "Jeden Tag. Hat nie jemandem erzählt."

Adeline blieb mit dem Blech in der Hand stehen. Draußen auf dem Platz rief jemand nach seinem Hund, und eine Kutsche ratterte über das Kopfsteinpflaster. Sie dachte an das Marmeladenglas und daran, wie vorsichtig er es abgestellt hatte, als könnte schon ein lautes Wort darin etwas kaputt machen.

"Woher weißt du das?", fragte sie leise.

"Ich hab's ausgetragen", sagte Benno und zuckte mit den Schultern.

Adeline stellte das Blech ab und band die Schürze los. Sie schaute auf die Uhr über der Tür, dann auf die Wand, an der ihre eigenen Preise mit sauberer Schrift standen, kein einziges großes Wort darunter. Ihr Ofen war groß genug für zwei Bäcker, das hatte ihr Vater immer gesagt, als er ihn baute. Sie hatte nie verstanden, wozu. Jetzt nahm sie den Schlüssel vom Haken und ging hinaus, bevor sie es sich anders überlegen konnte.`;

const PIMPA_TEXT = `Liebes Notizbuch,

ab heute schreibe ich alles auf, was auf der Wolkenwerft passiert, weil Opa Gustel sagt, ein richtiger Kapitän führt ein Logbuch. Ich heiße Pimpa und bin der kleinste Lehrling hier oben. Man erkennt mich an der viel zu großen Mütze und an dem Werkzeuggürtel, der mir bis zu den Knien hängt.

Die Wolkenwerft ist eine Plattform aus Holz, die mit dicken Seilen an einem Berggipfel festgebunden ist. Hier bauen wir Luftschiffe aus Segeltuch, Weidenruten und sehr viel Geduld. Jeden Morgen kommen die Möwen und klauen uns die Pausenbrote, und jeden Abend färbt die Sonne die Segel orange. Heute war der Tag, an dem ich mein erstes eigenes Schiff fliegen lassen wollte.

"Nicht zu viel Wind auf einmal", rief mir Quabbel zu, der Werftkater, der auf einem Fass in der Sonne lag. "Erst das kleine Segel, dann das große. Und halt dich fest, wenn es ruckelt."

Ich nickte, als hätte ich das sowieso gewusst. Mein Schiff hieß Pfefferkorn und war nicht größer als eine Badewanne. Ich zog an der Leine, das kleine Segel blähte sich, und ganz langsam hob das Pfefferkorn vom Boden ab.

"Es fliegt!", rief ein Möwenküken vom Geländer.

Und dann ging leider alles ziemlich schnell. Eine Böe packte das große Segel, das ich doch erst später setzen wollte, und das Pfefferkorn drehte sich dreimal im Kreis. Ich hing an der Leine wie eine Socke an der Wäscheleine, meine Mütze flog davon, und unten auf der Werft rannten alle durcheinander.

"Lass los!", rief Opa Gustel. "Nein, halt fest!", rief Quabbel. Ich wusste nicht mehr, was ich tun sollte, also schrie ich einfach. Das half überhaupt nicht.

Am Ende landete das Pfefferkorn mitten im Teich hinter der Werkstatt. Mit einem gewaltigen Platsch. Die Enten flogen empört auf, und ich saß triefend nass in meinem Schiff zwischen Seerosen.

"Na", sagte Quabbel und spazierte am Ufer entlang, ohne sich die Pfoten nass zu machen. "Das war jetzt eher ein Schwimmschiff."

"Sehr witzig", sagte ich und zog eine Seerose aus meinem Werkzeuggürtel. Am liebsten wäre ich gleich im Teich geblieben, bis es dunkel ist.

Opa Gustel kam mit einem Handtuch und meiner Mütze, die er aus einem Busch gefischt hatte. "Weißt du, was mein erstes Schiff gemacht hat?", fragte er. "Es ist rückwärts geflogen. Bis ins Tal."

Ich musste lachen, obwohl ich gar nicht wollte. Morgen flicke ich das große Segel und probiere es noch einmal. Diesmal binde ich es vorher fest. Und meine Mütze auch.`;

const KIRA_TEXT = `Heute ist Kiras großer Tag im Leuchtturm. Sie darf zum ersten Mal ganz allein die Treppe hinauf! Stufe um Stufe klettert sie nach oben. Die Wände sind weiß und kühl. Von irgendwo pfeift leise der Wind.

Auf halber Höhe hört sie ein komisches Geräusch. Tapp-tapp. Was war das? Kira hält die Luft an. Neben dem Fenster in der Mauer steckt eine kleine, grüne Klappe. Die war gestern noch nicht da.

Sie drückt mit dem Finger gegen das Metall. Die Klappe quietscht: Iiiik-iiik. Langsam schwingt sie zur Seite. Ein Schwall Meeresluft weht ihr ins Gesicht. Sie schnuppert. Es riecht salzig nach Tang und warm nach Sonne.

Was ist das? Eine ganze Kammer voller schimmernder Muscheln leuchtet dort im Halbdunkel. Ihr Herz pocht wild, aber sie klettert hinein. Etwas Kleines huscht flink zwischen den Muscheln umher.`;

// Helper: verify every paragraph in each chunk is an original paragraph (no mid-split)
function assertNoParagraphSplit(text: string, result: ChunkResult) {
  const originalParagraphs = new Set(
    text.split(/\n\n/).map(p => p.trim()).filter(p => p.length > 0)
  );
  for (const chunk of result.chunks) {
    const chunkParagraphs = chunk.split(/\n\n/).map(p => p.trim()).filter(p => p.length > 0);
    for (const cp of chunkParagraphs) {
      expect(originalParagraphs.has(cp)).toBe(true);
    }
  }
}

describe('splitIntoDurationChunks — paragraph-aware', () => {
  it('Adeline: splits into multiple chunks, no paragraph broken', () => {
    const result = textChunkerService.splitIntoDurationChunks(ADELINE_TEXT);
    expect(result.chunkCount).toBeGreaterThanOrEqual(2);
    assertNoParagraphSplit(ADELINE_TEXT, result);
  });

  it('Konstantin: splits into multiple chunks, no paragraph broken', () => {
    const result = textChunkerService.splitIntoDurationChunks(KONSTANTIN_TEXT);
    expect(result.chunkCount).toBeGreaterThanOrEqual(2);
    assertNoParagraphSplit(KONSTANTIN_TEXT, result);
  });

  it('Pimpa: splits into multiple chunks, no paragraph broken', () => {
    const result = textChunkerService.splitIntoDurationChunks(PIMPA_TEXT);
    expect(result.chunkCount).toBeGreaterThanOrEqual(2);
    assertNoParagraphSplit(PIMPA_TEXT, result);
  });

  it('Kira: stays as single chunk (short text under 75s threshold)', () => {
    const result = textChunkerService.splitIntoDurationChunks(KIRA_TEXT);
    expect(result.chunkCount).toBe(1);
  });

  it('Adeline: chunks are reasonably balanced (min ≥ 40% of max)', () => {
    const result = textChunkerService.splitIntoDurationChunks(ADELINE_TEXT);
    const lengths = result.chunks.map(c => c.length);
    expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.4);
  });

  it('Konstantin: chunks are reasonably balanced (min ≥ 40% of max)', () => {
    const result = textChunkerService.splitIntoDurationChunks(KONSTANTIN_TEXT);
    const lengths = result.chunks.map(c => c.length);
    expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.4);
  });
});

describe('textChunkerService singleton', () => {
  it('should be a TextChunkerService instance', () => {
    expect(textChunkerService).toBeInstanceOf(TextChunkerService);
  });

  it('should have default configuration', () => {
    // Test with text just under default max
    const text = 'A'.repeat(3599);
    const result = textChunkerService.splitIntoChunks(text);

    expect(result.chunkCount).toBe(1);
  });
});
