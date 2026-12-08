/**
 * Magic-byte MIME sniffer for JPEG / PNG / WebP.
 *
 * Required because storage backends return the MIME type that was *declared*
 * at upload time. An attacker can upload a PDF with `contentType: image/jpeg`
 * and the metadata layer happily echoes it back. We only trust the first
 * bytes of the actual blob.
 *
 * @since Story ch02 security fix B3
 */

export type SniffedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Inspect the first bytes of a buffer and return the image MIME type it
 * *actually* is, or `null` when the header does not match any supported
 * image format.
 *
 * JPEG : FF D8 FF
 * PNG  : 89 50 4E 47 0D 0A 1A 0A
 * WEBP : 52 49 46 46 [4 bytes] 57 45 42 50   (RIFF....WEBP)
 */
export function sniffImageMime(buffer: Buffer): SniffedImageMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    // bytes 4..7 = file size (little endian) — ignore
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}
