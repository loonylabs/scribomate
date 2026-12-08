/**
 * Unit tests for the loudnorm output parsers.
 *
 * Uses fixture-style stderr blobs that mimic real ffmpeg output. No actual
 * ffmpeg invocation.
 */

import { describe, it, expect } from 'vitest';
import {
  parseLoudnormPass1,
  parseLoudnormPass2,
  parseDurationSec,
} from '@/lib/services/audio-mastering/analyze';
import { MasteringError } from '@/lib/services/audio-mastering/types';

const PASS1_STDERR_FIXTURE = `
[some ffmpeg banner output]
[Parsed_loudnorm_5 @ 0x7f] {
        "input_i" : "-22.31",
        "input_tp" : "-3.10",
        "input_lra" : "11.40",
        "input_thresh" : "-32.50",
        "output_i" : "-16.00",
        "output_tp" : "-1.50",
        "output_lra" : "9.00",
        "output_thresh" : "-26.00",
        "normalization_type" : "dynamic",
        "target_offset" : "0.50"
}
`;

const PASS2_STDERR_FIXTURE = `
Input #0, mp3, from '/tmp/master-in.mp3':
  Duration: 00:01:23.45, start: 0.025057, bitrate: 192 kb/s
[Parsed_loudnorm_5 @ 0x7f]
Input Integrated:    -22.3 LUFS
Input True Peak:      -3.1 dBTP
Input LRA:            11.4 LU
Input Threshold:     -32.5 LUFS

Output Integrated:   -16.0 LUFS
Output True Peak:     -1.5 dBTP
Output LRA:            8.4 LU
Output Threshold:    -26.1 LUFS

Normalization Type:   Linear
Target Offset:        +0.5 LU
`;

describe('parseLoudnormPass1', () => {
  it('extracts all five required fields from JSON block', () => {
    const stats = parseLoudnormPass1(PASS1_STDERR_FIXTURE);
    expect(stats.inputI).toBeCloseTo(-22.31);
    expect(stats.inputTp).toBeCloseTo(-3.1);
    expect(stats.inputLra).toBeCloseTo(11.4);
    expect(stats.inputThresh).toBeCloseTo(-32.5);
    expect(stats.targetOffset).toBeCloseTo(0.5);
  });

  it('throws MasteringError when no JSON block is present', () => {
    expect(() => parseLoudnormPass1('just some logs, no json')).toThrow(MasteringError);
  });

  it('throws MasteringError when JSON is malformed', () => {
    expect(() => parseLoudnormPass1('{ this is not valid json }')).toThrow(MasteringError);
  });

  it('throws MasteringError when a required field is missing', () => {
    const truncated = `prefix { "input_i": "-22.0", "input_tp": "-3.0" } suffix`;
    expect(() => parseLoudnormPass1(truncated)).toThrow(MasteringError);
  });
});

describe('parseLoudnormPass2', () => {
  it('extracts all four output fields from summary block', () => {
    const stats = parseLoudnormPass2(PASS2_STDERR_FIXTURE);
    expect(stats.outputI).toBeCloseTo(-16);
    expect(stats.outputTp).toBeCloseTo(-1.5);
    expect(stats.outputLra).toBeCloseTo(8.4);
    expect(stats.outputThresh).toBeCloseTo(-26.1);
  });

  it('throws MasteringError when expected fields are missing', () => {
    expect(() => parseLoudnormPass2('Output Integrated: -16.0 LUFS only')).toThrow(
      MasteringError,
    );
  });
});

describe('parseDurationSec', () => {
  it('parses Duration line into seconds', () => {
    expect(parseDurationSec(PASS2_STDERR_FIXTURE)).toBeCloseTo(83.45, 2);
  });

  it('returns null when no Duration line is present', () => {
    expect(parseDurationSec('just random text')).toBeNull();
  });
});
