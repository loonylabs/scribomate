/**
 * Unit Tests for Shared Transition Effects
 *
 * Tests all transition render functions (+ none) for correctness:
 * - Frame 0, mid-point, last frame values
 * - Entry vs exit direction produces opposite effects
 * - clipPath/filter values are syntactically valid
 * - Edge cases: duration=0, very short duration
 * - Fade-white: overlayColor/overlayOpacity correct
 */

import { describe, test, expect } from 'vitest';
import {
  renderNone,
  renderFadeBlack,
  renderFadeWhite,
  renderDissolve,
  renderIrisIn,
  renderIrisOut,
  renderWipeLeft,
  renderWipeRight,
  renderBlur,
  renderBackgroundBlur,
  renderSlideUp,
  renderSlideDown,
  renderTypewriter,
  renderTransitionEffect,
  type TransitionEffect,
} from '@/shared/utils/transitionEffects';

// ============================================================================
// Test Constants
// ============================================================================

const FPS = 30;
const TOTAL_FRAMES = 150; // 5 seconds at 30fps
const DURATION = 1.0; // 1 second transition

// ============================================================================
// Helpers
// ============================================================================

function isValidClipPath(clipPath: string): boolean {
  return (
    clipPath.startsWith('circle(') ||
    clipPath.startsWith('inset(') ||
    clipPath.startsWith('polygon(')
  );
}

function countPolygonPoints(clipPath: string): number {
  const match = clipPath.match(/^polygon\((.+)\)$/);
  if (!match) return 0;
  return match[1].split(',').length;
}

// ============================================================================
// renderNone
// ============================================================================

describe('renderNone', () => {
  test('always returns opacity 1', () => {
    expect(renderNone(0, TOTAL_FRAMES, FPS, DURATION, 'in')).toEqual({ opacity: 1 });
    expect(renderNone(75, TOTAL_FRAMES, FPS, DURATION, 'out')).toEqual({ opacity: 1 });
    expect(renderNone(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'in')).toEqual({ opacity: 1 });
  });
});

// ============================================================================
// renderFadeBlack
// ============================================================================

describe('renderFadeBlack', () => {
  test('entry: starts at 0, ends at 1', () => {
    const atStart = renderFadeBlack(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.opacity).toBe(0);

    const atEnd = renderFadeBlack(30, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atEnd.opacity).toBe(1);
  });

  test('entry: mid-point is approximately 0.5', () => {
    const atMid = renderFadeBlack(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atMid.opacity).toBeCloseTo(0.5, 1);
  });

  test('exit: starts at 1, ends at 0', () => {
    const before = renderFadeBlack(100, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(before.opacity).toBe(1);

    const atEnd = renderFadeBlack(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.opacity).toBe(0);
  });

  test('duration=0 returns no effect', () => {
    const result = renderFadeBlack(0, TOTAL_FRAMES, FPS, 0, 'in');
    expect(result.opacity).toBe(1);
  });

  test('does not produce clipPath or filter', () => {
    const result = renderFadeBlack(5, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.clipPath).toBeUndefined();
    expect(result.filter).toBeUndefined();
  });
});

// ============================================================================
// renderFadeWhite
// ============================================================================

describe('renderFadeWhite', () => {
  test('entry: overlay starts opaque, fades to transparent', () => {
    const atStart = renderFadeWhite(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.opacity).toBe(1); // Image visible
    expect(atStart.overlayColor).toBe('#ffffff');
    expect(atStart.overlayOpacity).toBe(1);

    // Frame 29 is the last frame of the 30-frame transition
    const nearEnd = renderFadeWhite(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.opacity).toBe(1);
    expect(nearEnd.overlayOpacity).toBeLessThan(0.1);

    // Frame 30 is past transition — no effect
    const pastEnd = renderFadeWhite(30, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(pastEnd.opacity).toBe(1);
    expect(pastEnd.overlayOpacity).toBeUndefined();
  });

  test('exit: overlay starts transparent, becomes opaque', () => {
    const before = renderFadeWhite(100, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(before.opacity).toBe(1);

    const atEnd = renderFadeWhite(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.overlayOpacity).toBe(1);
    expect(atEnd.overlayColor).toBe('#ffffff');
  });

  test('mid-point overlay is approximately 0.5', () => {
    const atMid = renderFadeWhite(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atMid.overlayOpacity).toBeCloseTo(0.5, 1);
  });
});

// ============================================================================
// renderDissolve
// ============================================================================

describe('renderDissolve', () => {
  test('entry: starts at 0, ends at 1 with ease-out curve', () => {
    const atStart = renderDissolve(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.opacity).toBe(0);

    const nearEnd = renderDissolve(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.opacity).toBeGreaterThan(0.9);
  });

  test('exit: starts at 1, ends at 0', () => {
    const before = renderDissolve(100, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(before.opacity).toBe(1);

    const atEnd = renderDissolve(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.opacity).toBe(0);
  });

  test('ease-out means mid-point is higher than 0.5', () => {
    const atMid = renderDissolve(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atMid.opacity).toBeGreaterThan(0.5);
  });

  test('includes soft blur to distinguish from fade-to-black', () => {
    const atStart = renderDissolve(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.filter).toBeDefined();
    expect(atStart.filter).toContain('blur(');

    // Near end: blur should be nearly gone
    const nearEnd = renderDissolve(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.filter).toBeUndefined(); // below 0.1 threshold
  });
});

// ============================================================================
// renderIrisIn
// ============================================================================

describe('renderIrisIn', () => {
  test('entry: circle grows from 0% to near 75%', () => {
    const atStart = renderIrisIn(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.clipPath).toContain('circle(0%');

    // Frame 29 is the last active frame (near full reveal)
    const nearEnd = renderIrisIn(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.clipPath).toBeDefined();
    expect(nearEnd.clipPath).toContain('circle(');
    // Extract radius and check it's close to 75%
    const match = nearEnd.clipPath!.match(/circle\(([\d.]+)%/);
    expect(parseFloat(match![1])).toBeGreaterThan(70);
  });

  test('exit: circle shrinks from 75% to 0%', () => {
    const atEnd = renderIrisIn(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.clipPath).toContain('circle(0%');
  });

  test('clipPath is valid', () => {
    const result = renderIrisIn(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.clipPath).toBeDefined();
    expect(isValidClipPath(result.clipPath!)).toBe(true);
  });

  test('opacity stays at 1', () => {
    const result = renderIrisIn(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(1);
  });
});

// ============================================================================
// renderIrisOut
// ============================================================================

describe('renderIrisOut', () => {
  test('produces valid clipPath with circle', () => {
    const result = renderIrisOut(TOTAL_FRAMES - 15, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(result.clipPath).toBeDefined();
    expect(result.clipPath).toContain('circle(');
  });

  test('exit: circle shrinks from 75% toward 0% (image disappears)', () => {
    // First active frame of exit transition (fadeOutStart + 1)
    const exitStart = renderIrisOut(TOTAL_FRAMES - 29, TOTAL_FRAMES, FPS, DURATION, 'out');
    // Should be near full radius at start of exit
    const matchStart = exitStart.clipPath!.match(/circle\(([\d.]+)%/);
    expect(parseFloat(matchStart![1])).toBeGreaterThan(70);

    // Exit end (last frame)
    const exitEnd = renderIrisOut(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    const matchEnd = exitEnd.clipPath!.match(/circle\(([\d.]+)%/);
    expect(parseFloat(matchEnd![1])).toBe(0);
  });

  test('exit shrinks while iris-in entry grows (opposite effects)', () => {
    // At same mid-progress, iris-in entry should grow, iris-out exit should shrink
    const irisInEntry = renderIrisIn(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    const irisOutExit = renderIrisOut(TOTAL_FRAMES - 15, TOTAL_FRAMES, FPS, DURATION, 'out');
    // Both at ~50% progress → both should have ~37.5% radius
    const radiusIn = parseFloat(irisInEntry.clipPath!.match(/circle\(([\d.]+)%/)![1]);
    const radiusOut = parseFloat(irisOutExit.clipPath!.match(/circle\(([\d.]+)%/)![1]);
    expect(radiusIn).toBeCloseTo(radiusOut, 0);
  });
});

// ============================================================================
// renderWipeLeft
// ============================================================================

describe('renderWipeLeft', () => {
  test('entry: reveals from left (right inset 100→0)', () => {
    const atStart = renderWipeLeft(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.clipPath).toContain('inset(0 100%');

    // Frame 29 is the last active frame
    const nearEnd = renderWipeLeft(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.clipPath).toBeDefined();
    // Right inset should be very small
    const match = nearEnd.clipPath!.match(/inset\(0 ([\d.]+)%/);
    expect(parseFloat(match![1])).toBeLessThan(5);
  });

  test('exit: hides to left (right inset 0→100)', () => {
    const atEnd = renderWipeLeft(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.clipPath).toContain('inset(0 100%');
  });

  test('clipPath is valid inset', () => {
    const result = renderWipeLeft(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.clipPath).toBeDefined();
    expect(isValidClipPath(result.clipPath!)).toBe(true);
  });
});

// ============================================================================
// renderWipeRight
// ============================================================================

describe('renderWipeRight', () => {
  test('entry: reveals from right (left inset 100→0)', () => {
    const atStart = renderWipeRight(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.clipPath).toContain('100%');

    // Frame 29 is the last active frame
    const nearEnd = renderWipeRight(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.clipPath).toBeDefined();
    // Left inset should be very small
    const match = nearEnd.clipPath!.match(/inset\(0 0 0 ([\d.]+)%/);
    expect(parseFloat(match![1])).toBeLessThan(5);
  });

  test('clipPath is valid inset', () => {
    const result = renderWipeRight(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.clipPath).toBeDefined();
    expect(isValidClipPath(result.clipPath!)).toBe(true);
  });
});

// ============================================================================
// renderBlur
// ============================================================================

describe('renderBlur', () => {
  test('entry: blur decreases from 20px to near 0', () => {
    const atStart = renderBlur(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.filter).toContain('blur(20');

    // Frame 29 is the last active frame
    const nearEnd = renderBlur(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.filter).toBeDefined();
    // Blur should be very small
    const match = nearEnd.filter!.match(/blur\(([\d.]+)px\)/);
    expect(parseFloat(match![1])).toBeLessThan(1);
  });

  test('exit: blur increases from 0 to 20px', () => {
    const atEnd = renderBlur(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.filter).toContain('blur(20');
  });

  test('filter is valid CSS blur', () => {
    const result = renderBlur(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.filter).toBeDefined();
    expect(result.filter).toMatch(/^blur\(\d+\.\dpx\)$/);
  });

  test('opacity stays at 1', () => {
    const result = renderBlur(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(1);
  });
});

// ============================================================================
// renderBackgroundBlur
// ============================================================================

describe('renderBackgroundBlur', () => {
  test('entry: blur decreases from 20px to near 0', () => {
    const atStart = renderBackgroundBlur(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.filter).toContain('blur(20');

    const nearEnd = renderBackgroundBlur(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.filter).toBeDefined();
    const match = nearEnd.filter!.match(/blur\(([\d.]+)px\)/);
    expect(parseFloat(match![1])).toBeLessThan(1);
  });

  test('exit: blur increases from 0 to 20px', () => {
    const atEnd = renderBackgroundBlur(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.filter).toContain('blur(20');
  });

  test('opacity stays at 1', () => {
    const result = renderBackgroundBlur(15, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(1);
  });

  test('accessible via renderTransitionEffect', () => {
    const result = renderTransitionEffect('background-blur', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.filter).toContain('blur(20');
    expect(result.opacity).toBe(1);
  });
});

// ============================================================================
// renderSlideUp
// ============================================================================

describe('renderSlideUp', () => {
  test('entry: starts with opacity 0 and translateY(50px)', () => {
    const atStart = renderSlideUp(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.opacity).toBe(0);
    expect(atStart.transform).toContain('translateY(50px)');
  });

  test('entry: ends with opacity 1 and translateY(0px)', () => {
    // Frame 29 is the last active frame
    const nearEnd = renderSlideUp(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.opacity).toBeGreaterThan(0.9);
    expect(nearEnd.transform).toBeDefined();
    // Near-zero translateY
    const match = nearEnd.transform!.match(/translateY\(([\d.]+)px\)/);
    expect(parseFloat(match![1])).toBeLessThan(5);
  });

  test('exit: ends with opacity 0 and translateY(50px)', () => {
    const atEnd = renderSlideUp(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.opacity).toBe(0);
    expect(atEnd.transform).toContain('translateY(50px)');
  });

  test('accessible via renderTransitionEffect', () => {
    const result = renderTransitionEffect('slide-up', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(0);
    expect(result.transform).toBeDefined();
  });
});

// ============================================================================
// renderSlideDown
// ============================================================================

describe('renderSlideDown', () => {
  test('entry: starts with opacity 0 and negative translateY', () => {
    const atStart = renderSlideDown(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.opacity).toBe(0);
    expect(atStart.transform).toContain('translateY(-50px)');
  });

  test('entry: ends with opacity near 1 and translateY near 0', () => {
    const nearEnd = renderSlideDown(29, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(nearEnd.opacity).toBeGreaterThan(0.9);
    expect(nearEnd.transform).toBeDefined();
    const match = nearEnd.transform!.match(/translateY\((-?[\d.]+)px\)/);
    expect(Math.abs(parseFloat(match![1]))).toBeLessThan(5);
  });

  test('exit: ends with opacity 0 and translateY(-50px)', () => {
    const atEnd = renderSlideDown(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.opacity).toBe(0);
    expect(atEnd.transform).toContain('translateY(-50px)');
  });

  test('accessible via renderTransitionEffect', () => {
    const result = renderTransitionEffect('slide-down', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(0);
    expect(result.transform).toBeDefined();
  });
});

// ============================================================================
// renderTypewriter
// ============================================================================

describe('renderTypewriter', () => {
  test('entry: starts with full clip inset (text hidden)', () => {
    const atStart = renderTypewriter(0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atStart.clipPath).toContain('inset(0');
    expect(atStart.clipPath).toContain('100%');
    expect(atStart.opacity).toBe(1);
  });

  test('entry: uses double duration (reveal takes 2x)', () => {
    // With DURATION=1.0 and fps=30, effective duration = 2*30 = 60 frames
    // At frame 30 (half of 60), should be ~50% revealed
    const atMid = renderTypewriter(30, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(atMid.clipPath).toBeDefined();
    // inset(0 X% 0 0) where X should be near 50%
    const match = atMid.clipPath!.match(/inset\(0 ([\d.]+)%/);
    expect(parseFloat(match![1])).toBeCloseTo(50, -1);
  });

  test('exit: uses inset from left side', () => {
    const atEnd = renderTypewriter(TOTAL_FRAMES, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(atEnd.clipPath).toBeDefined();
    // inset(0 0 0 X%) where X should be 100%
    expect(atEnd.clipPath).toContain('100%');
  });

  test('accessible via renderTransitionEffect', () => {
    const result = renderTransitionEffect('typewriter', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.clipPath).toBeDefined();
    expect(result.opacity).toBe(1);
  });
});

// ============================================================================
// renderTransitionEffect (dispatcher)
// ============================================================================

describe('renderTransitionEffect', () => {
  test('dispatches to correct render function', () => {
    const fadeBlack = renderTransitionEffect('fade-black', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(fadeBlack.opacity).toBe(0); // fade-black starts at 0

    const none = renderTransitionEffect('none', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(none.opacity).toBe(1);
  });

  test('unknown type falls back to no effect', () => {
    const result = renderTransitionEffect('unknown-type', 0, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(1);
    expect(result.clipPath).toBeUndefined();
  });

  test('all registered types return valid effects', () => {
    const types = [
      'none', 'fade-black', 'fade-white', 'dissolve',
      'iris-in', 'iris-out', 'wipe-left', 'wipe-right',
      'blur', 'background-blur',
      'slide-up', 'slide-down', 'typewriter',
    ];

    for (const type of types) {
      const result = renderTransitionEffect(type, 15, TOTAL_FRAMES, FPS, DURATION, 'in');
      expect(result.opacity).toBeGreaterThanOrEqual(0);
      expect(result.opacity).toBeLessThanOrEqual(1);
      if (result.clipPath) {
        expect(isValidClipPath(result.clipPath)).toBe(true);
      }
      if (result.filter) {
        expect(result.filter).toMatch(/^blur\(/);
      }
    }
  });
});

// ============================================================================
// Edge Cases
// ============================================================================

describe('Edge Cases', () => {
  test('duration=0 returns no effect for all types', () => {
    const types = ['fade-black', 'fade-white', 'dissolve', 'iris-in', 'wipe-left', 'blur', 'background-blur'];
    for (const type of types) {
      const result = renderTransitionEffect(type, 0, TOTAL_FRAMES, FPS, 0, 'in');
      expect(result.opacity).toBe(1);
      expect(result.clipPath).toBeUndefined();
      expect(result.filter).toBeUndefined();
    }
  });

  test('very short duration (1 frame) still produces effect', () => {
    const shortDuration = 1 / FPS; // exactly 1 frame
    const result = renderTransitionEffect('fade-black', 0, TOTAL_FRAMES, FPS, shortDuration, 'in');
    // Frame 0 of a 1-frame transition should be at start (opacity=0)
    expect(result.opacity).toBe(0);
  });

  test('frame beyond transition range returns no effect', () => {
    // Entry transition at frame 60 (well past 30-frame transition)
    const result = renderFadeBlack(60, TOTAL_FRAMES, FPS, DURATION, 'in');
    expect(result.opacity).toBe(1);
  });

  test('frame before exit transition range returns no effect', () => {
    const result = renderFadeBlack(50, TOTAL_FRAMES, FPS, DURATION, 'out');
    expect(result.opacity).toBe(1);
  });
});
