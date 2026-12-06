import { app, net } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CacheStats, FolderEntry, LibraryScanResult, Track } from '../../src/types/music';
import {
  extractRawEmbeddedLyricsText,
  parseAudioMetadataSmart,
  sniffAudioContainer,
} from './audioSniff';

const AUDIO_EXTENSIONS = new Set([
  '.flac',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
  '.aiff',
  '.aif',
]);

const ENCRYPTED_EXTENSIONS = new Set([
  '.mflac',
  '.mgg',
  '.qmc0',
  '.qmc3',
  '.qmcflac',
  '.qmcogg',
  '.ncm',
  '.kgm',
  '.kwm',
  '.tm0',
  '.tm3',
]);

const COVER_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const GENERIC_COVER_NAMES = ['cover', 'folder', 'front', 'album'];

interface CachedTrackEntry {
  mtimeMs: number;
  fileSize: number;
  track: Track;
  coverMissAt?: number;
}

const COVER_MISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function normalizeMatchStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_~・·:：'"`’‘「」『』()（）\[\]【】《》!?！？.,，。/\\&]+/g, '');
}

function cleanCoverTitle(raw: string): string {
  return raw
    .replace(
      /\s*[\(\[（【]\s*(?:feat\.?|ft\.?|with|ver\.?|version|tv\s*size|full|live|instrumental|off\s*vocal|explicit|remaster(?:ed)?)[^)\]）】]*[\)\]）】]/gi,
      ''
    )
    .replace(/\s*[\(（][^()（）]{2,}[\)）]\s*$/, '')
    .trim();
}

function cleanCoverArtist(track: Track): string {
  const vocaloids = ['初音ミク', '初音未来', 'hatsune miku', '可不', 'kafu', '重音テト'];
  const list = track.artists.length ? track.artists : [track.artist];
  const nonVoc = list.find(
    (a) => !vocaloids.some((v) => a.toLowerCase().includes(v.toLowerCase()))
  );
  return (nonVoc || list[0] || '')
    .replace(/\s*[\(（][^()（）]+[\)）]\s*/g, ' ')
    .trim();
}

function isPlausibleCoverHit(
  track: Track,
  candTitle: string,
  candArtist: string
): boolean {
  const tNorm = normalizeMatchStr(cleanCoverTitle(track.title) || track.title);
  const cNorm = normalizeMatchStr(cleanCoverTitle(candTitle) || candTitle);
  const aNorm = normalizeMatchStr(cleanCoverArtist(track));
  const caNorm = normalizeMatchStr(candArtist);

  const titleOk =
    Boolean(tNorm && cNorm) &&
    (tNorm === cNorm || cNorm.includes(tNorm) || tNorm.includes(cNorm));
  const artistOk =
    !aNorm ||
    aNorm === '未知歌手' ||
    (Boolean(caNorm) && (caNorm.includes(aNorm) || aNorm.includes(caNorm)));

  return titleOk && artistOk;
}

function sha1(input: string | Buffer): string {
  return crypto.createHash('sha1').update(input).digest('hex');
}

function parseFilenameFallback(fileName: string): { title: string; artist: string } {
  const stem = path.basename(fileName, path.extname(fileName)).trim();
  const sepIndex = stem.indexOf(' - ');
  if (sepIndex > 0) {
    const artist = stem.slice(0, sepIndex).replace(/\s*_\s*/g, ' / ').trim();
    const title = stem.slice(sepIndex + 3).trim();
    if (title) return { title, artist: artist || '未知歌手' };
  }
  return { title: stem || '未知曲目', artist: '未知歌手' };
}

function isDirtyTitleTag(rawTitle: string): boolean {
  const t = rawTitle.trim();
  if (!t) return true;
  // ISRC recording codes mistakenly written into TITLE tag (e.g. "JPB602200273", "USRC17607839")
  if (/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(t)) return true;
  // Numeric platform IDs like "20089350_896842" or long pure digits/underscores
  if (/^[\d_\-\s]{5,}$/.test(t) && (t.includes('_') || t.length >= 6)) return true;
  // Long hex hash
  if (/^[0-9a-f]{12,}$/i.test(t)) return true;
  // Generic placeholder tags
  if (/^(?:track|audio|song|untitled)\s*#?\d*$/i.test(t)) return true;
  // Mojibake replacement character
  if (t.includes('\ufffd')) return true;
  return false;
}

function splitArtists(raw?: string | string[]): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const result: string[] = [];
  for (const item of items) {
    for (const part of item.split(/[\/、&]|(?:\s+feat\.?\s+)|(?:\s+ft\.?\s+)/i)) {
      const cleaned = part.trim();
      if (cleaned && !result.includes(cleaned)) result.push(cleaned);
    }
  }
  return result;
}

function formatExtLabel(ext: string, codec?: string): string {
  const cleanExt = ext.replace('.', '').toUpperCase();
  if (cleanExt === 'FLAC' || codec?.toUpperCase().includes('FLAC')) return 'FLAC';
  if (cleanExt === 'M4A' && codec?.toUpperCase().includes('ALAC')) return 'ALAC';
  return cleanExt || 'AUDIO';
}

export class LibraryService {
  readonly coversDir: string;
  readonly lyricsDir: string;
  private readonly cachePath: string;
  private trackCache: Record<string, CachedTrackEntry> = {};
  private currentResult: LibraryScanResult = {
    tracks: [],
    skippedEncryptedCount: 0,
    skippedEncryptedSample: [],
    folderCounts: {},
    scannedAt: 0,
  };
  private watchers: fs.FSWatcher[] = [];
  private debounceTimer: NodeJS.Timeout | null = null;
  private activeScanPromise: Promise<LibraryScanResult> | null = null;
  private pendingFolders: FolderEntry[] | null = null;
  private onUpdatedCallback?: (result: LibraryScanResult) => void;
  private onProgressCallback?: (progress: { current: number; total: number; file: string }) => void;

  constructor() {
    const userData = app.getPath('userData');
    this.coversDir = path.join(userData, 'covers');
    this.lyricsDir = path.join(userData, 'lyrics');
    this.cachePath = path.join(userData, 'library-cache.json');
    fs.mkdirSync(this.coversDir, { recursive: true });
    fs.mkdirSync(this.lyricsDir, { recursive: true });
    this.loadCache();
  }

  setCallbacks(
    onUpdated: (result: LibraryScanResult) => void,
    onProgress: (progress: { current: number; total: number; file: string }) => void
  ): void {
    this.onUpdatedCallback = onUpdated;
    this.onProgressCallback = onProgress;
  }

  private loadCache(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        this.trackCache = JSON.parse(fs.readFileSync(this.cachePath, 'utf-8'));
      }
    } catch {
      this.trackCache = {};
    }
  }

  private saveCache(): void {
    try {
      fs.writeFileSync(this.cachePath, JSON.stringify(this.trackCache), 'utf-8');
    } catch (err) {
      console.error('[LibraryService] Failed to save cache:', err);
    }
  }

  flushCache(): void {
    this.saveCache();
  }

  emitUpdated(): void {
    this.onUpdatedCallback?.({ ...this.currentResult, tracks: [...this.currentResult.tracks] });
  }

  shouldFetchCover(track: Track, forceRetry = false): boolean {
    if (track.coverUrl) return false;
    if (forceRetry) return true;
    const cached = this.trackCache[track.filePath];
    if (cached?.coverMissAt && Date.now() - cached.coverMissAt < COVER_MISS_TTL_MS) {
      return false;
    }
    return true;
  }

  getLibrary(): LibraryScanResult {
    return this.currentResult;
  }

  getTrackById(trackId: string): Track | undefined {
    return this.currentResult.tracks.find((t) => t.id === trackId);
  }

  private saveCoverBuffer(data: Uint8Array, mime?: string): string {
    const buf = Buffer.from(data);
    const hash = sha1(buf);
    const ext = mime?.includes('png') ? '.png' : mime?.includes('webp') ? '.webp' : '.jpg';
    const fileName = `${hash}${ext}`;
    const target = path.join(this.coversDir, fileName);
    if (!fs.existsSync(target)) {
      fs.writeFileSync(target, buf);
    }
    return `lumen-media://cover/${fileName}`;
  }

  private findFolderCover(audioFilePath: string): string | null {
    const dir = path.dirname(audioFilePath);
    const stem = path.basename(audioFilePath, path.extname(audioFilePath));

    for (const ext of COVER_IMAGE_EXTS) {
      const sameName = path.join(dir, `${stem}${ext}`);
      if (fs.existsSync(sameName)) {
        try {
          const buf = fs.readFileSync(sameName);
          return this.saveCoverBuffer(buf, ext === '.png' ? 'image/png' : 'image/jpeg');
        } catch {
          // ignore
        }
      }
    }

    for (const base of GENERIC_COVER_NAMES) {
      for (const ext of COVER_IMAGE_EXTS) {
        const candidate = path.join(dir, `${base}${ext}`);
        if (fs.existsSync(candidate)) {
          try {
            const buf = fs.readFileSync(candidate);
            return this.saveCoverBuffer(buf, ext === '.png' ? 'image/png' : 'image/jpeg');
          } catch {
            // ignore
          }
        }
      }
    }

    return null;
  }

  private collectFiles(
    folderPath: string,
    recursive: boolean
  ): { audioFiles: string[]; encryptedFiles: string[] } {
    const audioFiles: string[] = [];
    const encryptedFiles: string[] = [];

    const walk = (dir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (recursive) walk(full);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (AUDIO_EXTENSIONS.has(ext)) {
            audioFiles.push(full);
          } else if (ENCRYPTED_EXTENSIONS.has(ext)) {
            encryptedFiles.push(entry.name);
          }
        }
      }
    };

    if (fs.existsSync(folderPath)) {
      walk(folderPath);
    }
    return { audioFiles, encryptedFiles };
  }

  async scanFolders(folders: FolderEntry[]): Promise<LibraryScanResult> {
    if (this.activeScanPromise) {
      this.pendingFolders = folders;
      return this.activeScanPromise;
    }

    const run = async (targetFolders: FolderEntry[]): Promise<LibraryScanResult> => {
      try {
        return await this.executeScan(targetFolders);
      } finally {
        const queued = this.pendingFolders;
        this.pendingFolders = null;
        if (queued) {
          this.activeScanPromise = run(queued);
        } else {
          this.activeScanPromise = null;
        }
      }
    };

    this.activeScanPromise = run(folders);
    return this.activeScanPromise;
  }

  private async executeScan(folders: FolderEntry[]): Promise<LibraryScanResult> {
      const enabledFolders = folders.filter((f) => f.enabled && fs.existsSync(f.path));
      const allJobs: Array<{ filePath: string; folderPath: string }> = [];
      const seenPaths = new Set<string>();
      const folderCounts: Record<string, number> = {};
      const skippedEncryptedSample: string[] = [];
      let skippedEncryptedCount = 0;

      for (const folder of enabledFolders) {
        const { audioFiles, encryptedFiles } = this.collectFiles(folder.path, folder.recursive);
        folderCounts[folder.path] = audioFiles.length;
        skippedEncryptedCount += encryptedFiles.length;
        for (const name of encryptedFiles) {
          if (skippedEncryptedSample.length < 12) skippedEncryptedSample.push(name);
        }
        for (const fp of audioFiles) {
          const norm = fp.toLowerCase();
          if (!seenPaths.has(norm)) {
            seenPaths.add(norm);
            allJobs.push({ filePath: fp, folderPath: folder.path });
          }
        }
      }

      const tracks: Track[] = [];
      const total = allJobs.length;

      for (let i = 0; i < total; i++) {
        const { filePath, folderPath } = allJobs[i];
        const fileName = path.basename(filePath);
        if (i % 6 === 0 || i === total - 1) {
          this.onProgressCallback?.({ current: i + 1, total, file: fileName });
        }

        try {
          const stat = fs.statSync(filePath);
          const cached = this.trackCache[filePath];
          const fallback = parseFilenameFallback(fileName);
          const cachedHasDirtyTitle =
            cached &&
            isDirtyTitleTag(cached.track.title) &&
            !isDirtyTitleTag(fallback.title);

          if (cachedHasDirtyTitle && cached) {
            // Invalidate stale lyrics cache that was matched using the dirty numeric ID
            const staleLyrPath = path.join(this.lyricsDir, `${cached.track.id}.json`);
            try {
              if (fs.existsSync(staleLyrPath)) fs.unlinkSync(staleLyrPath);
            } catch {
              // ignore
            }
          }

          if (
            cached &&
            !cachedHasDirtyTitle &&
            cached.mtimeMs === stat.mtimeMs &&
            cached.fileSize === stat.size
          ) {
            // Ensure cover file still exists if cached had one
            let coverUrl = cached.track.coverUrl;
            if (coverUrl && coverUrl.startsWith('lumen-media://cover/')) {
              const cf = path.join(this.coversDir, coverUrl.replace('lumen-media://cover/', ''));
              if (!fs.existsSync(cf)) coverUrl = null;
            }
            tracks.push({ ...cached.track, folderPath, coverUrl });
            continue;
          }

          const track = await this.parseTrack(filePath, folderPath, stat);
          if (!track) {
            // Non-standard / encrypted / undecodable binary disguised with an audio extension
            skippedEncryptedCount++;
            if (skippedEncryptedSample.length < 12) skippedEncryptedSample.push(fileName);
            if (folderCounts[folderPath] > 0) folderCounts[folderPath]--;
            continue;
          }
          this.trackCache[filePath] = {
            mtimeMs: stat.mtimeMs,
            fileSize: stat.size,
            track,
          };
          tracks.push(track);
        } catch (err) {
          console.error('[LibraryService] Failed to parse:', filePath, err);
        }
      }

      tracks.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'));
      this.saveCache();

      this.currentResult = {
        tracks,
        skippedEncryptedCount,
        skippedEncryptedSample,
        folderCounts,
        scannedAt: Date.now(),
      };

      this.onUpdatedCallback?.(this.currentResult);
      return this.currentResult;
  }

  private async parseTrack(
    filePath: string,
    folderPath: string,
    stat: fs.Stats
  ): Promise<Track | null> {
    const fileName = path.basename(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const fallback = parseFilenameFallback(fileName);

    const detected = sniffAudioContainer(filePath);
    if (!detected.valid) {
      return null;
    }

    let title = fallback.title;
    let artist = fallback.artist;
    let artists = splitArtists(fallback.artist);
    let album = '未知专辑';
    let albumArtist = artist;
    let year: number | undefined;
    let trackNo: number | undefined;
    let duration = 0;
    let sampleRate: number | undefined;
    let bitsPerSample: number | undefined;
    let bitrate: number | undefined;
    let codec: string | undefined;
    let formatLabel = detected.formatLabel;
    let lossless = detected.lossless;
    let coverUrl: string | null = null;
    let hasEmbeddedLyrics = false;

    try {
      const parsed = await parseAudioMetadataSmart(filePath, {
        duration: true,
        skipCovers: false,
      });
      if (parsed) {
        const c = parsed.meta.common;
        const f = parsed.meta.format;

        if (c.title?.trim() && (!isDirtyTitleTag(c.title) || isDirtyTitleTag(fallback.title))) {
          title = c.title.trim();
        }
        const rawArtist = c.artist?.trim() || (c.artists?.length ? c.artists.join(' / ') : '');
        if (rawArtist) {
          artist = rawArtist;
          artists = splitArtists(c.artists?.length ? c.artists : rawArtist);
        }
        if (c.album?.trim()) album = c.album.trim();
        if (c.albumartist?.trim()) albumArtist = c.albumartist.trim();
        else albumArtist = artists[0] || artist;
        if (c.year) year = c.year;
        if (c.track?.no) trackNo = c.track.no;

        duration = f.duration ?? 0;
        sampleRate = f.sampleRate;
        bitsPerSample = f.bitsPerSample;
        bitrate = f.bitrate ? Math.round(f.bitrate / 1000) : undefined;
        codec = f.codec;
        if (typeof f.lossless === 'boolean') lossless = f.lossless;
        if (detected.formatLabel === 'M4A' && codec?.toUpperCase().includes('ALAC')) {
          formatLabel = 'ALAC';
          lossless = true;
        } else if (detected.formatLabel === 'OGG' && codec?.toUpperCase().includes('OPUS')) {
          formatLabel = 'OPUS';
        }

        if (c.picture && c.picture.length > 0) {
          coverUrl = this.saveCoverBuffer(c.picture[0].data, c.picture[0].format);
        }
        if (
          (c.lyrics && c.lyrics.length > 0) ||
          Boolean(extractRawEmbeddedLyricsText(parsed.meta))
        ) {
          hasEmbeddedLyrics = true;
        }
      }
    } catch (err) {
      console.warn('[LibraryService] Metadata parse fallback for:', fileName, err);
    }

    if (!coverUrl) {
      coverUrl = this.findFolderCover(filePath);
    }

    return {
      id: sha1(filePath.toLowerCase()),
      filePath,
      fileName,
      folderPath,
      title,
      artist,
      artists: artists.length ? artists : [artist],
      album,
      albumArtist,
      year,
      trackNo,
      duration,
      format: formatLabel || formatExtLabel(ext, codec),
      lossless,
      sampleRate,
      bitsPerSample,
      bitrate,
      fileSize: stat.size,
      mtimeMs: stat.mtimeMs,
      coverUrl,
      hasEmbeddedLyrics,
    };
  }

  private async lookupCoverImageUrl(track: Track): Promise<string | null> {
    const title = cleanCoverTitle(track.title) || track.title;
    const artist = cleanCoverArtist(track);
    const query = `${title} ${artist === '未知歌手' ? '' : artist}`.trim();
    if (!query) return null;

    // 1. QQ Music via client_search_cp (highest coverage for CJK / Vocaloid / QQ-origin library)
    try {
      const qqUrl = `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=5&w=${encodeURIComponent(
        query
      )}&format=json`;
      const res = await net.fetch(qqUrl, {
        headers: {
          Referer: 'https://y.qq.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          code?: number;
          data?: {
            song?: {
              list?: Array<{
                songname?: string;
                singer?: Array<{ name?: string }>;
                albummid?: string;
              }>;
            };
          };
        };
        const songs = data.data?.song?.list ?? [];
        const match =
          songs.find(
            (s) =>
              s.albummid &&
              isPlausibleCoverHit(
                track,
                s.songname || '',
                (s.singer ?? []).map((x) => x.name || '').join(' ')
              )
          ) ?? songs.find((s) => s.albummid);
        if (match?.albummid) {
          return `https://y.gtimg.cn/music/photo_new/T002R500x500M000${match.albummid}.jpg`;
        }
      }
    } catch {
      // fallback to NetEase
    }

    // 2. NetEase Cloud Music (cloudsearch/pc returns al.picUrl directly)
    try {
      const url = `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(
        query
      )}&type=1&limit=5`;
      const res = await net.fetch(url, {
        headers: {
          Referer: 'https://music.163.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          result?: {
            songs?: Array<{
              name?: string;
              ar?: Array<{ name?: string }>;
              al?: { picUrl?: string };
            }>;
          };
        };
        const songs = data.result?.songs ?? [];
        const match =
          songs.find(
            (s) =>
              s.al?.picUrl &&
              isPlausibleCoverHit(
                track,
                s.name || '',
                (s.ar ?? []).map((x) => x.name || '').join(' ')
              )
          ) ?? songs.find((s) => s.al?.picUrl);
        if (match?.al?.picUrl) {
          return `${match.al.picUrl.replace(/^http:/, 'https:')}?param=500y500`;
        }
      }
    } catch {
      // fallback to iTunes
    }

    // 3. iTunes Search API (Western / Global high-res fallback)
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        query
      )}&entity=song&limit=5`;
      const res = await net.fetch(url, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{ artworkUrl100?: string; trackName?: string; artistName?: string }>;
        };
        const results = json.results ?? [];
        const match =
          results.find(
            (r) =>
              r.artworkUrl100 &&
              isPlausibleCoverHit(track, r.trackName || '', r.artistName || '')
          ) ?? results.find((r) => r.artworkUrl100);
        if (match?.artworkUrl100) {
          return match.artworkUrl100.replace(/100x100bb/i, '600x600bb');
        }
      }
    } catch {
      // ignore
    }

    return null;
  }

  async fetchMissingCover(
    trackId: string,
    opts: { silent?: boolean; deferCacheSave?: boolean } = {}
  ): Promise<string | null> {
    const track = this.getTrackById(trackId);
    if (!track) return null;
    if (track.coverUrl) return track.coverUrl;

    // Check if another track from the exact same non-generic album already has a cover
    if (track.album && track.album !== '未知专辑') {
      const sibling = this.currentResult.tracks.find(
        (t) =>
          t.coverUrl &&
          t.album.toLowerCase() === track.album.toLowerCase() &&
          t.albumArtist.toLowerCase() === track.albumArtist.toLowerCase()
      );
      if (sibling?.coverUrl) {
        track.coverUrl = sibling.coverUrl;
        if (this.trackCache[track.filePath]) {
          this.trackCache[track.filePath].track.coverUrl = sibling.coverUrl;
          delete this.trackCache[track.filePath].coverMissAt;
          if (!opts.deferCacheSave) this.saveCache();
        }
        if (!opts.silent) this.emitUpdated();
        return sibling.coverUrl;
      }
    }

    try {
      const remoteUrl = await this.lookupCoverImageUrl(track);
      if (!remoteUrl) {
        if (this.trackCache[track.filePath]) {
          this.trackCache[track.filePath].coverMissAt = Date.now();
          if (!opts.deferCacheSave) this.saveCache();
        }
        return null;
      }

      const imgRes = await net.fetch(remoteUrl, {
        headers: {
          Referer: remoteUrl.includes('gtimg.cn') ? 'https://y.qq.com/' : 'https://music.163.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!imgRes.ok) return null;

      const buf = new Uint8Array(await imgRes.arrayBuffer());
      // Guard against tiny error/placeholder responses (< 2 KB)
      if (buf.byteLength < 2048) return null;

      const coverUrl = this.saveCoverBuffer(buf, imgRes.headers.get('content-type') || 'image/jpeg');

      // Apply to this track and any sibling tracks sharing the exact same non-generic album
      const targets =
        track.album && track.album !== '未知专辑'
          ? this.currentResult.tracks.filter(
              (t) =>
                !t.coverUrl &&
                t.album.toLowerCase() === track.album.toLowerCase() &&
                t.albumArtist.toLowerCase() === track.albumArtist.toLowerCase()
            )
          : [track];

      if (!targets.includes(track)) targets.push(track);

      for (const target of targets) {
        target.coverUrl = coverUrl;
        if (this.trackCache[target.filePath]) {
          this.trackCache[target.filePath].track.coverUrl = coverUrl;
          delete this.trackCache[target.filePath].coverMissAt;
        }
      }

      if (!opts.deferCacheSave) this.saveCache();
      if (!opts.silent) this.emitUpdated();
      return coverUrl;
    } catch {
      return null;
    }
  }

  watchFolders(folders: FolderEntry[], enabled: boolean): void {
    this.stopWatchers();
    if (!enabled) return;

    for (const folder of folders) {
      if (!folder.enabled || !fs.existsSync(folder.path)) continue;
      try {
        const watcher = fs.watch(
          folder.path,
          { recursive: folder.recursive },
          (_eventType, filename) => {
            if (!filename) return;
            const ext = path.extname(filename.toString()).toLowerCase();
            if (
              !AUDIO_EXTENSIONS.has(ext) &&
              !ENCRYPTED_EXTENSIONS.has(ext) &&
              !COVER_IMAGE_EXTS.includes(ext) &&
              ext !== '.lrc'
            ) {
              return;
            }
            if (this.debounceTimer) clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => {
              void this.scanFolders(folders);
            }, 800);
          }
        );
        watcher.on('error', () => {
          // ignore transient watcher errors on Windows
        });
        this.watchers.push(watcher);
      } catch (err) {
        console.warn('[LibraryService] Unable to watch folder:', folder.path, err);
      }
    }
  }

  stopWatchers(): void {
    for (const w of this.watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    this.watchers = [];
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  getCacheStats(): CacheStats {
    const measure = (dir: string) => {
      let count = 0;
      let bytes = 0;
      if (!fs.existsSync(dir)) return { count, bytes };
      for (const fn of fs.readdirSync(dir)) {
        try {
          const st = fs.statSync(path.join(dir, fn));
          if (st.isFile()) {
            count++;
            bytes += st.size;
          }
        } catch {
          // ignore
        }
      }
      return { count, bytes };
    };
    const c = measure(this.coversDir);
    const l = measure(this.lyricsDir);
    return {
      coverCount: c.count,
      coverBytes: c.bytes,
      lyricsCount: l.count,
      lyricsBytes: l.bytes,
    };
  }

  clearCache(kind: 'covers' | 'lyrics' | 'all'): CacheStats {
    const wipe = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const fn of fs.readdirSync(dir)) {
        try {
          fs.unlinkSync(path.join(dir, fn));
        } catch {
          // ignore
        }
      }
    };
    if (kind === 'covers' || kind === 'all') {
      wipe(this.coversDir);
      this.trackCache = {};
      this.saveCache();
    }
    if (kind === 'lyrics' || kind === 'all') {
      wipe(this.lyricsDir);
    }
    return this.getCacheStats();
  }
}
