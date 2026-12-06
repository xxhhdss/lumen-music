import { app, net } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Playlist,
  PlaylistImportResult,
  Track,
  UnmatchedPlaylistTrack,
} from '../../src/types/music';

interface QqPlaylistSong {
  id?: number;
  mid?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  interval?: number;
  singer?: Array<{ name?: string; title?: string }>;
  album?: { name?: string; title?: string };
}

interface QqPlaylistDetail {
  dissname?: string;
  desc?: string;
  total_song_num?: number;
  songlist?: QqPlaylistSong[];
}

const ARTIST_ALIAS_GROUPS: string[][] = [
  ['初音ミク', '初音未来', 'hatsune miku', 'miku'],
  ['可不', 'kafu'],
  ['鏡音リン', '镜音铃', 'kagamine rin'],
  ['鏡音レン', '镜音连', 'kagamine len'],
  ['巡音ルカ', '巡音流歌', 'megurine luka'],
  ['重音テト', '重音teto', 'kasane teto'],
  ['洛天依', 'luo tianyi'],
  ['月詠み', 'tsukuyomi'],
  ['yoasobi', 'ヨアソビ'],
  ['三月のパンタシア', '三月的幻想', 'sangatsu no phantasia'],
  ['orangestar', '蜜柑星p'],
  ['deco*27', 'デコ・ニーナ', 'deco27'],
  ['doriko', 'ドリコ'],
  ['majiko', 'まじ娘'],
  ['米津玄師', '米津玄师', 'kenshi yonezu', 'ハチ'],
  ['ずっと真夜中でいいのに', 'zutomayo'],
  ['ヨルシカ', 'yorushika'],
  ['ado', 'アド'],
  ['鹿乃', 'かの', 'kano'],
  ['あたらよ', 'atarayo'],
  ['ユイカ', 'yuika'],
  ['花譜', '花谱', 'kaf'],
  ['sekai no owari', '世界末日'],
  ['radwimps', 'ラッドウィンプス'],
  ['aimer', 'エメ'],
  ['lisa', 'リサ'],
  ['周杰伦', 'jay chou'],
  ['林俊杰', 'jj lin'],
  ['陈奕迅', 'eason chan'],
  ['邓紫棋', 'g.e.m.', 'gem'],
  ['薛之谦', 'joker xue'],
  ['25時、ナイトコードで。', '25时、nightcord见。', '25时', 'nightcord'],
  ['honeyworks', 'ハニーワークス'],
  ['kessoku band', '結束バンド', '团结乐队'],
  ['vaundy', 'バウンディ'],
  ['eve', 'イブ'],
  ['suis', 'ヨルシカ'],
  ['minami', '美波'],
  ['reol', 'れをる'],
  ['alan walker', '艾伦·沃克'],
  ['the chainsmokers', '烟鬼组合'],
  ['charlie puth', '查理·普斯'],
  ['ed sheeran', '艾德·希兰'],
  ['taylor swift', '泰勒·斯威夫特'],
  ['justin bieber', '贾斯汀·比伯'],
  ['maroon 5', '魔力红'],
  ['one direction', '单向乐队'],
  ['imagine dragons', '梦龙乐队'],
  ['coldplay', '酷玩乐队'],
  ['zedd', '捷德'],
  ['avicii', '艾维奇'],
];

const VERSION_KEYWORDS = [
  'acoustic',
  'remix',
  'live',
  'instrumental',
  'off vocal',
  'piano',
  'cover',
  '翻唱',
  '伴奏',
  '纯音乐',
  'sped up',
  'nightcore',
  'slowed',
  'tv size',
  'short',
  'orchestra',
  'vip',
  'radio edit',
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

function normStr(s: string): string {
  return decodeHtmlEntities(s)
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_~・·:：'"`’‘「」『』()（）\[\]【】《》!?！？.,，。/\\&+·★☆♪♫]+/g, '');
}

/**
 * Splits a song title into primary core title + parenthesized secondary text
 * (handles QQ/LX patterns like `13回目のリンカーネーション (第十三次的转世)` or `See You Again (feat. Charlie Puth)`).
 */
function parseTitleParts(raw: string): {
  full: string;
  primary: string;
  secondary: string[];
  noFeat: string;
  versionTags: Set<string>;
} {
  const decoded = decodeHtmlEntities(raw).trim();
  const full = normStr(decoded);

  const versionTags = new Set<string>();
  const lower = decoded.toLowerCase().normalize('NFKC');
  for (const kw of VERSION_KEYWORDS) {
    if (lower.includes(kw)) versionTags.add(kw);
  }

  const secondary: string[] = [];
  const parenRe = /[\(\[（【]([^()\[\]（）【】]+)[\)\]）】]/g;
  let m: RegExpExecArray | null;
  while ((m = parenRe.exec(decoded)) !== null) {
    const inside = m[1].trim();
    if (inside && !/^(?:feat\.?|ft\.?|with)\b/i.test(inside)) {
      const n = normStr(inside);
      if (n.length >= 2) secondary.push(n);
    }
  }

  const strippedParens = decoded
    .replace(/\s*[\(\[（【][^()\[\]（）【】]*[\)\]）】]\s*/g, ' ')
    .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, '')
    .trim();
  const primary = normStr(strippedParens) || full;

  const noFeat = normStr(
    decoded
      .replace(/\s*[\(\[（【]\s*(?:feat\.?|ft\.?|with)\b[^()\[\]（）【】]*[\)\]）】]/gi, '')
      .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, '')
  );

  return { full, primary, secondary, noFeat, versionTags };
}

function expandArtistSet(rawArtists: string[]): Set<string> {
  const tokens = new Set<string>();
  const add = (val: string) => {
    const clean = decodeHtmlEntities(val).trim();
    if (!clean) return;
    const n = normStr(clean);
    if (n.length >= 1) tokens.add(n);
    const parenRe = /^(.+?)\s*[\(（]([^()（）]+)[\)）]$/;
    const pm = parenRe.exec(clean);
    if (pm) {
      const a = normStr(pm[1]);
      const b = normStr(pm[2]);
      if (a.length >= 1) tokens.add(a);
      if (b.length >= 1) tokens.add(b);
    }
  };

  for (const entry of rawArtists) {
    for (const part of entry.split(/[\/、&,，;；]|(?:\s+feat\.?\s+)|(?:\s+ft\.?\s+)|(?:\s+x\s+)/i)) {
      add(part);
    }
  }

  for (const group of ARTIST_ALIAS_GROUPS) {
    const normGroup = group.map(normStr);
    if (normGroup.some((g) => tokens.has(g))) {
      for (const g of normGroup) tokens.add(g);
    }
  }
  return tokens;
}

function bigramDice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const map = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const c = map.get(bg) ?? 0;
    if (c > 0) {
      overlap++;
      map.set(bg, c - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

interface IndexedLocalTrack {
  track: Track;
  titleParts: ReturnType<typeof parseTitleParts>;
  fileTitleCandidates: Array<ReturnType<typeof parseTitleParts>>;
  artists: Set<string>;
  albumNorm: string;
}

function indexLocalTracks(tracks: Track[]): IndexedLocalTrack[] {
  return tracks.map((track) => {
    const stem = path.basename(track.fileName, path.extname(track.fileName));
    const dashIdx = stem.indexOf(' - ');
    const leftRaw = dashIdx > 0 ? stem.slice(0, dashIdx).trim() : stem;
    const rightRaw = dashIdx > 0 ? stem.slice(dashIdx + 3).trim() : '';

    // Support both "Title - Artist.flac" (LX Music) AND "Artist - Title.flac" (QQ/NetEase)
    const fileTitleCandidates = [parseTitleParts(leftRaw)];
    if (rightRaw) {
      fileTitleCandidates.push(parseTitleParts(rightRaw));
    }

    const artistInputs = [
      ...(track.artists?.length ? track.artists : [track.artist]),
      ...(leftRaw ? [leftRaw] : []),
      ...(rightRaw ? [rightRaw] : []),
    ];

    return {
      track,
      titleParts: parseTitleParts(track.title),
      fileTitleCandidates,
      artists: expandArtistSet(artistInputs),
      albumNorm: track.album && track.album !== '未知专辑' ? normStr(track.album) : '',
    };
  });
}

function scoreTitlePair(
  qq: ReturnType<typeof parseTitleParts>,
  loc: ReturnType<typeof parseTitleParts>
): number {
  if (!qq.full || !loc.full) return 0;
  if (qq.full === loc.full) return 100;
  if (qq.noFeat && loc.noFeat && qq.noFeat === loc.noFeat) return 94;
  if (qq.primary && loc.primary && qq.primary === loc.primary) return 88;

  // Match QQ primary against local parenthesized Chinese/alt title or vice versa
  if (qq.primary && loc.secondary.includes(qq.primary)) return 82;
  if (loc.primary && qq.secondary.includes(loc.primary)) return 82;
  for (const s of qq.secondary) {
    if (loc.secondary.includes(s) && s.length >= 2) return 76;
  }

  // Containment check for reasonably specific titles
  const minLen = Math.min(qq.primary.length, loc.primary.length);
  const maxLen = Math.max(qq.primary.length, loc.primary.length);
  if (minLen >= 3 && (qq.primary.includes(loc.primary) || loc.primary.includes(qq.primary))) {
    const ratio = minLen / maxLen;
    if (ratio >= 0.55) return 70;
    if (ratio >= 0.35) return 52;
  }

  const dice = Math.max(bigramDice(qq.primary, loc.primary), bigramDice(qq.full, loc.full));
  if (dice >= 0.82) return 72;
  if (dice >= 0.68) return 54;
  return 0;
}

function scoreArtistOverlap(qqArtists: Set<string>, locArtists: Set<string>): number {
  if (qqArtists.size === 0 || locArtists.size === 0) return 0;
  for (const q of qqArtists) {
    if (locArtists.has(q)) return 46;
  }
  for (const q of qqArtists) {
    if (q.length < 2) continue;
    for (const l of locArtists) {
      if (l.length >= 2 && (q.includes(l) || l.includes(q))) {
        return 30;
      }
    }
  }
  return -36;
}

function scoreCandidate(
  qqTitle: ReturnType<typeof parseTitleParts>,
  qqArtists: Set<string>,
  qqAlbumNorm: string,
  qqDuration: number,
  indexed: IndexedLocalTrack
): number {
  let titleScore = scoreTitlePair(qqTitle, indexed.titleParts);
  const locVersions = new Set(indexed.titleParts.versionTags);
  for (const ft of indexed.fileTitleCandidates) {
    titleScore = Math.max(titleScore, scoreTitlePair(qqTitle, ft) - 2);
    for (const v of ft.versionTags) locVersions.add(v);
  }
  if (titleScore < 50) return -999;

  const artistScore = scoreArtistOverlap(qqArtists, indexed.artists);

  // Version tag consistency (e.g. Acoustic vs Original vs Remix vs Cover)
  let versionAdj = 0;
  for (const v of qqTitle.versionTags) {
    if (locVersions.has(v)) versionAdj += 14;
    else versionAdj -= 16;
  }
  for (const v of locVersions) {
    if (!qqTitle.versionTags.has(v)) versionAdj -= 12;
  }

  let durAdj = 0;
  if (qqDuration > 0 && indexed.track.duration > 0) {
    const diff = Math.abs(qqDuration - indexed.track.duration);
    if (diff <= 2.5) durAdj = 24;
    else if (diff <= 6) durAdj = 14;
    else if (diff <= 12) durAdj = 5;
    else if (diff > 30) durAdj = -28;
    else if (diff > 18) durAdj = -12;
  }

  let albumAdj = 0;
  if (qqAlbumNorm && indexed.albumNorm) {
    if (qqAlbumNorm === indexed.albumNorm) albumAdj = 14;
    else if (
      Math.min(qqAlbumNorm.length, indexed.albumNorm.length) >= 3 &&
      (qqAlbumNorm.includes(indexed.albumNorm) || indexed.albumNorm.includes(qqAlbumNorm))
    ) {
      albumAdj = 8;
    }
  }

  // Slight tie-breaker preferring lossless FLAC over lossy MP3/M4A if duplicates exist
  const qualityTie = indexed.track.lossless ? 1 : 0;

  return titleScore + artistScore + versionAdj + durAdj + albumAdj + qualityTie;
}

export class PlaylistService {
  private readonly filePath: string;
  private playlists: Playlist[] = [];

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'playlists.json');
    this.playlists = this.load();
  }

  private load(): Playlist[] {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
        if (Array.isArray(parsed)) return parsed as Playlist[];
      }
    } catch (err) {
      console.error('[PlaylistService] Failed to load playlists:', err);
    }
    return [];
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.playlists, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PlaylistService] Failed to persist playlists:', err);
    }
  }

  getAll(): Playlist[] {
    return this.playlists;
  }

  create(name: string, description?: string, trackIds: string[] = []): Playlist {
    const cleanName = name.trim() || `歌单 ${this.playlists.length + 1}`;
    const uniqueIds = Array.from(new Set(trackIds.filter(Boolean)));
    const now = Date.now();
    const playlist: Playlist = {
      id: crypto.randomUUID(),
      name: cleanName,
      description: description?.trim() || undefined,
      trackIds: uniqueIds,
      createdAt: now,
      updatedAt: now,
    };
    this.playlists.push(playlist);
    this.persist();
    return playlist;
  }

  rename(id: string, name: string, description?: string): Playlist | null {
    const target = this.playlists.find((p) => p.id === id);
    if (!target) return null;
    const cleanName = name.trim();
    if (cleanName) target.name = cleanName;
    if (description !== undefined) {
      target.description = description.trim() || undefined;
    }
    target.updatedAt = Date.now();
    this.persist();
    return target;
  }

  delete(id: string): boolean {
    const idx = this.playlists.findIndex((p) => p.id === id);
    if (idx < 0) return false;
    this.playlists.splice(idx, 1);
    this.persist();
    return true;
  }

  addTracks(playlistId: string, trackIds: string[]): Playlist | null {
    const target = this.playlists.find((p) => p.id === playlistId);
    if (!target) return null;
    const existing = new Set(target.trackIds);
    let added = false;
    for (const tid of trackIds) {
      if (tid && !existing.has(tid)) {
        target.trackIds.push(tid);
        existing.add(tid);
        added = true;
      }
    }
    if (added) {
      target.updatedAt = Date.now();
      this.persist();
    }
    return target;
  }

  removeTrack(playlistId: string, trackId: string): Playlist | null {
    const target = this.playlists.find((p) => p.id === playlistId);
    if (!target) return null;
    const next = target.trackIds.filter((id) => id !== trackId);
    if (next.length !== target.trackIds.length) {
      target.trackIds = next;
      target.updatedAt = Date.now();
      this.persist();
    }
    return target;
  }

  reorderTrack(playlistId: string, fromIndex: number, toIndex: number): Playlist | null {
    const target = this.playlists.find((p) => p.id === playlistId);
    if (!target) return null;
    const len = target.trackIds.length;
    if (
      fromIndex < 0 ||
      fromIndex >= len ||
      toIndex < 0 ||
      toIndex >= len ||
      fromIndex === toIndex
    ) {
      return target;
    }
    const [moved] = target.trackIds.splice(fromIndex, 1);
    target.trackIds.splice(toIndex, 0, moved);
    target.updatedAt = Date.now();
    this.persist();
    return target;
  }

  private async resolveQQPlaylistId(urlOrId: string): Promise<string | null> {
    const trimmed = urlOrId.trim();
    if (/^\d{5,}$/.test(trimmed)) return trimmed;

    const extractId = (urlStr: string): string | null => {
      const m =
        /[?&](?:id|disstid)=(\d{5,})/i.exec(urlStr) ||
        /playlist\/(\d{5,})/i.exec(urlStr) ||
        /taoge\.html.*?(\d{6,})/i.exec(urlStr);
      return m ? m[1] : null;
    };

    const direct = extractId(trimmed);
    if (direct) return direct;

    // Extract first URL from pasted QQ Music share text (e.g. "分享歌单... https://c6.y.qq.com/...")
    const urlMatch = /https?:\/\/[^\s"'<>]+/i.exec(trimmed);
    const targetUrl = urlMatch ? urlMatch[0] : trimmed;

    // Electron net.request with redirect:'manual' exposes the exact redirect target via 'redirect' event
    const resolvedViaRedirect = await new Promise<string | null>((resolve) => {
      let settled = false;
      const done = (val: string | null) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      };

      const timer = setTimeout(() => {
        try {
          req.abort();
        } catch {
          // ignore
        }
        done(null);
      }, 10000);

      const req = net.request({ url: targetUrl, redirect: 'manual' });
      req.setHeader(
        'User-Agent',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      );
      req.on('redirect', (_status, _method, redirectUrl) => {
        const id = extractId(redirectUrl);
        if (id) {
          try {
            req.abort();
          } catch {
            // ignore
          }
          done(id);
        } else {
          req.followRedirect();
        }
      });
      req.on('response', (resp) => {
        const loc = Array.isArray(resp.headers.location)
          ? resp.headers.location[0]
          : resp.headers.location || '';
        const fromLoc = extractId(loc);
        if (fromLoc) {
          done(fromLoc);
          return;
        }
        const chunks: Buffer[] = [];
        resp.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        resp.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf-8');
          done(extractId(body));
        });
        resp.on('error', () => done(null));
      });
      req.on('error', () => done(null));
      req.end();
    });

    return resolvedViaRedirect;
  }

  async importFromQQ(
    urlOrId: string,
    localTracks: Track[],
    customName?: string
  ): Promise<PlaylistImportResult> {
    const disstid = await this.resolveQQPlaylistId(urlOrId);
    if (!disstid) {
      return {
        ok: false,
        matchedCount: 0,
        totalCount: 0,
        unmatched: [],
        error: '无法从链接中解析出 QQ 音乐歌单 ID，请确认粘贴了有效的歌单分享链接。',
      };
    }

    let cd: QqPlaylistDetail | undefined;
    try {
      const apiUrl = `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(
        disstid
      )}&format=json`;
      const res = await net.fetch(apiUrl, {
        headers: {
          Referer: 'https://y.qq.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        return {
          ok: false,
          matchedCount: 0,
          totalCount: 0,
          unmatched: [],
          error: `QQ 音乐接口返回状态 ${res.status}`,
        };
      }
      const data = (await res.json()) as { cdlist?: QqPlaylistDetail[] };
      cd = data.cdlist?.[0];
    } catch (err) {
      return {
        ok: false,
        matchedCount: 0,
        totalCount: 0,
        unmatched: [],
        error: `获取 QQ 音乐歌单失败：${String(err)}`,
      };
    }

    const songs = cd?.songlist ?? [];
    if (!cd || songs.length === 0) {
      return {
        ok: false,
        matchedCount: 0,
        totalCount: 0,
        unmatched: [],
        error: '该 QQ 音乐歌单为空或设为私密，请确认歌单已公开分享。',
      };
    }

    const indexed = indexLocalTracks(localTracks);
    // Build fast title lookup buckets so exact matches resolve in O(1) instead of scanning all 1,200+ tracks
    const byKey = new Map<string, IndexedLocalTrack[]>();
    const addKey = (k: string, item: IndexedLocalTrack) => {
      if (!k) return;
      let arr = byKey.get(k);
      if (!arr) {
        arr = [];
        byKey.set(k, arr);
      }
      if (!arr.includes(item)) arr.push(item);
    };
    for (const item of indexed) {
      addKey(item.titleParts.full, item);
      addKey(item.titleParts.primary, item);
      addKey(item.titleParts.noFeat, item);
      for (const s of item.titleParts.secondary) addKey(s, item);
      for (const ft of item.fileTitleCandidates) {
        addKey(ft.full, item);
        addKey(ft.primary, item);
        addKey(ft.noFeat, item);
        for (const s of ft.secondary) addKey(s, item);
      }
    }

    const matchedIds: string[] = [];
    const usedLocalIds = new Set<string>();
    const unmatched: UnmatchedPlaylistTrack[] = [];

    // Iterate strictly in original QQ Music playlist order (1 .. N)
    for (let i = 0; i < songs.length; i++) {
      const s = songs[i];
      const rawTitle = decodeHtmlEntities(s.name || s.title || '').trim();
      const singerNames = (s.singer ?? [])
        .map((sg) => decodeHtmlEntities(sg.name || sg.title || '').trim())
        .filter(Boolean);
      const artistDisplay = singerNames.join(' / ');
      const albumDisplay = decodeHtmlEntities(s.album?.name || s.album?.title || '').trim();

      if (!rawTitle) continue;

      const qqTitle = parseTitleParts(rawTitle);
      const qqArtists = expandArtistSet(singerNames);
      const qqAlbumNorm = albumDisplay ? normStr(albumDisplay) : '';
      const qqDur = s.interval ?? 0;

      let bestTrack: Track | null = null;
      let bestScore = -Infinity;

      // Fast path: check indexed exact/primary/secondary title buckets first
      const fastPool = new Set<IndexedLocalTrack>();
      for (const key of [qqTitle.full, qqTitle.primary, qqTitle.noFeat, ...qqTitle.secondary]) {
        const bucket = byKey.get(key);
        if (bucket) {
          for (const item of bucket) fastPool.add(item);
        }
      }

      for (const item of fastPool) {
        if (usedLocalIds.has(item.track.id)) continue;
        const sc = scoreCandidate(qqTitle, qqArtists, qqAlbumNorm, qqDur, item);
        if (sc > bestScore) {
          bestScore = sc;
          bestTrack = item.track;
        }
      }

      // Fallback full scan only when fast bucket didn't yield a strong confident hit
      if (!bestTrack || bestScore < 115) {
        for (let k = 0; k < indexed.length; k++) {
          const item = indexed[k];
          if (usedLocalIds.has(item.track.id) || fastPool.has(item)) continue;
          const sc = scoreCandidate(qqTitle, qqArtists, qqAlbumNorm, qqDur, item);
          if (sc > bestScore) {
            bestScore = sc;
            bestTrack = item.track;
          }
        }
      }

      if (bestTrack && bestScore >= 76) {
        matchedIds.push(bestTrack.id);
        usedLocalIds.add(bestTrack.id);
      } else {
        unmatched.push({
          index: i + 1,
          title: rawTitle,
          artist: artistDisplay || '未知歌手',
          album: albumDisplay || undefined,
        });
      }
    }

    const name =
      customName?.trim() || decodeHtmlEntities(cd.dissname || '').trim() || `QQ 歌单 ${disstid}`;
    const now = Date.now();
    const playlist: Playlist = {
      id: crypto.randomUUID(),
      name,
      description: decodeHtmlEntities(cd.desc || '').replace(/<[^>]+>/g, '').trim() || undefined,
      trackIds: matchedIds,
      createdAt: now,
      updatedAt: now,
      sourceUrl: urlOrId.trim(),
      sourceTotal: songs.length,
      unmatched: unmatched.length > 0 ? unmatched : undefined,
    };

    this.playlists.push(playlist);
    this.persist();

    return {
      ok: true,
      playlist,
      matchedCount: matchedIds.length,
      totalCount: songs.length,
      unmatched,
    };
  }
}
