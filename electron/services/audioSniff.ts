import fs from 'node:fs';
import path from 'node:path';
import { parseFile, parseStream, type IAudioMetadata, type IOptions } from 'music-metadata';

export interface DetectedAudioContainer {
  mimeType: string;
  formatLabel: string;
  lossless: boolean;
  valid: boolean;
}

const EXT_TO_MIME: Record<string, string> = {
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
};

/**
 * Inspects the first 16 bytes of an audio file to detect its true container format,
 * even when third-party downloaders (e.g. LX Music) save MP3/M4A streams with a `.flac` extension
 * or FLAC streams with a `.mp3` extension. Also identifies encrypted/non-standard binary blobs.
 */
export function sniffAudioContainer(filePath: string): DetectedAudioContainer {
  let buf: Buffer;
  try {
    const fd = fs.openSync(filePath, 'r');
    buf = Buffer.alloc(16);
    const n = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (n < 4) {
      return { mimeType: 'application/octet-stream', formatLabel: 'AUDIO', lossless: false, valid: false };
    }
  } catch {
    return { mimeType: 'application/octet-stream', formatLabel: 'AUDIO', lossless: false, valid: false };
  }

  const s4 = buf.subarray(0, 4).toString('ascii');
  const s3 = buf.subarray(0, 3).toString('ascii');
  const ftyp = buf.subarray(4, 8).toString('ascii');
  const s8_12 = buf.subarray(8, 12).toString('ascii');

  if (s4 === 'fLaC') {
    return { mimeType: 'audio/flac', formatLabel: 'FLAC', lossless: true, valid: true };
  }
  if (s3 === 'ID3') {
    return { mimeType: 'audio/mpeg', formatLabel: 'MP3', lossless: false, valid: true };
  }
  if (ftyp === 'ftyp') {
    return { mimeType: 'audio/mp4', formatLabel: 'M4A', lossless: false, valid: true };
  }
  if (s4 === 'OggS') {
    return { mimeType: 'audio/ogg', formatLabel: 'OGG', lossless: false, valid: true };
  }
  if (s4 === 'RIFF' && s8_12 === 'WAVE') {
    return { mimeType: 'audio/wav', formatLabel: 'WAV', lossless: true, valid: true };
  }
  if (s4 === 'FORM' && (s8_12 === 'AIFF' || s8_12 === 'AIFC')) {
    return { mimeType: 'audio/aiff', formatLabel: 'AIFF', lossless: true, valid: true };
  }
  // ADTS AAC syncword (0xFFF1 or 0xFFF9)
  if (buf[0] === 0xff && (buf[1] === 0xf1 || buf[1] === 0xf9)) {
    return { mimeType: 'audio/aac', formatLabel: 'AAC', lossless: false, valid: true };
  }
  // Raw MPEG-1/2 Layer 1-3 frame syncword (0xFF + 0xE0 mask, valid layer bits != 00)
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0) {
    return { mimeType: 'audio/mpeg', formatLabel: 'MP3', lossless: false, valid: true };
  }

  return {
    mimeType: 'application/octet-stream',
    formatLabel: path.extname(filePath).replace(/^\./, '').toUpperCase() || 'AUDIO',
    lossless: false,
    valid: false,
  };
}

/**
 * Parses metadata using the file's true magic-byte container so files with mismatched extensions
 * (e.g. MP3/M4A saved as `.flac`) never fail with `FourCC contains invalid characters`.
 */
export async function parseAudioMetadataSmart(
  filePath: string,
  options: IOptions
): Promise<{ meta: IAudioMetadata; detected: DetectedAudioContainer } | null> {
  const detected = sniffAudioContainer(filePath);
  if (!detected.valid) return null;

  const ext = path.extname(filePath).toLowerCase();
  const extMime = EXT_TO_MIME[ext];

  if (extMime === detected.mimeType) {
    const meta = await parseFile(filePath, options);
    return { meta, detected };
  }

  const stat = fs.statSync(filePath);
  const stream = fs.createReadStream(filePath);
  try {
    const meta = await parseStream(
      stream,
      { mimeType: detected.mimeType, size: stat.size },
      options
    );
    return { meta, detected };
  } finally {
    stream.destroy();
  }
}

/**
 * Extracts raw LRC / lyrics text directly from native tags (`vorbis:LYRICS`, `iTunes:©lyr`,
 * `ID3v2.*:USLT`, etc.) before music-metadata flattens multi-block LRC timestamps.
 */
export function extractRawEmbeddedLyricsText(meta: IAudioMetadata): string | null {
  const candidates: string[] = [];
  for (const tags of Object.values(meta.native || {})) {
    for (const tag of tags) {
      const id = tag.id.toLowerCase();
      if (
        id === 'lyrics' ||
        id === 'unsyncedlyrics' ||
        id === '©lyr' ||
        id === 'uslt' ||
        id.includes('lyrics')
      ) {
        let text = '';
        if (typeof tag.value === 'string') {
          text = tag.value;
        } else if (tag.value && typeof tag.value === 'object' && 'text' in tag.value) {
          const valObj = tag.value as { text?: unknown };
          if (typeof valObj.text === 'string') text = valObj.text;
        }
        if (text.trim().length > 0) {
          candidates.push(text.trim());
        }
      }
    }
  }
  if (candidates.length === 0) return null;
  // Prefer longest tag containing timestamps (most complete multi-block LRC)
  candidates.sort((a, b) => {
    const aHasTs = /\[\d{1,3}:\d{2}/.test(a) ? 1 : 0;
    const bHasTs = /\[\d{1,3}:\d{2}/.test(b) ? 1 : 0;
    if (aHasTs !== bHasTs) return bHasTs - aHasTs;
    return b.length - a.length;
  });
  return candidates[0];
}
