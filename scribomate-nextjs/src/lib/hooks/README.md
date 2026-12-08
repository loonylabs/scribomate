# React Hooks

This directory contains custom React hooks used throughout the application.

## useTextAnalysis

Extended text analysis hook with debouncing and non-blocking analysis.

### Features

- **Debouncing**: Prevents excessive analysis on rapid text changes (default 500ms)
- **Non-blocking**: Uses `requestIdleCallback` when available for better performance
- **Configurable**: Support for minimum text length and enable/disable
- **Extended Analysis**: Returns word repetitions, weak verbs, filler words, and sentence length statistics

### Usage

```tsx
import { useTextAnalysis } from '@/lib/hooks/useTextAnalysis';

function MyComponent() {
  const [content, setContent] = useState('');

  // Basic usage
  const { stats, isAnalyzing, reanalyze } = useTextAnalysis(content);

  // With options
  const { stats, isAnalyzing, reanalyze } = useTextAnalysis(content, {
    debounceMs: 500,     // Debounce delay in milliseconds
    minLength: 10,       // Minimum text length to trigger analysis
    enabled: true        // Enable/disable analysis
  });

  return (
    <div>
      {isAnalyzing && <div>Analyzing...</div>}

      {stats && (
        <div>
          <h3>Word Repetitions</h3>
          {stats.wordRepetitions.map(({ word, count }) => (
            <div key={word}>{word}: {count}x</div>
          ))}

          <h3>Weak Verbs</h3>
          {stats.weakVerbs.map(({ word, count }) => (
            <div key={word}>{word}: {count}x</div>
          ))}

          <h3>Filler Words</h3>
          {stats.fillerWords.map(({ word, count }) => (
            <div key={word}>{word}: {count}x</div>
          ))}

          <h3>Sentence Length</h3>
          <div>Too long: {stats.sentenceLength.tooLong}</div>
          <div>Too short: {stats.sentenceLength.tooShort}</div>
          <div>Optimal: {stats.sentenceLength.optimal}</div>
          <div>Average: {stats.sentenceLength.averageLength} words</div>
        </div>
      )}

      <button onClick={reanalyze}>Reanalyze</button>
    </div>
  );
}
```

### Return Value

```typescript
interface UseTextAnalysisResult {
  stats: TextStats | null;  // Analysis results or null if not yet analyzed
  isAnalyzing: boolean;      // True while analysis is in progress
  reanalyze: () => void;     // Manual trigger for reanalysis
}

interface TextStats {
  wordRepetitions: Array<{ word: string; count: number; percentage: number }>;
  weakVerbs: Array<{ word: string; count: number }>;
  fillerWords: Array<{ word: string; count: number }>;
  sentenceLength: {
    tooLong: number;        // Sentences with >40 words
    tooShort: number;       // Sentences with <5 words
    optimal: number;        // Sentences within optimal range
    total: number;          // Total number of sentences
    averageLength: number;  // Average words per sentence
  };
}
```

### Performance Considerations

- The hook uses `requestIdleCallback` when available to perform analysis during browser idle time
- This prevents blocking the main thread during typing
- If `requestIdleCallback` is not available (older browsers), analysis runs immediately
- Debouncing reduces the number of analyses performed during rapid text changes
- The hook skips reanalysis if the text hasn't changed since the last analysis

### Options

- **debounceMs** (default: 500): Milliseconds to wait after text change before analyzing
- **minLength** (default: 0): Minimum text length required to trigger analysis
- **enabled** (default: true): Whether analysis is enabled

### See Also

- [textAnalysis.ts](../utils/textAnalysis.ts) - Core text analysis functions
- [TextStatsPanel.tsx](../../components/shared/TextStatsPanel.tsx) - Component that uses this hook
