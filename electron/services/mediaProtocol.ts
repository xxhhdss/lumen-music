import { protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { sniffAudioContainer } from './audioSniff';

const MIME_MAP: Record<string, string> = {
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
};

function getMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const mapped = MIME_MAP[ext];
  // For audio files, verify magic bytes so MP3/M4A saved as .flac (e.g. LX Music) stream with true Content-Type
  if (mapped && mapped.startsWith('audio/')) {
    const detected = sniffAudioContainer(filePath);
    if (detected.valid) return detected.mimeType;
  }
  return mapped || 'application/octet-stream';
}

export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'lumen-media',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: false,
      },
    },
  ]);
}

export function registerMediaProtocolHandler(coversDir: string): void {
  protocol.handle('lumen-media', async (request) => {
    try {
      const url = new URL(request.url);
      let filePath: string | null = null;

      if (url.hostname === 'cover') {
        const fileName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
        if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
          return new Response('Forbidden', { status: 403 });
        }
        filePath = path.join(coversDir, fileName);
      } else if (url.hostname === 'file') {
        const encoded = url.searchParams.get('p');
        if (!encoded) return new Response('Bad Request', { status: 400 });
        filePath = Buffer.from(encoded, 'base64url').toString('utf-8');
      } else {
        return new Response('Not Found', { status: 404 });
      }

      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        return new Response('Not Found', { status: 404 });
      }

      const total = stat.size;
      const mime = getMime(filePath);
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (match) {
          let start: number;
          let end: number;
          if (!match[1] && match[2]) {
            const suffixLen = parseInt(match[2], 10);
            start = Math.max(0, total - suffixLen);
            end = total - 1;
          } else {
            start = match[1] ? parseInt(match[1], 10) : 0;
            end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
          }

          if (start >= total || start > end) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${total}` },
            });
          }

          const chunkSize = end - start + 1;
          const stream = fs.createReadStream(filePath, { start, end });
          stream.on('error', () => {});
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'Content-Type': mime,
              'Content-Length': String(chunkSize),
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'public, max-age=3600',
            },
          });
        }
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {});
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    } catch (err) {
      console.error('[mediaProtocol] Error:', err);
      return new Response('Internal Server Error', { status: 500 });
    }
  });
}
