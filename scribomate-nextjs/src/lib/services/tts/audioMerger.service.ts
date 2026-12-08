/**
 * Audio Merger Service
 *
 * Merges multiple MP3 audio buffers into a single MP3 file.
 * Uses node-id3 for ID3 tag handling to ensure clean concatenation.
 *
 * @since TTS Chunking Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Uses centralized config + input validation
 */

import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';

// node-id3 types are incomplete - removeTagsFromBuffer exists at runtime
// eslint-disable-next-line @typescript-eslint/no-require-imports
const NodeID3 = require('node-id3') as {
  removeTagsFromBuffer: (buffer: Buffer) => Buffer | false;
  write: (tags: Record<string, string | undefined>, buffer: Buffer) => Buffer | false;
};

/**
 * Result of audio merge operation
 */
export interface AudioMergeResult {
  /** Merged audio buffer */
  buffer: Buffer;
  /** Total size in bytes */
  totalSize: number;
  /** Number of chunks merged */
  chunkCount: number;
}

/**
 * Options for audio merge
 */
export interface AudioMergeOptions {
  /** Whether to strip ID3 tags from chunks (default: true) */
  stripId3Tags?: boolean;
  /** Skip MP3 validation for buffers (use with caution, only for trusted sources) */
  skipValidation?: boolean;
  /** ID3 tags to add to the final output (optional) */
  outputTags?: {
    title?: string;
    artist?: string;
    album?: string;
  };
}

const DEFAULT_OPTIONS: AudioMergeOptions = {
  stripId3Tags: true,
};

/**
 * Audio Merger Service Class
 */
export class AudioMergerService {
  /**
   * Merge multiple MP3 buffers into a single MP3 file
   *
   * Strategy:
   * 1. Validate all input buffers for MP3 format
   * 2. Strip ID3 tags from all input buffers (prevents tags in middle of audio)
   * 3. Concatenate raw MP3 frame data
   * 4. Optionally add new ID3 tags to the output
   *
   * @param buffers - Array of MP3 buffers to merge
   * @param options - Merge options
   * @returns AudioMergeResult with merged buffer and metadata
   * @throws Error if no buffers provided, invalid buffers, or merge fails
   */
  mergeBuffers(
    buffers: Buffer[],
    options?: AudioMergeOptions
  ): AudioMergeResult {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    if (!buffers || buffers.length === 0) {
      throw new Error('No audio buffers provided for merging');
    }

    // Validate all input buffers before processing (unless skipValidation is set)
    if (!opts.skipValidation) {
      for (let i = 0; i < buffers.length; i++) {
        if (!this.validateMp3Buffer(buffers[i])) {
          throw new Error(
            `Invalid MP3 buffer at index ${i}: Missing ID3v2 header or MP3 frame sync`
          );
        }
      }
    }

    // Single buffer - just return it (optionally with new tags)
    if (buffers.length === 1) {
      let outputBuffer = buffers[0];

      if (opts.outputTags) {
        outputBuffer = this.addTags(outputBuffer, opts.outputTags);
      }

      return {
        buffer: outputBuffer,
        totalSize: outputBuffer.length,
        chunkCount: 1,
      };
    }

    // Multiple buffers - process and merge
    const processedBuffers = buffers.map((buffer, index) => {
      try {
        return opts.stripId3Tags
          ? this.stripId3Tags(buffer)
          : buffer;
      } catch (error) {
        // If stripping fails, use original buffer
        logger.warn(`Failed to strip ID3 tags from chunk ${index + 1}, using original`, {
          context: 'AudioMerger',
          error: String(error)
        });
        return buffer;
      }
    });

    // Concatenate all buffers
    const mergedBuffer = Buffer.concat(processedBuffers);

    // Optionally add tags to output
    const finalBuffer = opts.outputTags
      ? this.addTags(mergedBuffer, opts.outputTags)
      : mergedBuffer;

    return {
      buffer: finalBuffer,
      totalSize: finalBuffer.length,
      chunkCount: buffers.length,
    };
  }

  /**
   * Strip ID3 tags from an MP3 buffer
   *
   * Removes both ID3v1 (end of file) and ID3v2 (start of file) tags
   * to ensure clean concatenation without metadata in the middle.
   *
   * @param buffer - MP3 buffer with potential ID3 tags
   * @returns Clean MP3 buffer without ID3 tags
   */
  private stripId3Tags(buffer: Buffer): Buffer {
    // node-id3's removeTagsFromBuffer handles both ID3v1 and ID3v2
    const cleanBuffer = NodeID3.removeTagsFromBuffer(buffer);

    // removeTagsFromBuffer returns Buffer | false
    if (cleanBuffer === false) {
      // No tags found or removal failed - return original
      return buffer;
    }

    return cleanBuffer;
  }

  /**
   * Add ID3 tags to an MP3 buffer
   *
   * @param buffer - MP3 buffer
   * @param tags - Tags to add
   * @returns MP3 buffer with ID3 tags
   */
  private addTags(
    buffer: Buffer,
    tags: { title?: string; artist?: string; album?: string }
  ): Buffer {
    const taggedBuffer = NodeID3.write(tags, buffer);

    // write returns Buffer | false
    if (taggedBuffer === false) {
      // Tag writing failed - return original
      return buffer;
    }

    return taggedBuffer;
  }

  /**
   * Validate that a buffer appears to be valid MP3 data
   *
   * Checks for MP3 frame sync word or ID3 header at the start.
   *
   * @param buffer - Buffer to validate
   * @returns true if buffer appears to be valid MP3
   */
  validateMp3Buffer(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 4) {
      return false;
    }

    // Check for ID3v2 header ("ID3")
    if (
      buffer[0] === 0x49 && // 'I'
      buffer[1] === 0x44 && // 'D'
      buffer[2] === 0x33    // '3'
    ) {
      return true;
    }

    // Check for MP3 frame sync (0xFF followed by 0xE0-0xFF)
    // The sync word is 11 bits of 1s, so first byte is always 0xFF
    // and second byte has at least the top 3 bits set (0xE0)
    if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
      return true;
    }

    return false;
  }

  /**
   * Calculate total duration estimate from merged audio
   *
   * Note: This is a rough estimate based on typical TTS bitrates.
   * Actual duration depends on encoding parameters.
   *
   * @param totalBytes - Total size of merged audio in bytes
   * @param bitrateKbps - Assumed bitrate in kbps (defaults to config value)
   * @returns Estimated duration in milliseconds
   */
  estimateDuration(totalBytes: number, bitrateKbps: number = EXPORT_CONFIG.tts.defaultBitrate): number {
    // Duration = (size in bits) / (bitrate in bits per second)
    // = (bytes * 8) / (kbps * 1000) seconds
    // = (bytes * 8) / (kbps * 1000) * 1000 ms
    // = (bytes * 8) / kbps ms
    return Math.round((totalBytes * 8) / bitrateKbps);
  }

  /**
   * Generate a silent MP3 buffer of the specified duration.
   *
   * Uses a 50ms silent MP3 segment generated with ffmpeg (24kHz mono).
   * Matches Google TTS Chirp3-HD output sample rate for seamless concatenation.
   * For longer durations, the segment is repeated.
   *
   * @param durationMs - Duration of silence in milliseconds
   * @returns Buffer containing silent MP3 data
   */
  generateSilence(durationMs: number): Buffer {
    if (durationMs <= 0) {
      return Buffer.alloc(0);
    }

    // 50ms silent MP3 segment (24kHz, mono, 32kbps) - matches Google TTS Chirp3-HD output
    // Generated with: ffmpeg -y -f lavfi -i anullsrc=r=24000:cl=mono -t 0.05 -b:a 32k -f mp3
    // prettier-ignore
    const SILENCE_50MS_BASE64 = 'SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYyLjMuMTAwAAAAAAAAAAAAAAD/84TAAAAAAAAAAAAASW5mbwAAAA8AAAAFAAACoABtbW1tbW1tbW1tbW1tbW1tbW1tkpKSkpKSkpKSkpKSkpKSkpKSkpK2tra2tra2tra2tra2tra2tra2ttvb29vb29vb29vb29vb29vb29vb//////////////////////////8AAAAATGF2YzYyLjExAAAAAAAAAAAAAAAAJARQAAAAAAAAAqC9P8gWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/80TEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy7/80TEUwAAA0gAAAAAMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy7/80TEpgAAA0gAAAAAMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';

    const SEGMENT_DURATION_MS = 50;
    const segmentBuffer = Buffer.from(SILENCE_50MS_BASE64, 'base64');
    const segmentsNeeded = Math.ceil(durationMs / SEGMENT_DURATION_MS);

    // Create buffer with repeated silence segments
    const segments: Buffer[] = [];
    for (let i = 0; i < segmentsNeeded; i++) {
      segments.push(segmentBuffer);
    }

    return Buffer.concat(segments);
  }
}

// Export singleton instance
export const audioMergerService = new AudioMergerService();
