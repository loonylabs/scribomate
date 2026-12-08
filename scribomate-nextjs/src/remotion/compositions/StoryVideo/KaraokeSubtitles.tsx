/**
 * KaraokeSubtitles Component
 *
 * Renders word-by-word karaoke-style subtitles synced to TTS audio.
 * Each word is highlighted when it's being spoken, creating the
 * "content creator" reading-along effect.
 *
 * Rendering approach (chunk-based):
 * - Determines which scene is active based on accumulated frame offsets
 * - Looks up word timestamps for the active scene's section
 * - Splits words into fixed-size chunks (lines), respecting punctuation
 * - Shows one chunk at a time; switches to next only when the last word
 *   of the current chunk has been spoken
 * - Highlights the active word with the configured highlight color
 *
 * @since Karaoke Subtitles Feature v1.0
 * @updated v1.1: Chunk-based display (replaces sliding window)
 */

import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate } from 'remotion';
import type { KaraokeConfig, StoryScene } from '../../types';
import { TRANSITION_DURATION_FRAMES } from '../../types';

// ============================================================================
// Types
// ============================================================================

interface KaraokeSubtitlesProps {
  config: KaraokeConfig;
  scenes: StoryScene[];
}

interface WordState {
  word: string;
  isActive: boolean;
  isPast: boolean;
}

/** A chunk is a group of consecutive words displayed together as one "line" */
interface WordChunk {
  startIdx: number;
  endIdx: number; // exclusive
}

// Target words per chunk — keeps lines short and readable
const WORDS_PER_CHUNK = 7;

// Punctuation that signals a good chunk break point
const BREAK_AFTER_PATTERN = /[.!?;:,]$/;

// ============================================================================
// Chunk Segmentation
// ============================================================================

/**
 * Split word timestamps into display chunks of ~WORDS_PER_CHUNK words.
 * Prefers breaking at punctuation boundaries for natural reading flow.
 */
function segmentIntoChunks(
  words: Array<{ word: string; start: number; end: number }>
): WordChunk[] {
  if (words.length === 0) return [];

  const chunks: WordChunk[] = [];
  let chunkStart = 0;

  while (chunkStart < words.length) {
    const remaining = words.length - chunkStart;

    // If remaining words fit in one chunk, take them all
    if (remaining <= WORDS_PER_CHUNK + 2) {
      chunks.push({ startIdx: chunkStart, endIdx: words.length });
      break;
    }

    // Look for a natural break point within the target range
    // Search from WORDS_PER_CHUNK back to WORDS_PER_CHUNK-2 for punctuation
    let breakAt = -1;
    for (let i = chunkStart + WORDS_PER_CHUNK - 1; i >= chunkStart + WORDS_PER_CHUNK - 3 && i >= chunkStart; i--) {
      if (BREAK_AFTER_PATTERN.test(words[i].word)) {
        breakAt = i + 1;
        break;
      }
    }

    // Also check a bit ahead (WORDS_PER_CHUNK to WORDS_PER_CHUNK+1) for nearby punctuation
    if (breakAt === -1) {
      for (let i = chunkStart + WORDS_PER_CHUNK; i <= chunkStart + WORDS_PER_CHUNK + 1 && i < words.length; i++) {
        if (BREAK_AFTER_PATTERN.test(words[i].word)) {
          breakAt = i + 1;
          break;
        }
      }
    }

    // No punctuation found — just break at WORDS_PER_CHUNK
    if (breakAt === -1) {
      breakAt = chunkStart + WORDS_PER_CHUNK;
    }

    chunks.push({ startIdx: chunkStart, endIdx: breakAt });
    chunkStart = breakAt;
  }

  return chunks;
}

// ============================================================================
// Component
// ============================================================================

export const KaraokeSubtitles: React.FC<KaraokeSubtitlesProps> = ({ config, scenes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Pre-compute scene start frames (accumulated, accounting for transitions)
  const sceneOffsets = useMemo(() => {
    const offsets: Array<{ sceneIndex: number; startFrame: number; durationFrames: number; sectionId: string }> = [];
    let accumulated = 0;

    for (let i = 0; i < scenes.length; i++) {
      const durationFrames = Math.round(scenes[i].durationInSeconds * fps);
      offsets.push({
        sceneIndex: i,
        startFrame: accumulated,
        durationFrames,
        sectionId: scenes[i].id,
      });
      // Subtract transition overlap for next scene
      accumulated += durationFrames - (i < scenes.length - 1 ? TRANSITION_DURATION_FRAMES : 0);
    }

    return offsets;
  }, [scenes, fps]);

  // Pre-compute chunks per section (stable across frames)
  const chunksBySection = useMemo(() => {
    const map: Record<string, WordChunk[]> = {};
    for (const [sectionId, timestamps] of Object.entries(config.sectionTimestamps ?? {})) {
      if (timestamps && timestamps.length > 0) {
        map[sectionId] = segmentIntoChunks(timestamps);
      }
    }
    return map;
  }, [config.sectionTimestamps]);

  // Find active scene and compute time within that scene
  const activeScene = useMemo(() => {
    for (let i = sceneOffsets.length - 1; i >= 0; i--) {
      if (frame >= sceneOffsets[i].startFrame) {
        return sceneOffsets[i];
      }
    }
    return sceneOffsets[0] || null;
  }, [frame, sceneOffsets]);

  if (!activeScene) return null;

  // Get timestamps and chunks for the active section
  const wordTimestamps = config.sectionTimestamps?.[activeScene.sectionId];
  if (!wordTimestamps || wordTimestamps.length === 0) return null;

  const chunks = chunksBySection[activeScene.sectionId];
  if (!chunks || chunks.length === 0) return null;

  // Current time within the scene (seconds)
  const frameInScene = frame - activeScene.startFrame;
  const currentTimeSeconds = frameInScene / fps;

  // Find active word index
  let activeWordIndex = -1;
  for (let i = 0; i < wordTimestamps.length; i++) {
    if (currentTimeSeconds >= wordTimestamps[i].start && currentTimeSeconds < wordTimestamps[i].end) {
      activeWordIndex = i;
      break;
    }
  }

  // If no active word, find the closest upcoming word
  if (activeWordIndex === -1) {
    for (let i = 0; i < wordTimestamps.length; i++) {
      if (currentTimeSeconds < wordTimestamps[i].start) {
        activeWordIndex = i;
        break;
      }
    }
    // If past all words, show last chunk
    if (activeWordIndex === -1) {
      activeWordIndex = wordTimestamps.length - 1;
    }
  }

  // Find which chunk contains the active word
  // A chunk stays visible until the LAST word in the chunk has finished speaking
  let activeChunkIdx = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (activeWordIndex >= chunk.startIdx && activeWordIndex < chunk.endIdx) {
      activeChunkIdx = i;
      break;
    }
    // If we're past the last word of this chunk, check if we should still show it
    // (between chunks — show the next one)
    if (activeWordIndex >= chunk.endIdx) {
      activeChunkIdx = Math.min(i + 1, chunks.length - 1);
    }
  }

  const activeChunk = chunks[activeChunkIdx];

  // Build visible words for the active chunk
  const visibleWords: WordState[] = [];
  for (let i = activeChunk.startIdx; i < activeChunk.endIdx; i++) {
    const ts = wordTimestamps[i];
    const isActive = currentTimeSeconds >= ts.start && currentTimeSeconds < ts.end;
    const isPast = currentTimeSeconds >= ts.end;

    visibleWords.push({
      word: ts.word,
      isActive,
      isPast,
    });
  }

  // Fade in/out at scene boundaries
  const opacity = interpolate(
    frameInScene,
    [0, Math.min(10, activeScene.durationFrames), Math.max(activeScene.durationFrames - 10, 0), activeScene.durationFrames],
    [0, config.opacity, config.opacity, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Styles
  const containerStyle: React.CSSProperties = {
    position: 'absolute',
    left: '5%',
    right: '5%',
    top: `${config.positionY * 100}%`,
    transform: `translateY(-50%) scale(${config.scale})`,
    textAlign: config.textAlign,
    opacity,
    pointerEvents: 'none',
  };

  const backgroundStyle: React.CSSProperties = config.backgroundEnabled
    ? {
        backgroundColor: config.backgroundColor,
        padding: `${config.backgroundPadding}px`,
        borderRadius: `${config.backgroundBorderRadius}px`,
        display: 'inline-block',
      }
    : { display: 'inline-block' };

  const textShadow = config.textShadowEnabled
    ? `${config.textShadowOffsetX}px ${config.textShadowOffsetY}px ${config.textShadowBlur}px ${config.textShadowColor}`
    : 'none';

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={containerStyle}>
        <div style={backgroundStyle}>
          <div
            style={{
              fontFamily: config.fontFamily,
              fontSize: config.fontSize,
              fontWeight: config.fontWeight,
              fontStyle: config.fontStyle,
              lineHeight: config.lineHeight,
              letterSpacing: config.letterSpacing,
              textShadow,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent:
                config.textAlign === 'center' ? 'center' :
                config.textAlign === 'right' ? 'flex-end' : 'flex-start',
              gap: '0.25em',
            }}
          >
            {visibleWords.map((ws, i) => (
              <span
                key={`${activeChunkIdx}-${activeChunk.startIdx + i}-${ws.word}`}
                style={{
                  color: ws.isActive ? config.highlightColor : config.textColor,
                  opacity: ws.isActive ? 1 : ws.isPast ? 0.7 : 0.85,
                  transform: ws.isActive ? 'scale(1.05)' : 'scale(1)',
                  transition: 'color 0.1s, opacity 0.1s, transform 0.1s',
                  display: 'inline-block',
                }}
              >
                {ws.word}
              </span>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
