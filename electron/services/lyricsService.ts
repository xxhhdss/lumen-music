import { net } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  LyricCandidate,
  LyricLanguage,
  LyricLine,
  LyricWord,
  Track,
  TrackLyrics,
} from '../../src/types/music';
import { extractRawEmbeddedLyricsText, parseAudioMetadataSmart } from './audioSniff';

const LYRICS_SCHEMA_VERSION = 4;
const YRC_BRIDGE_VERSION = 3; // v3: Native Kugou KRC studio word-sync + LRC endTime + stub rejection
const NO_LYRICS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours negative cache for background loop only
const KRC_XOR_KEY = Buffer.from([64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105]);
const KRC_LINE_RE = /^\[(\d+),(\d+)\](.*)$/;
const KRC_WORD_RE = /<(\d+),(\d+),\d+>([^<]*)/g;

interface CachedLyricsRecord extends TrackLyrics {
  checkedAt?: number;
  yrcBridgeVersion?: number;
  manualSelection?: boolean;
}

const TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const INLINE_WORD_TIME_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const OFFSET_RE = /\[offset:\s*([+-]?\d+)\s*\]/i;
const META_TAG_RE = /^\[(ti|ar|al|by|re|ve|length|offset|kana|hash|sign|qq|total):/i;
const YRC_LINE_RE = /^\[(\d+),(\d+)\](.*)$/;
const YRC_WORD_RE = /\((\d+),(\d+),\d+\)([^()]*)/g;

const ARTIST_ALIAS_GROUPS: string[][] = [
  ['初音ミク', '初音未来', 'hatsune miku', 'miku'],
  ['可不', 'kafu'],
  ['鏡音リン', '镜音铃', 'kagamine rin'],
  ['鏡音レン', '镜音连', 'kagamine len'],
  ['巡音ルカ', '巡音流歌', 'megurine luka'],
  ['重音テト', '重音teto', 'kasane teto'],
  ['月詠み', 'tsukuyomi'],
  ['yoasobi', 'ヨアソビ'],
  ['三月のパンタシア', '三月的幻想'],
  ['orangestar', '蜜柑星p'],
  ['deco*27', 'デコ・ニーナ'],
  ['doriko', 'ドリコ'],
  ['majiko', 'まじ娘'],
  ['米津玄師', 'kenshi yonezu', 'ハチ'],
  ['ずっと真夜中でいいのに', 'zutomayo'],
  ['ヨルシカ', 'yorushika'],
  ['ado', 'アド'],
];

const ENGLISH_STOPWORDS = new Set([
  'the', 'you', 'and', 'that', 'this', 'with', 'for', 'are', 'not', 'but',
  'have', 'from', 'they', 'your', 'just', 'like', 'know', 'when', 'what',
  'love', 'never', 'will', 'all', 'can', 'out', 'about', 'feel', 'heart',
  'night', 'time', 'away', 'back', 'down', 'only', 'want', 'need', 'come',
]);

const ROMAJI_MARKERS = new Set([
  'kimi', 'boku', 'watashi', 'anata', 'kokoro', 'sekai', 'sora', 'yoru',
  'yume', 'dake', 'kara', 'koto', 'nai', 'iru', 'shite', 'kono', 'sono',
  'ano', 'dakedo', 'dakara', 'demo', 'honto', 'zutto', 'itsumo', 'ima',
  'mata', 'mou', 'nani', 'dare', 'doko', 'suki', 'aishiteru', 'namida',
  'hikari', 'koe', 'te', 'wa', 'ga', 'wo', 'ni', 'no', 'de', 'to', 'yo',
  'ne', 'desu', 'masu', 'tachi', 'nara', 'made', 'kedo', 'motto', 'kitto',
]);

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

function normalizeStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_~・·:：'"`’‘「」『』()（）\[\]【】《》!?！？.,，。/\\&]+/g, '');
}

function cleanTitleForSearch(rawTitle: string): { primary: string; secondary?: string } {
  let t = rawTitle.trim();
  const noiseTagRe =
    /\s*[\(\[（【]\s*(?:feat\.?|ft\.?|with|ver\.?|version|single\s*version|album\s*version|cover\s*版?|翻唱|tv\s*size|full|live|instrumental|off\s*vocal|explicit|remaster(?:ed)?|radio\s*edit|short\s*ver\.?)[^)\]）】]*[\)\]）】]/gi;
  // Strip chained noise tags like "冒険の書 (冒险之书) (Single Version)" -> "冒険の書 (冒险之书)"
  let prev = '';
  while (t !== prev) {
    prev = t;
    t = t.replace(noiseTagRe, '').trim();
    // Also strip unparenthesized trailing "feat. ..." / "ft. ..."
    t = t.replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, '').trim();
  }

  // Check if title has a parenthesized translation like "幸福なわがまま (幸福的任性)"
  const parenMatch = /^(.+?)\s*[\(（]([^()（）]{2,})[\)）]\s*$/.exec(t);
  if (parenMatch) {
    const main = parenMatch[1].trim();
    const sub = parenMatch[2].trim();
    if (main.length >= 2) {
      return { primary: main, secondary: sub };
    }
  }
  return { primary: t || rawTitle.trim() };
}

function cleanArtistForSearch(track: Track): string {
  const candidates = track.artists.length ? track.artists : [track.artist];
  // Prefer non-Vocaloid producer if both producer and Vocaloid are listed (e.g. Aliey:S / 初音ミク -> Aliey:S)
  const vocaloids = ['初音ミク', '初音未来', 'hatsune miku', '可不', 'kafu', '重音テト', '鏡音リン', '鏡音レン', '洛天依'];
  const nonVoc = candidates.find(
    (a) => !vocaloids.some((v) => a.toLowerCase().includes(v.toLowerCase()))
  );
  const chosen = (nonVoc || candidates[0] || '').trim();
  // Strip parenthesized alias from artist like "YOASOBI (ヨアソビ)" -> "YOASOBI"
  return chosen.replace(/\s*[\(（][^()（）]+[\)）]\s*/g, ' ').trim();
}

function expandArtistTokens(artists: string[]): Set<string> {
  const tokens = new Set<string>();
  const add = (raw: string) => {
    const norm = normalizeStr(raw);
    if (norm.length >= 2) tokens.add(norm);
    // Also extract inside/outside parentheses
    const paren = /^(.+?)\s*[\(（]([^()（）]+)[\)）]$/.exec(raw.trim());
    if (paren) {
      const a = normalizeStr(paren[1]);
      const b = normalizeStr(paren[2]);
      if (a.length >= 2) tokens.add(a);
      if (b.length >= 2) tokens.add(b);
    }
  };

  for (const a of artists) {
    for (const part of a.split(/[\/、&,，;；]|(?:\s+feat\.?\s+)|(?:\s+ft\.?\s+)/i)) {
      if (part.trim()) add(part.trim());
    }
  }

  // Expand known aliases
  for (const group of ARTIST_ALIAS_GROUPS) {
    const normGroup = group.map(normalizeStr);
    if (normGroup.some((g) => tokens.has(g))) {
      for (const g of normGroup) tokens.add(g);
    }
  }
  return tokens;
}

function isMetadataCreditLine(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^(作词|作曲|编曲|词|曲|制作人|混音|母带|演唱|歌手|翻唱|和声|吉他|贝斯|鼓|录音|监制|出品|发行|Vocal|Lyrics|Music|Composed|Arranged|Mix|Mastering|Produced)\s*[:：]/i.test(t)) {
    return true;
  }
  // Common opening title line like "アベリア - Aliey:S/初音ミク"
  if (/^.{1,40}\s*-\s*.{1,40}$/.test(t) && !/[。！？!?,.，]/.test(t)) {
    return true;
  }
  return false;
}

function isInstrumentalStub(lines: LyricLine[]): boolean {
  const joined = lines.map((l) => l.text).join(' ');
  return (
    lines.length <= 4 &&
    /纯音乐|没有填词|暂无歌词|DJ歌曲|未经许可.{0,6}不得|instrumental/i.test(joined)
  );
}

function isRoughColonLrc(raw: string): boolean {
  // Amateur hand-tapped LRCs often use colon for centiseconds, e.g. [00:02:71]
  const hits = raw.match(/\[\d{1,3}:\d{2}:\d{2,3}\]/g);
  return Boolean(hits && hits.length >= 4);
}

function detectLyricLanguage(lines: LyricLine[]): LyricLanguage {
  const bodyLines = lines
    .filter((l) => !isMetadataCreditLine(l.text))
    .slice(0, 40)
    .map((l) => l.text);
  const sample = (bodyLines.length > 0 ? bodyLines : lines.map((l) => l.text)).join(' ');
  if (!sample.trim()) return 'other';

  const kana = (sample.match(/[\u3040-\u30ff]/g) || []).length;
  const hangul = (sample.match(/[\uac00-\ud7af]/g) || []).length;
  const han = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (sample.match(/[a-zA-Z]/g) || []).length;

  if (kana >= 6 || (kana >= 3 && kana >= han * 0.15)) return 'ja';
  if (hangul >= 6) return 'ko';
  if (han >= 8 && kana < 3 && hangul < 3 && han >= latin * 0.25) return 'zh';

  if (latin >= 20) {
    const words = sample.toLowerCase().match(/[a-z]{2,}/g) || [];
    if (words.length === 0) return 'other';
    let enHits = 0;
    let romajiHits = 0;
    for (const w of words) {
      if (ENGLISH_STOPWORDS.has(w)) enHits++;
      if (ROMAJI_MARKERS.has(w)) romajiHits++;
    }
    if (romajiHits >= 4 && romajiHits >= enHits * 1.4) return 'romaji';
    if (enHits >= 3) return 'en';
    // Fallback syllable heuristic for Romaji (very high vowel-ending ratio)
    const vowelEndings = words.filter((w) => /[aiueon]$/.test(w)).length / words.length;
    if (vowelEndings > 0.86 && enHits <= 1) return 'romaji';
    return 'en';
  }

  return 'other';
}

function inferExpectedLanguage(track: Track): LyricLanguage | 'any' {
  const titleText = cleanTitleForSearch(track.title).primary;
  const artistText = track.artist || '';
  const combined = `${titleText} ${artistText}`;

  if (/[\u3040-\u30ff]/.test(titleText)) return 'ja';
  if (/[\uac00-\ud7af]/.test(titleText)) return 'ko';

  // Japanese artist with Kanji/English title (e.g. 月詠み, 初音ミク, 三月のパンタシア)
  if (/[\u3040-\u30ff]/.test(artistText)) return 'ja';

  const titleHan = (titleText.match(/[\u4e00-\u9fff]/g) || []).length;
  const titleLatin = (titleText.match(/[a-zA-Z]/g) || []).length;
  const artistHan = (artistText.match(/[\u4e00-\u9fff]/g) || []).length;

  if (titleHan >= 2 && titleLatin === 0) {
    // Could be Chinese or Japanese kanji-only (like 群青 / 夜駆 / 選り好み already has kana)
    // Check known JP artists
    const tokens = expandArtistTokens(track.artists.length ? track.artists : [track.artist]);
    const hasJpAlias = Array.from(tokens).some((t) => /[\u3040-\u30ff]/.test(t));
    if (hasJpAlias) return 'ja';
    if (artistHan >= 2) return 'zh';
    return 'any';
  }

  if (titleLatin >= 3 && titleHan === 0 && artistHan === 0 && !/[\u3040-\u30ff\uac00-\ud7af]/.test(combined)) {
    // Pure Latin title + Latin artist (could be Western pop like Ed Sheeran OR JP producer like MIMI / *Luna)
    // So return 'en' only if not ambiguous? Better: allow 'en' or 'ja' in scorer, still penalize 'romaji' and 'zh'!
    return 'en';
  }

  return 'any';
}

function parseInlineEnhancedWords(
  rawText: string,
  lineStartSec: number
): { cleanText: string; words?: LyricWord[] } {
  INLINE_WORD_TIME_RE.lastIndex = 0;
  if (!INLINE_WORD_TIME_RE.test(rawText)) {
    return { cleanText: rawText };
  }

  INLINE_WORD_TIME_RE.lastIndex = 0;
  const parts: Array<{ start: number; text: string }> = [];
  let lastIdx = 0;
  let curTime = lineStartSec;
  let m: RegExpExecArray | null;

  while ((m = INLINE_WORD_TIME_RE.exec(rawText)) !== null) {
    if (m.index > lastIdx) {
      const seg = rawText.slice(lastIdx, m.index);
      if (seg) parts.push({ start: curTime, text: seg });
    }
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    const fracStr = m[3] || '0';
    const frac =
      fracStr.length === 1
        ? parseInt(fracStr, 10) / 10
        : fracStr.length === 2
          ? parseInt(fracStr, 10) / 100
          : parseInt(fracStr, 10) / 1000;
    curTime = mins * 60 + secs + frac;
    lastIdx = m.index + m[0].length;
  }

  if (lastIdx < rawText.length) {
    const tail = rawText.slice(lastIdx);
    if (tail) parts.push({ start: curTime, text: tail });
  }

  if (parts.length < 2) {
    return { cleanText: rawText.replace(INLINE_WORD_TIME_RE, '').trim() };
  }

  const words: LyricWord[] = parts.map((p, idx) => {
    const nextStart = idx + 1 < parts.length ? parts[idx + 1].start : p.start + 0.45;
    return {
      start: p.start,
      duration: Math.max(0.08, nextStart - p.start),
      text: p.text,
    };
  });

  return {
    cleanText: parts.map((p) => p.text).join('').trim(),
    words,
  };
}

function parseYrcText(raw: string): { lines: LyricLine[]; synced: boolean; hasWordSync: boolean } {
  const decoded = decodeHtmlEntities(raw).replace(/\r\n?/g, '\n').trim();
  if (!decoded) return { lines: [], synced: false, hasWordSync: false };

  const lines: LyricLine[] = [];
  let wordSyncedLines = 0;

  for (const rawLine of decoded.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // NetEase YRC sometimes embeds JSON credit lines like {"t":0,"c":[{"tx":"作词: ..."}]}
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as { t?: number; c?: Array<{ tx?: string }> };
        if (typeof obj.t === 'number' && Array.isArray(obj.c)) {
          const text = obj.c.map((x) => x.tx ?? '').join('').trim();
          if (text) {
            lines.push({ time: obj.t / 1000, text });
          }
        }
      } catch {
        // ignore malformed JSON header
      }
      continue;
    }

    const lineMatch = YRC_LINE_RE.exec(trimmed);
    if (!lineMatch) continue;

    const lineStartSec = parseInt(lineMatch[1], 10) / 1000;
    const lineDurSec = parseInt(lineMatch[2], 10) / 1000;
    const body = lineMatch[3];

    const words: LyricWord[] = [];
    YRC_WORD_RE.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = YRC_WORD_RE.exec(body)) !== null) {
      const wStartSec = parseInt(wm[1], 10) / 1000;
      const wDurSec = Math.max(0.05, parseInt(wm[2], 10) / 1000);
      const wText = wm[3];
      if (wText) {
        words.push({ start: wStartSec, duration: wDurSec, text: wText });
      }
    }

    const fullText = (words.length > 0 ? words.map((w) => w.text).join('') : body).trim();
    if (!fullText || fullText === '//') continue;

    if (words.length >= 2) wordSyncedLines++;
    lines.push({
      time: lineStartSec,
      endTime: lineDurSec > 0 ? lineStartSec + lineDurSec : undefined,
      text: fullText,
      words: words.length >= 2 ? words : undefined,
    });
  }

  lines.sort((a, b) => a.time - b.time);
  return {
    lines,
    synced: lines.length > 0,
    hasWordSync: wordSyncedLines >= 3,
  };
}

function decodeKrcBase64(b64: string): string | null {
  try {
    const raw = Buffer.from(b64, 'base64');
    if (raw.length <= 4 || raw.subarray(0, 4).toString('ascii') !== 'krc1') return null;
    const payload = Buffer.alloc(raw.length - 4);
    for (let i = 0; i < payload.length; i++) {
      payload[i] = raw[i + 4] ^ KRC_XOR_KEY[i % KRC_XOR_KEY.length];
    }
    return zlib.inflateSync(payload).toString('utf-8');
  } catch {
    return null;
  }
}

function parseKrcText(raw: string): {
  lines: LyricLine[];
  synced: boolean;
  hasWordSync: boolean;
  offsetMs: number;
} {
  const decoded = decodeHtmlEntities(raw).replace(/\r\n?/g, '\n').trim();
  if (!decoded) return { lines: [], synced: false, hasWordSync: false, offsetMs: 0 };

  let offsetMs = 0;
  const offsetMatch = OFFSET_RE.exec(decoded);
  if (offsetMatch) {
    offsetMs = parseInt(offsetMatch[1], 10) || 0;
  }

  // Extract embedded official TME/Kugou [language:<base64>] translation (type 1) & romaji (type 0)
  let transRows: string[][] | undefined;
  let romaRows: string[][] | undefined;
  const langMatch = /^\[language:([A-Za-z0-9+/=]+)\]$/m.exec(decoded);
  if (langMatch) {
    try {
      const langObj = JSON.parse(Buffer.from(langMatch[1], 'base64').toString('utf-8')) as {
        content?: Array<{ type?: number; lyricContent?: string[][] }>;
      };
      for (const entry of langObj.content ?? []) {
        if (entry.type === 1 && Array.isArray(entry.lyricContent) && !transRows) {
          transRows = entry.lyricContent;
        } else if (entry.type === 0 && Array.isArray(entry.lyricContent) && !romaRows) {
          romaRows = entry.lyricContent;
        }
      }
    } catch {
      // ignore malformed language JSON
    }
  }

  const lines: LyricLine[] = [];
  let wordSyncedLines = 0;
  let krcLineIdx = 0;

  for (const rawLine of decoded.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const m = KRC_LINE_RE.exec(trimmed);
    if (!m) continue;

    const curIdx = krcLineIdx++;
    const lineStartMs = parseInt(m[1], 10);
    const lineDurMs = parseInt(m[2], 10);
    const body = m[3];

    const words: LyricWord[] = [];
    KRC_WORD_RE.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = KRC_WORD_RE.exec(body)) !== null) {
      const wOffsetMs = parseInt(wm[1], 10);
      const wDurMs = parseInt(wm[2], 10);
      const wText = wm[3];
      if (wText) {
        words.push({
          start: (lineStartMs + wOffsetMs) / 1000,
          duration: Math.max(0.04, wDurMs / 1000),
          text: wText,
        });
      }
    }

    const fullText = (words.length > 0 ? words.map((w) => w.text).join('') : body).trim();
    if (!fullText || fullText === '//' || isCopyrightNoticeLine(fullText)) continue;

    let translation: string | undefined;
    const rawTrans = transRows?.[curIdx]?.join('').trim();
    if (
      rawTrans &&
      rawTrans !== '//' &&
      rawTrans !== fullText &&
      !isCopyrightNoticeLine(rawTrans)
    ) {
      translation = rawTrans;
    }

    let romaji: string | undefined;
    const rawRoma = romaRows?.[curIdx]?.join('').replace(/\s+/g, ' ').trim();
    if (
      rawRoma &&
      rawRoma !== '//' &&
      rawRoma.toLowerCase() !== fullText.toLowerCase() &&
      !isMetadataCreditLine(fullText)
    ) {
      romaji = rawRoma;
    }

    if (words.length >= 2) wordSyncedLines++;
    lines.push({
      time: lineStartMs / 1000,
      endTime: lineDurMs > 0 ? (lineStartMs + lineDurMs) / 1000 : undefined,
      text: fullText,
      words: words.length >= 2 ? words : undefined,
      translation,
      romaji,
    });
  }

  lines.sort((a, b) => a.time - b.time);
  return {
    lines,
    synced: lines.length > 0,
    hasWordSync: wordSyncedLines >= 3,
    offsetMs,
  };
}

function isLikelyTranslationPair(orig: string, candidate: string): boolean {
  if (isMetadataCreditLine(orig) || isMetadataCreditLine(candidate)) return false;
  const origHasKanaOrKo = /[\u3040-\u30ff\uac00-\ud7af]/.test(orig);
  const candHasKanaOrKo = /[\u3040-\u30ff\uac00-\ud7af]/.test(candidate);
  const origHasHan = /[\u4e00-\u9fff]/.test(orig);
  const candHasHan = /[\u4e00-\u9fff]/.test(candidate);
  const origLatin = (orig.match(/[a-zA-Z]/g) || []).length;
  // Foreign (JP/KR) original + Chinese translation (no kana/hangul)
  if (origHasKanaOrKo && candHasHan && !candHasKanaOrKo) return true;
  // English / Latin original + Chinese translation
  if (origLatin >= 4 && !origHasHan && candHasHan) return true;
  return false;
}

function parseLrcText(raw: string): {
  lines: LyricLine[];
  synced: boolean;
  hasWordSync: boolean;
  offsetMs: number;
} {
  const decoded = decodeHtmlEntities(raw).replace(/\r\n?/g, '\n').trim();
  if (!decoded) return { lines: [], synced: false, hasWordSync: false, offsetMs: 0 };

  let offsetMs = 0;
  const offsetMatch = OFFSET_RE.exec(decoded);
  if (offsetMatch) {
    offsetMs = parseInt(offsetMatch[1], 10) || 0;
  }

  const rawTimed: Array<{ time: number; text: string; words?: LyricWord[] }> = [];
  const emptyMarks: number[] = [];
  const plainLines: string[] = [];
  let wordSyncedLines = 0;

  for (const rawLine of decoded.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || META_TAG_RE.test(trimmed)) continue;

    const times: number[] = [];
    let match: RegExpExecArray | null;
    TIME_TAG_RE.lastIndex = 0;
    while ((match = TIME_TAG_RE.exec(trimmed)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracStr = match[3] || '0';
      const frac =
        fracStr.length === 1
          ? parseInt(fracStr, 10) / 10
          : fracStr.length === 2
            ? parseInt(fracStr, 10) / 100
            : parseInt(fracStr, 10) / 1000;
      times.push(mins * 60 + secs + frac);
    }

    const rawText = trimmed.replace(TIME_TAG_RE, '').trim();
    if (times.length > 0) {
      if (!rawText || rawText === '//') {
        // Record empty timestamp tags as vocal end markers before instrumental breaks
        for (const t of times) emptyMarks.push(t);
        continue;
      }
      for (const t of times) {
        const enhanced = parseInlineEnhancedWords(rawText, t);
        if (enhanced.words) wordSyncedLines++;
        if (enhanced.cleanText && enhanced.cleanText !== '//') {
          rawTimed.push({ time: t, text: enhanced.cleanText, words: enhanced.words });
        }
      }
    } else if (rawText && rawText !== '//') {
      plainLines.push(rawText);
    }
  }

  if (rawTimed.length > 0) {
    rawTimed.sort((a, b) => a.time - b.time);

    const merged: LyricLine[] = [];
    for (const item of rawTimed) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        Math.abs(prev.time - item.time) < 0.03 &&
        !prev.translation &&
        item.text !== prev.text &&
        isLikelyTranslationPair(prev.text, item.text)
      ) {
        prev.translation = item.text;
      } else {
        const inlineParts = item.text.split(/\s*\/\/\s*/);
        if (inlineParts.length === 2 && inlineParts[0] && inlineParts[1] && !item.words) {
          merged.push({
            time: item.time,
            text: inlineParts[0].trim(),
            translation: inlineParts[1].trim(),
          });
        } else {
          merged.push({ time: item.time, text: item.text, words: item.words });
        }
      }
    }

    // Apply empty LRC end-of-phrase markers as exact line.endTime so breaks don't drag out sweeps
    if (emptyMarks.length > 0) {
      emptyMarks.sort((a, b) => a - b);
      for (let i = 0; i < merged.length; i++) {
        if (merged[i].endTime) continue;
        const startT = merged[i].time;
        const nextT = i + 1 < merged.length ? merged[i + 1].time : Infinity;
        const endMark = emptyMarks.find((m) => m > startT + 0.35 && m < nextT - 0.08);
        if (endMark !== undefined) {
          merged[i].endTime = endMark;
        }
      }
    }

    return { lines: merged, synced: true, hasWordSync: wordSyncedLines >= 2, offsetMs };
  }

  return {
    lines: plainLines.map((text, idx) => ({ time: idx * 3, text })),
    synced: false,
    hasWordSync: false,
    offsetMs: 0,
  };
}

function isNonLexicalVocalLine(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  // Pure interjections / vocalizations that human translators often intentionally omit
  return /^(?:oh+|ooh+|ah+|aah+|eh+|uh+|la+|na+|da+|ha+|hm+|mm+|mmm+|hey+|yeah+|woah+|whoa+|woo+|[\s,!.?~…·\-()（）♪♫]+)+$/i.test(
    t
  );
}

function getTranslationStats(lines: LyricLine[]): {
  bodyCount: number;
  translatedCount: number;
  missingCount: number;
  coverage: number;
} {
  let bodyCount = 0;
  let translatedCount = 0;
  for (const l of lines) {
    const t = l.text.trim();
    if (!t || isMetadataCreditLine(t) || isNonLexicalVocalLine(t)) continue;
    bodyCount++;
    if (l.translation && l.translation.trim().length > 0) {
      translatedCount++;
    }
  }
  const missingCount = Math.max(0, bodyCount - translatedCount);
  const coverage = bodyCount > 0 ? translatedCount / bodyCount : 1;
  return { bodyCount, translatedCount, missingCount, coverage };
}

function textDiceSimilarity(a: string, b: string): number {
  const na = normalizeStr(a);
  const nb = normalizeStr(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) {
    return Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
  }
  if (na.length < 2 || nb.length < 2) return 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < na.length - 1; i++) {
    const bg = na.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < nb.length - 1; i++) {
    const bg = nb.slice(i, i + 2);
    const cnt = bigramsA.get(bg) ?? 0;
    if (cnt > 0) {
      overlap++;
      bigramsA.set(bg, cnt - 1);
    }
  }
  return (2 * overlap) / (na.length - 1 + (nb.length - 1));
}

function estimateMedianDrift(base: LyricLine[], secondary: LyricLine[]): number {
  const diffs: number[] = [];
  for (const line of base) {
    if (isMetadataCreditLine(line.text)) continue;
    let bestSigned = 0;
    let bestAbs = Infinity;
    for (const sec of secondary) {
      if (!sec.text || sec.text === '//') continue;
      const d = line.time - sec.time;
      const ad = Math.abs(d);
      if (ad < bestAbs) {
        bestAbs = ad;
        bestSigned = d;
      }
    }
    if (bestAbs <= 2.2) {
      diffs.push(bestSigned);
    }
  }
  if (diffs.length < 4) return 0;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

function mergeSecondaryTrack(
  base: LyricLine[],
  secondary: LyricLine[],
  field: 'translation' | 'romaji',
  forcedOffsetSec?: number
): LyricLine[] {
  if (secondary.length === 0) return base;

  const tryMerge = (offsetSec: number, bodyTolerance: number) => {
    const pairs: Array<{ bi: number; si: number; diff: number }> = [];
    for (let bi = 0; bi < base.length; bi++) {
      const line = base[bi];
      if (line[field]) continue;
      const isCredit = isMetadataCreditLine(line.text);
      const maxDiff = isCredit ? 0.08 : bodyTolerance;
      for (let si = 0; si < secondary.length; si++) {
        const sec = secondary[si];
        if (!sec.text || sec.text === '//') continue;
        if (sec.text.trim() === line.text.trim()) continue;
        const diff = Math.abs(sec.time + offsetSec - line.time);
        if (diff <= maxDiff) {
          pairs.push({ bi, si, diff });
        }
      }
    }

    pairs.sort((a, b) => a.diff - b.diff);
    const usedBase = new Set<number>();
    const usedSec = new Set<number>();
    const out = base.map((l) => ({ ...l }));
    let matched = 0;

    for (const p of pairs) {
      if (usedBase.has(p.bi) || usedSec.has(p.si)) continue;
      usedBase.add(p.bi);
      usedSec.add(p.si);
      out[p.bi][field] = secondary[p.si].text.trim();
      matched++;
    }
    return { out, matched };
  };

  if (forcedOffsetSec !== undefined) {
    return tryMerge(forcedOffsetSec, 0.85).out;
  }

  const direct = tryMerge(0, 0.45);
  const bodyTotal = base.filter((l) => !isMetadataCreditLine(l.text)).length;
  // If direct match captured < 65% of lines, estimate global timestamp drift (e.g. NetEase YRC vs LRC/tlyric)
  if (bodyTotal >= 4 && direct.matched < Math.min(bodyTotal, secondary.length) * 0.65) {
    const drift = estimateMedianDrift(base, secondary);
    if (Math.abs(drift) >= 0.15) {
      const shifted = tryMerge(drift, 0.85);
      if (shifted.matched > direct.matched) {
        return shifted.out;
      }
    }
    const wider = tryMerge(0, 0.78);
    if (wider.matched > direct.matched) {
      return wider.out;
    }
  }
  return direct.out;
}

/**
 * NetEase tlyric & romalrc share exact timestamps with standard `lrc`, whereas `yrc`
 * (word-by-word) timestamps often drift by +0.4s..+1.8s. Align tlyric/romalrc to `lrc` first,
 * then bridge annotations onto `yrc` via normalized original-text matching + drift fallback.
 */
function bridgeLrcAnnotationsToYrc(
  yrcLines: LyricLine[],
  lrcLines: LyricLine[]
): { lines: LyricLine[]; medianDriftSec: number } {
  const out = yrcLines.map((l) => ({ ...l }));
  const annotatedLrc = lrcLines
    .map((l, idx) => ({ l, idx, norm: normalizeStr(l.text) }))
    .filter((item) => Boolean(item.l.translation || item.l.romaji));

  if (annotatedLrc.length === 0) {
    return { lines: out, medianDriftSec: 0 };
  }

  const usedY = new Set<number>();
  const usedL = new Set<number>();
  const matchedDrifts: number[] = [];

  const applyPair = (yi: number, li: number) => {
    usedY.add(yi);
    usedL.add(li);
    const src = lrcLines[li];
    if (!out[yi].translation && src.translation) {
      out[yi].translation = src.translation;
    }
    if (!out[yi].romaji && src.romaji) {
      out[yi].romaji = src.romaji;
    }
    if (!isMetadataCreditLine(out[yi].text)) {
      matchedDrifts.push(out[yi].time - src.time);
    }
  };

  // Pass 1: Exact normalized original text within 6s (handles repeated choruses by nearest timestamp)
  const exactPairs: Array<{ yi: number; li: number; diff: number }> = [];
  for (let yi = 0; yi < out.length; yi++) {
    const ny = normalizeStr(out[yi].text);
    if (!ny) continue;
    for (const item of annotatedLrc) {
      if (item.norm !== ny) continue;
      const diff = Math.abs(out[yi].time - item.l.time);
      if (diff <= 6.0) {
        exactPairs.push({ yi, li: item.idx, diff });
      }
    }
  }
  exactPairs.sort((a, b) => a.diff - b.diff);
  for (const p of exactPairs) {
    if (usedY.has(p.yi) || usedL.has(p.li)) continue;
    applyPair(p.yi, p.li);
  }

  // Pass 2: Fuzzy text similarity >= 0.55 within 4s (handles punctuation/parentheses differences)
  const fuzzyPairs: Array<{ yi: number; li: number; score: number }> = [];
  for (let yi = 0; yi < out.length; yi++) {
    if (usedY.has(yi)) continue;
    for (const item of annotatedLrc) {
      if (usedL.has(item.idx)) continue;
      const diff = Math.abs(out[yi].time - item.l.time);
      if (diff > 4.0) continue;
      const sim = textDiceSimilarity(out[yi].text, item.l.text);
      if (sim >= 0.55) {
        fuzzyPairs.push({ yi, li: item.idx, score: sim * 10 - diff });
      }
    }
  }
  fuzzyPairs.sort((a, b) => b.score - a.score);
  for (const p of fuzzyPairs) {
    if (usedY.has(p.yi) || usedL.has(p.li)) continue;
    applyPair(p.yi, p.li);
  }

  let medianDriftSec = 0;
  if (matchedDrifts.length > 0) {
    matchedDrifts.sort((a, b) => a - b);
    medianDriftSec = matchedDrifts[Math.floor(matchedDrifts.length / 2)];
  }
  return { lines: out, medianDriftSec };
}

function isDirtyTrackTitle(rawTitle: string): boolean {
  const t = rawTitle.trim();
  if (!t) return true;
  if (/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(t)) return true; // ISRC code
  if (/^[\d_\-\s]{5,}$/.test(t) && (t.includes('_') || t.length >= 6)) return true;
  if (/^[0-9a-f]{12,}$/i.test(t)) return true;
  if (/^(?:track|audio|song|untitled)\s*#?\d*$/i.test(t)) return true;
  if (t.includes('\ufffd')) return true;
  return false;
}

function foldKana(s: string): string {
  // Fold Katakana (ァ-ヶ, 0x30A1-0x30F6) to Hiragana (ぁ-ゖ) so "ビッボ" matches "ビっボ"
  return s.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function extractFilenameTitle(fileName?: string, trackArtist?: string, trackTitle?: string): string {
  if (!fileName) return '';
  const stem = path.basename(fileName, path.extname(fileName)).trim();
  const sepIndex = stem.indexOf(' - ');
  if (sepIndex > 0) {
    const left = stem.slice(0, sepIndex).trim();
    const right = stem.slice(sepIndex + 3).trim();
    if (left && right) {
      const normLeft = foldKana(normalizeStr(left));
      const normRight = foldKana(normalizeStr(right));
      const normArtist = foldKana(normalizeStr(trackArtist || ''));
      // 1. If trackTitle is clean (and not mistakenly set to artist), check which side carries the title
      if (trackTitle && !isDirtyTrackTitle(trackTitle)) {
        const normTitle = foldKana(normalizeStr(cleanTitleForSearch(trackTitle).primary));
        const titleLooksLikeArtist =
          normArtist.length >= 2 &&
          (normTitle === normArtist || normTitle.includes(normArtist));
        if (normTitle.length >= 2 && !titleLooksLikeArtist) {
          const leftHasTitle = normLeft.includes(normTitle) || normTitle.includes(normLeft);
          const rightHasTitle = normRight.includes(normTitle) || normTitle.includes(normRight);
          if (leftHasTitle && !rightHasTitle) return left;
          if (rightHasTitle && !leftHasTitle) return right;
        }
      }
      // 2. Otherwise check which side is purely the artist ("Title - Artist" vs "Artist - Title")
      if (normArtist.length >= 2) {
        const rightLooksArtist = normRight.includes(normArtist) || normArtist.includes(normRight);
        const leftLooksArtist = normLeft.includes(normArtist) || normArtist.includes(normLeft);
        if (rightLooksArtist && !leftLooksArtist) {
          return left;
        }
        if (leftLooksArtist && !rightLooksArtist) {
          return right;
        }
      }
      return right;
    }
  }
  return stem;
}

function getEffectiveTrackTitle(track: Track): string {
  const fileTitle = extractFilenameTitle(track.fileName, track.artist, track.title);
  if (isDirtyTrackTitle(track.title) && fileTitle && !isDirtyTrackTitle(fileTitle)) {
    return fileTitle;
  }
  return track.title;
}

function getTrackTitleCandidates(track: Track): string[] {
  const list: string[] = [];
  const effective = getEffectiveTrackTitle(track);
  if (effective.trim()) list.push(effective.trim());
  const fileTitle = extractFilenameTitle(track.fileName, track.artist, track.title);
  if (fileTitle && !isDirtyTrackTitle(fileTitle) && !list.includes(fileTitle)) {
    list.push(fileTitle);
  }
  if (track.title.trim() && !isDirtyTrackTitle(track.title) && !list.includes(track.title.trim())) {
    list.push(track.title.trim());
  }
  return list.length > 0 ? list : [track.title];
}

type VersionTag = 'remix' | 'live' | 'spedup' | 'tvsize' | 'acoustic' | 'instrumental' | 'cover';

const VERSION_TAG_PATTERNS: Array<[VersionTag, RegExp]> = [
  [
    'remix',
    /(?:\b(?:remix|rmx|mashup|bootleg|flip|rework|vip\s*mix|club\s*mix|dj\s*mix|dub\s*mix)\b|\(\s*[^()]*\bremix\b[^()]*\))/i,
  ],
  ['live', /(?:\b(?:live|unplugged|concert|tour\s*ver\.?)\b|现场版?|演唱会)/i],
  [
    'spedup',
    /(?:\b(?:sped\s*up|speed\s*up|nightcore|slowed(?:\s*\+?\s*reverb)?)\b|加速版?|降调版?|0\.8x|1\.2x)/i,
  ],
  [
    'tvsize',
    /(?:\b(?:tv\s*size|tv\s*edit|anime\s*size|short\s*ver\.?|op\s*size|ed\s*size)\b|短版)/i,
  ],
  [
    'acoustic',
    /(?:\b(?:acoustic|piano\s*ver\.?|guitar\s*ver\.?|orchestra\s*ver\.?)\b|不插电|钢琴版|木吉他版)/i,
  ],
  [
    'instrumental',
    /(?:\b(?:instrumental|off\s*vocal|karaoke|backing\s*track|inst\.?)\b|伴奏|纯音乐版?)/i,
  ],
  ['cover', /(?:\b(?:cover)\b|翻唱|歌ってみた)/i],
];

const STRICT_VERSION_TAGS: VersionTag[] = [
  'remix',
  'live',
  'spedup',
  'tvsize',
  'acoustic',
  'instrumental',
];

function extractVersionTags(text: string): Set<VersionTag> {
  const tags = new Set<VersionTag>();
  if (!text) return tags;
  for (const [tag, re] of VERSION_TAG_PATTERNS) {
    if (re.test(text)) tags.add(tag);
  }
  return tags;
}

function scoreVersionConsistency(track: Track, candTitle: string, candAlbum?: string): number {
  const fileTitle = extractFilenameTitle(track.fileName, track.artist, track.title);
  const localTags = extractVersionTags(`${track.title} ${fileTitle}`);
  const candTags = extractVersionTags(`${candTitle} ${candAlbum || ''}`);
  let delta = 0;

  for (const tag of STRICT_VERSION_TAGS) {
    const l = localTags.has(tag);
    const c = candTags.has(tag);
    if (l !== c) {
      delta -= 120;
    } else if (l && c) {
      delta += 15;
    }
  }
  // Prefer original recording over random covers when the local file isn't marked as a cover
  if (!localTags.has('cover') && candTags.has('cover')) {
    delta -= 28;
  }
  return delta;
}

function extractLatinContentWords(raw: string): string[] {
  const words = raw
    .toLowerCase()
    .normalize('NFKC')
    .match(/[a-z0-9]+/g);
  return words ? words.filter((w) => w.length >= 2 || /^\d+$/.test(w)) : [];
}

function scoreTitleMatch(trackTitle: string, candTitle: string): number {
  const { primary, secondary } = cleanTitleForSearch(trackTitle);
  const { primary: candPrimary, secondary: candSecondary } = cleanTitleForSearch(candTitle);

  const t1 = foldKana(normalizeStr(primary));
  const t2 = secondary ? foldKana(normalizeStr(secondary)) : '';
  const c = foldKana(normalizeStr(candPrimary));
  const c2 = candSecondary ? foldKana(normalizeStr(candSecondary)) : '';
  const cRaw = foldKana(normalizeStr(candTitle));

  if (!t1 || !c) return 0;

  // Exact match across primary/secondary/raw titles
  if (
    t1 === c ||
    t1 === cRaw ||
    (c2 && t1 === c2) ||
    (t2 && (t2 === c || t2 === cRaw || (c2 && t2 === c2)))
  ) {
    return 55;
  }

  // Controlled containment: require meaningful overlap ratio or clean prefix match (>= 4 chars)
  const checkContains = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    if (shorter < 2) return false;
    if (!a.includes(b) && !b.includes(a)) return false;
    if (shorter / longer >= 0.48) return true;
    if (shorter >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
    return false;
  };

  if (checkContains(t1, c) || (c2 && checkContains(t1, c2))) return 34;
  if (t2 && (checkContains(t2, c) || (c2 && checkContains(t2, c2)))) return 28;

  // For Latin-only titles, guard against false bigram matches like "Criminals" vs "Smooth Criminal"
  // or "The nights ever fading" vs "The night fades" by verifying word-level overlap first.
  const isLatinPair = /^[a-z0-9]+$/.test(t1) && /^[a-z0-9]+$/.test(c);
  if (isLatinPair) {
    const wa = extractLatinContentWords(primary);
    const wb = extractLatinContentWords(candPrimary);
    if (wa.length > 0 && wb.length > 0) {
      const setA = new Set(wa);
      const setB = new Set(wb);
      let exactWordHits = 0;
      for (const w of setA) {
        if (setB.has(w)) exactWordHits++;
      }
      const wordJaccard = exactWordHits / new Set([...setA, ...setB]).size;
      if (wordJaccard < 0.5) {
        return -75;
      }
    }
  }

  // Character bigram overlap
  const bigrams = (s: string) => {
    const set = new Set<string>();
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    return set;
  };
  const b1 = bigrams(t1);
  const b2 = bigrams(c);
  if (b1.size > 0 && b2.size > 0) {
    let hit = 0;
    for (const g of b1) if (b2.has(g)) hit++;
    const dice = (2 * hit) / (b1.size + b2.size);
    if (dice >= 0.72) return 26;
    if (dice >= 0.52) return 10;
  }
  if (/^\d+$/.test(t1)) return -30;
  return -75;
}

function scoreBestTitleMatch(track: Track, candTitle: string): number {
  let best = -999;
  for (const titleCandidate of getTrackTitleCandidates(track)) {
    const s = scoreTitleMatch(titleCandidate, candTitle);
    if (s > best) best = s;
  }
  return best === -999 ? 0 : best;
}

function scoreArtistMatch(track: Track, candArtist: string): number {
  const trackArtists = track.artists.length ? track.artists : [track.artist];
  const validTrackArtists = trackArtists.filter((a) => a && a !== '未知歌手');
  if (validTrackArtists.length === 0) return 0;

  const expectedTokens = expandArtistTokens(validTrackArtists);
  const candTokens = expandArtistTokens([candArtist]);

  for (const t of expectedTokens) {
    if (candTokens.has(t)) return 50;
  }
  for (const t of expectedTokens) {
    for (const c of candTokens) {
      if (t.length >= 2 && c.length >= 2 && (t.includes(c) || c.includes(t))) {
        return 30;
      }
    }
  }
  return -55;
}

function scoreDurationMatch(trackDur: number, candDur: number): number {
  if (!trackDur || trackDur <= 0 || !candDur || candDur <= 0) return 0;
  const diff = Math.abs(trackDur - candDur);
  if (diff <= 1.5) return 48;
  if (diff <= 3.0) return 36;
  if (diff <= 6.0) return 18;
  if (diff <= 10.0) return 0;
  if (diff <= 15.0) return -25;
  return -120;
}

function scoreLanguageMatch(
  expected: LyricLanguage | 'any',
  actual: LyricLanguage,
  track: Track
): number {
  if (actual === 'romaji') return -45;
  if (expected === 'any') return 0;

  if (expected === 'ja') {
    if (actual === 'ja') return 42;
    if (actual === 'zh' || actual === 'en' || actual === 'ko') return -55;
    return -20;
  }

  if (expected === 'ko') {
    if (actual === 'ko') return 42;
    if (actual === 'zh' || actual === 'en' || actual === 'ja') return -50;
    return -15;
  }

  if (expected === 'zh') {
    if (actual === 'zh') return 38;
    if (actual === 'en' || actual === 'ja' || actual === 'ko') return -48;
    return -10;
  }

  if (expected === 'en') {
    if (actual === 'en') return 34;
    // Many Japanese producers use Latin-only names & titles (e.g. MIMI / *Luna / Synthion),
    // so only mildly adjust 'ja' when artist is short/Latin, while strongly penalizing Chinese-only translation!
    if (actual === 'zh') return -52;
    if (actual === 'ja') {
      return track.album && /[\u3040-\u30ff]/.test(track.album) ? 28 : 4;
    }
    return -15;
  }

  return 0;
}

function needsChineseTranslation(lines: LyricLine[], lang?: LyricLanguage): boolean {
  const detected = lang && lang !== 'other' ? lang : detectLyricLanguage(lines);
  return detected === 'ja' || detected === 'en' || detected === 'ko' || detected === 'romaji';
}

async function translateBatchGoogle(texts: string[]): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const joined = texts.join('\n');
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' +
    encodeURIComponent(joined);

  try {
    const res = await net.fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 LumenMusic/0.2' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown[];
    const segments = Array.isArray(data[0]) ? (data[0] as unknown[][]) : [];
    const translatedFull = segments
      .map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
      .join('');
    const out = translatedFull
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((s) => s.trim());
    if (out.length === texts.length) return out;
    if (out.length === texts.length + 1 && out[out.length - 1] === '') {
      return out.slice(0, texts.length);
    }
    return null;
  } catch {
    return null;
  }
}

async function translateSingleFallback(text: string): Promise<string> {
  try {
    const url =
      'https://api.mymemory.translated.net/get?q=' +
      encodeURIComponent(text) +
      '&langpair=autodetect|zh-CN';
    const res = await net.fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return '';
    const data = (await res.json()) as { responseData?: { translatedText?: string } };
    return data.responseData?.translatedText?.trim() || '';
  } catch {
    return '';
  }
}

async function translateLinesToChinese(lines: LyricLine[]): Promise<LyricLine[]> {
  const result = lines.map((l) => ({ ...l }));
  const indices: number[] = [];
  for (let i = 0; i < result.length; i++) {
    const t = result[i].text.trim();
    if (!t || result[i].translation || isMetadataCreditLine(t)) continue;
    indices.push(i);
  }
  if (indices.length === 0) return result;

  const BATCH_SIZE = 15;
  const batches: number[][] = [];
  for (let start = 0; start < indices.length; start += BATCH_SIZE) {
    batches.push(indices.slice(start, start + BATCH_SIZE));
  }

  const processBatch = async (sliceIdx: number[]) => {
    const sliceTexts = sliceIdx.map((i) => result[i].text.replace(/\n/g, ' ').trim());
    let translated = await translateBatchGoogle(sliceTexts);
    if (!translated) {
      translated = await Promise.all(
        sliceTexts.map(async (txt) => {
          const single = await translateBatchGoogle([txt]);
          if (single && single[0]) return single[0];
          return translateSingleFallback(txt);
        })
      );
    }
    for (let k = 0; k < sliceIdx.length; k++) {
      const idx = sliceIdx[k];
      const tr = translated[k]?.trim();
      if (tr && tr.toLowerCase() !== result[idx].text.trim().toLowerCase()) {
        result[idx].translation = tr;
      }
    }
  };

  for (let i = 0; i < batches.length; i += 3) {
    await Promise.all(batches.slice(i, i + 3).map(processBatch));
  }

  return result;
}

function makePreview(lines: LyricLine[]): string {
  const meaningful = lines.filter((l) => !isMetadataCreditLine(l.text));
  const picked = (meaningful.length > 0 ? meaningful : lines).slice(0, 2);
  return picked.map((l) => l.text).join(' / ').slice(0, 88);
}

function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

function isCopyrightNoticeLine(text: string): boolean {
  return /^(?:TME|腾讯音乐|网易云音乐).{0,16}(?:著作权|版权)/i.test(text.trim());
}

/**
 * Parses multi-block embedded LRC (e.g. LX Music / QQ Music tags that pack Original,
 * Chinese Translation, and Romaji sequentially inside one LYRICS/USLT/©lyr tag with
 * timestamps restarting from 00:00 for each block). Falls back to standard parseLrcText
 * for single-block or interleaved bilingual LRC.
 */
function parseMultiBlockLrc(raw: string): {
  lines: LyricLine[];
  synced: boolean;
  hasWordSync: boolean;
  offsetMs: number;
} {
  const decoded = decodeHtmlEntities(raw).replace(/\r\n?/g, '\n').trim();
  if (!decoded) return { lines: [], synced: false, hasWordSync: false, offsetMs: 0 };

  let offsetMs = 0;
  const offsetMatch = OFFSET_RE.exec(decoded);
  if (offsetMatch) {
    offsetMs = parseInt(offsetMatch[1], 10) || 0;
  }

  // Extract timestamped lines in raw document order (preserving block boundaries)
  const blocks: Array<Array<{ time: number; text: string; words?: LyricWord[] }>> = [];
  let currentBlock: Array<{ time: number; text: string; words?: LyricWord[] }> = [];
  let lastTime = -1;

  for (const rawLine of decoded.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || META_TAG_RE.test(trimmed)) continue;

    const times: number[] = [];
    let match: RegExpExecArray | null;
    TIME_TAG_RE.lastIndex = 0;
    while ((match = TIME_TAG_RE.exec(trimmed)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracStr = match[3] || '0';
      const frac =
        fracStr.length === 1
          ? parseInt(fracStr, 10) / 10
          : fracStr.length === 2
            ? parseInt(fracStr, 10) / 100
            : parseInt(fracStr, 10) / 1000;
      times.push(mins * 60 + secs + frac);
    }

    if (times.length === 0) continue;
    const rawText = trimmed.replace(TIME_TAG_RE, '').trim();
    const firstTime = times[0];

    // Detect block boundary when timestamps jump backwards by > 12s after accumulating lines
    if (currentBlock.length >= 4 && lastTime >= 15 && firstTime <= lastTime - 12) {
      blocks.push(currentBlock);
      currentBlock = [];
    }

    if (rawText && rawText !== '//' && !isCopyrightNoticeLine(rawText)) {
      for (const t of times) {
        const enhanced = parseInlineEnhancedWords(rawText, t);
        if (enhanced.cleanText && enhanced.cleanText !== '//') {
          currentBlock.push({ time: t, text: enhanced.cleanText, words: enhanced.words });
        }
      }
    }
    lastTime = firstTime;
  }
  if (currentBlock.length > 0) {
    blocks.push(currentBlock);
  }

  // Single block -> use standard LRC parser (handles interleaved dual-line & plain text)
  if (blocks.length <= 1) {
    return parseLrcText(raw);
  }

  // Multi-block embedded LRC: Block 0 = Original, subsequent blocks = Translation and/or Romaji
  const toSortedLines = (items: Array<{ time: number; text: string; words?: LyricWord[] }>): LyricLine[] =>
    [...items]
      .sort((a, b) => a.time - b.time)
      .map((item) => ({ time: item.time, text: item.text, words: item.words }));

  let baseLines = toSortedLines(blocks[0]);
  const baseLang = detectLyricLanguage(baseLines);
  let hasWordSync = baseLines.filter((l) => Boolean(l.words?.length)).length >= 2;
  let assignedTrans = false;
  let assignedRoma = false;

  for (let b = 1; b < blocks.length; b++) {
    const secLines = toSortedLines(blocks[b]);
    if (secLines.length === 0) continue;
    const secLang = detectLyricLanguage(secLines);

    const looksRomaji =
      secLang === 'romaji' ||
      ((baseLang === 'ja' || baseLang === 'ko') &&
        secLang === 'en' &&
        assignedTrans &&
        !assignedRoma);

    if (secLang === 'zh' && !assignedTrans) {
      baseLines = mergeSecondaryTrack(baseLines, secLines, 'translation');
      assignedTrans = baseLines.some((l) => Boolean(l.translation));
    } else if (looksRomaji && !assignedRoma) {
      baseLines = mergeSecondaryTrack(baseLines, secLines, 'romaji');
      assignedRoma = baseLines.some((l) => Boolean(l.romaji));
    } else if (!assignedTrans) {
      baseLines = mergeSecondaryTrack(baseLines, secLines, 'translation');
      assignedTrans = baseLines.some((l) => Boolean(l.translation));
    } else if (!assignedRoma) {
      baseLines = mergeSecondaryTrack(baseLines, secLines, 'romaji');
      assignedRoma = baseLines.some((l) => Boolean(l.romaji));
    }
  }

  return {
    lines: baseLines,
    synced: baseLines.length > 0,
    hasWordSync,
    offsetMs,
  };
}

export class LyricsService {
  constructor(private readonly lyricsDir: string) {
    fs.mkdirSync(this.lyricsDir, { recursive: true });
  }

  private getCacheFile(trackId: string): string {
    return path.join(this.lyricsDir, `${trackId}.json`);
  }

  private isCachedRecordMismatched(parsed: CachedLyricsRecord, track: Track): boolean {
    if (parsed.manualSelection) return false;
    if (
      parsed.source === 'local-lrc' ||
      parsed.source === 'embedded' ||
      parsed.source === 'none' ||
      parsed.lines.length === 0
    ) {
      return false;
    }

    // 1. Title guard on cached online matches
    if (parsed.matchedTitle && scoreBestTitleMatch(track, parsed.matchedTitle) <= 0) {
      return true;
    }

    // 2. Strict version mismatch (e.g. normal audio cached with Remix / TV Size / Sped Up lyrics)
    if (parsed.matchedTitle && scoreVersionConsistency(track, parsed.matchedTitle) <= -100) {
      return true;
    }

    // 3. Timeline bounds guard (overflow past song end or truncated short preview lyrics)
    if (parsed.synced && track.duration > 30 && parsed.lines.length > 0) {
      const lastLineTime = parsed.lines[parsed.lines.length - 1].time;
      if (lastLineTime > track.duration + 6) {
        return true;
      }
      if (track.duration > 90 && parsed.lines.length >= 8 && lastLineTime < track.duration * 0.42) {
        return true;
      }
    }

    return false;
  }

  private needsWordSyncUpgrade(parsed: CachedLyricsRecord): boolean {
    return Boolean(
      !parsed.manualSelection &&
        (parsed.yrcBridgeVersion ?? 1) < YRC_BRIDGE_VERSION &&
        !parsed.hasWordSync &&
        parsed.lines.length > 0 &&
        (parsed.source === 'netease' || parsed.source === 'qq' || parsed.source === 'kugou')
    );
  }

  private readCache(trackId: string, track?: Track): CachedLyricsRecord | null {
    const file = this.getCacheFile(trackId);
    if (!fs.existsSync(file)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as CachedLyricsRecord;
      // Auto-upgrade old v1 LRCLIB-only cache so tracks get re-matched with the 4-source engine
      if ((parsed.schemaVersion ?? 1) < LYRICS_SCHEMA_VERSION && parsed.source !== 'local-lrc') {
        return null;
      }
      // Drop cached 1-line instrumental/copyright placeholder stubs (e.g. QQ "纯音乐，请欣赏")
      if (
        !parsed.manualSelection &&
        parsed.source !== 'local-lrc' &&
        parsed.source !== 'embedded' &&
        parsed.lines.length > 0 &&
        isInstrumentalStub(parsed.lines)
      ) {
        return null;
      }
      // Surgically self-heal cached online lyrics that clearly mismatch song title, version, or duration
      if (track && this.isCachedRecordMismatched(parsed, track)) {
        return null;
      }
      // Surgically self-heal old cached foreign tracks that lost partial NetEase/QQ translations
      if (
        (parsed.yrcBridgeVersion ?? 1) < 2 &&
        (parsed.source === 'netease' || parsed.source === 'qq') &&
        parsed.lines.length >= 4 &&
        needsChineseTranslation(parsed.lines, parsed.language)
      ) {
        const stats = getTranslationStats(parsed.lines);
        if (stats.bodyCount >= 4 && stats.coverage < 0.85) {
          return null;
        }
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private writeCache(data: CachedLyricsRecord): void {
    try {
      const toWrite: CachedLyricsRecord = {
        ...data,
        schemaVersion: LYRICS_SCHEMA_VERSION,
        yrcBridgeVersion: YRC_BRIDGE_VERSION,
        checkedAt: Date.now(),
      };
      fs.writeFileSync(this.getCacheFile(data.trackId), JSON.stringify(toWrite, null, 2), 'utf-8');
    } catch (err) {
      console.error('[LyricsService] Cache write failed:', err);
    }
  }

  shouldEnrichLyrics(track: Track, forceRetry = false): boolean {
    const dir = path.dirname(track.filePath);
    const stem = path.basename(track.filePath, path.extname(track.filePath));
    if (fs.existsSync(path.join(dir, `${stem}.lrc`))) return false;
    // Tracks with embedded lyrics load instantly from local audio tags on playback (no online crawl needed)
    if (track.hasEmbeddedLyrics && !forceRetry) return false;

    const cached = this.readCache(track.id, track);
    if (!cached) return true;
    if (this.needsWordSyncUpgrade(cached)) return true;
    if (cached.lines.length > 0) return false;
    if (forceRetry) return true;
    if (cached.checkedAt && Date.now() - cached.checkedAt < NO_LYRICS_TTL_MS) {
      return false;
    }
    return true;
  }

  private readLocalLrc(track: Track): TrackLyrics | null {
    const dir = path.dirname(track.filePath);
    const stem = path.basename(track.filePath, path.extname(track.filePath));
    const lrcPath = path.join(dir, `${stem}.lrc`);
    if (!fs.existsSync(lrcPath)) return null;

    try {
      const raw = fs.readFileSync(lrcPath, 'utf-8');
      const parsed = parseLrcText(raw);
      if (parsed.lines.length === 0) return null;

      let lines = parsed.lines;
      for (const suffix of ['.zh.lrc', '.cn.lrc', '.tr.lrc']) {
        const transPath = path.join(dir, `${stem}${suffix}`);
        if (fs.existsSync(transPath)) {
          const transParsed = parseLrcText(fs.readFileSync(transPath, 'utf-8'));
          lines = mergeSecondaryTrack(lines, transParsed.lines, 'translation');
          break;
        }
      }

      const hasTranslation = lines.some((l) => Boolean(l.translation));
      const lang = detectLyricLanguage(lines);

      return {
        schemaVersion: LYRICS_SCHEMA_VERSION,
        trackId: track.id,
        synced: parsed.synced,
        hasWordSync: parsed.hasWordSync,
        source: 'local-lrc',
        lines,
        hasTranslation,
        hasRomaji: lines.some((l) => Boolean(l.romaji)),
        translationSource: hasTranslation ? 'local' : 'none',
        language: lang,
        matchedTitle: track.title,
        matchedArtist: track.artist,
        offsetMs: parsed.offsetMs,
      };
    } catch {
      return null;
    }
  }

  private async readEmbeddedLyrics(track: Track): Promise<TrackLyrics | null> {
    if (!track.hasEmbeddedLyrics) return null;
    try {
      const parsedMeta = await parseAudioMetadataSmart(track.filePath, {
        duration: false,
        skipCovers: true,
      });
      if (!parsedMeta) return null;
      const meta = parsedMeta.meta;

      // 1. Prefer raw native LRC tag first (preserves multi-block Original + Translation + Romaji!)
      const rawTagText = extractRawEmbeddedLyricsText(meta);
      if (rawTagText) {
        const parsed = parseMultiBlockLrc(rawTagText);
        if (parsed.lines.length > 0) {
          const hasTranslation = parsed.lines.some((l) => Boolean(l.translation));
          const hasRomaji = parsed.lines.some((l) => Boolean(l.romaji));
          return {
            schemaVersion: LYRICS_SCHEMA_VERSION,
            trackId: track.id,
            synced: parsed.synced,
            hasWordSync: parsed.hasWordSync,
            source: 'embedded',
            lines: parsed.lines,
            hasTranslation,
            hasRomaji,
            translationSource: hasTranslation ? 'local' : 'none',
            language: detectLyricLanguage(parsed.lines),
            matchedTitle: track.title,
            matchedArtist: track.artist,
            offsetMs: parsed.offsetMs,
          };
        }
      }

      // 2. Fallback to music-metadata common.lyrics if no raw text tag matched
      const lyrArr = meta.common.lyrics;
      if (!lyrArr || lyrArr.length === 0) return null;

      const first = lyrArr[0];
      if (first.syncText && first.syncText.length > 0) {
        // Reconstruct raw LRC lines so multi-block syncText also splits & merges cleanly
        const pseudoLrc = first.syncText
          .filter((item) => item.text?.trim())
          .map((item) => `${formatLrcTimestamp((item.timestamp ?? 0) / 1000)}${item.text.trim()}`)
          .join('\n');
        const parsed = parseMultiBlockLrc(pseudoLrc);
        if (parsed.lines.length > 0) {
          const hasTranslation = parsed.lines.some((l) => Boolean(l.translation));
          const hasRomaji = parsed.lines.some((l) => Boolean(l.romaji));
          return {
            schemaVersion: LYRICS_SCHEMA_VERSION,
            trackId: track.id,
            synced: parsed.synced,
            hasWordSync: parsed.hasWordSync,
            source: 'embedded',
            lines: parsed.lines,
            hasTranslation,
            hasRomaji,
            translationSource: hasTranslation ? 'local' : 'none',
            language: detectLyricLanguage(parsed.lines),
            matchedTitle: track.title,
            matchedArtist: track.artist,
            offsetMs: parsed.offsetMs,
          };
        }
      }

      if (first.text?.trim()) {
        const parsed = parseMultiBlockLrc(first.text);
        if (parsed.lines.length > 0) {
          const hasTranslation = parsed.lines.some((l) => Boolean(l.translation));
          const hasRomaji = parsed.lines.some((l) => Boolean(l.romaji));
          return {
            schemaVersion: LYRICS_SCHEMA_VERSION,
            trackId: track.id,
            synced: parsed.synced,
            hasWordSync: parsed.hasWordSync,
            source: 'embedded',
            lines: parsed.lines,
            hasTranslation,
            hasRomaji,
            translationSource: hasTranslation ? 'local' : 'none',
            language: detectLyricLanguage(parsed.lines),
            matchedTitle: track.title,
            matchedArtist: track.artist,
            offsetMs: parsed.offsetMs,
          };
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  // ---- SOURCE 1: NetEase Cloud Music via cloudsearch/pc (Original + Human tlyric + Romaji romalrc) ----
  private async searchNetease(
    track: Track,
    query: string,
    isCustomQuery: boolean,
    maxFetch = 3
  ): Promise<{ candidates: LyricCandidate[]; transientError: boolean }> {
    interface NeSong {
      id: number;
      name: string;
      ar?: Array<{ name: string }>;
      artists?: Array<{ name: string }>;
      al?: { name: string };
      album?: { name: string };
      dt?: number;
      duration?: number;
    }
    interface NeSearchResp {
      code?: number;
      result?: { songs?: NeSong[] };
    }
    interface NeLyricResp {
      lrc?: { lyric?: string };
      yrc?: { lyric?: string };
      tlyric?: { lyric?: string };
      romalrc?: { lyric?: string };
    }

    try {
      const searchUrl = `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(
        query
      )}&type=1&limit=6`;
      const res = await net.fetch(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://music.163.com/',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return { candidates: [], transientError: true };
      const data = (await res.json()) as NeSearchResp;
      if (data.code && data.code !== 200) {
        return { candidates: [], transientError: true };
      }
      const songs = data.result?.songs ?? [];
      if (songs.length === 0) return { candidates: [], transientError: false };

      const ranked = songs
        .map((s) => {
          const artistArr = s.ar ?? s.artists ?? [];
          const artistStr = artistArr.map((a) => a.name).join(' / ');
          const durSec = (s.dt ?? s.duration ?? 0) / 1000;
          const preScore = isCustomQuery
            ? scoreDurationMatch(track.duration, durSec) * 0.4
            : scoreBestTitleMatch(track, s.name) +
              scoreArtistMatch(track, artistStr) +
              scoreDurationMatch(track.duration, durSec) +
              scoreVersionConsistency(track, s.name, s.al?.name ?? s.album?.name);
          return { s, artistStr, durSec, preScore };
        })
        .sort((a, b) => b.preScore - a.preScore)
        .slice(0, maxFetch);

      const fetched = await Promise.allSettled(
        ranked.map(async ({ s, artistStr, durSec }) => {
          const lyrUrl = `https://music.163.com/api/song/lyric?id=${s.id}&lv=1&tv=1&rv=1&yv=1`;
          const lyrRes = await net.fetch(lyrUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              Referer: 'https://music.163.com/',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (!lyrRes.ok) return null;
          const lyrData = (await lyrRes.json()) as NeLyricResp;
          const yrcRaw = lyrData.yrc?.lyric?.trim();
          const origRaw = lyrData.lrc?.lyric?.trim();
          if (!yrcRaw && !origRaw) return null;

          // Prefer true millisecond word-by-word YRC when valid, else fall back to standard LRC.
          // Always parse standard LRC too so tlyric/romalrc (which share LRC's exact timestamps) can bridge cleanly to YRC!
          let lines: LyricLine[] = [];
          let synced = false;
          let hasWordSync = false;
          let usingYrc = false;

          const parsedLrc = origRaw ? parseLrcText(origRaw) : null;
          const parsedTrans = lyrData.tlyric?.lyric?.trim()
            ? parseLrcText(lyrData.tlyric.lyric)
            : null;
          const parsedRoma = lyrData.romalrc?.lyric?.trim()
            ? parseLrcText(lyrData.romalrc.lyric)
            : null;

          if (yrcRaw) {
            const parsedYrc = parseYrcText(yrcRaw);
            if (parsedYrc.lines.length >= 4 && parsedYrc.hasWordSync) {
              lines = parsedYrc.lines;
              synced = parsedYrc.synced;
              hasWordSync = true;
              usingYrc = true;
            }
          }

          if (!usingYrc && parsedLrc && parsedLrc.lines.length > 0) {
            lines = parsedLrc.lines;
            synced = parsedLrc.synced;
            hasWordSync = parsedLrc.hasWordSync;
          }

          if (lines.length === 0) return null;

          if (usingYrc && parsedLrc && parsedLrc.lines.length > 0) {
            let lrcMerged = parsedLrc.lines;
            if (parsedTrans && parsedTrans.lines.length > 0) {
              lrcMerged = mergeSecondaryTrack(lrcMerged, parsedTrans.lines, 'translation');
            }
            if (parsedRoma && parsedRoma.lines.length > 0) {
              lrcMerged = mergeSecondaryTrack(lrcMerged, parsedRoma.lines, 'romaji');
            }
            const bridged = bridgeLrcAnnotationsToYrc(lines, lrcMerged);
            lines = bridged.lines;
            // Fallback for any remaining lines (e.g. lines present in yrc+tlyric but slightly different in lrc)
            if (parsedTrans && parsedTrans.lines.length > 0) {
              lines = mergeSecondaryTrack(
                lines,
                parsedTrans.lines,
                'translation',
                bridged.medianDriftSec !== 0 ? bridged.medianDriftSec : undefined
              );
            }
            if (parsedRoma && parsedRoma.lines.length > 0) {
              lines = mergeSecondaryTrack(
                lines,
                parsedRoma.lines,
                'romaji',
                bridged.medianDriftSec !== 0 ? bridged.medianDriftSec : undefined
              );
            }
          } else {
            if (parsedTrans && parsedTrans.lines.length > 0) {
              lines = mergeSecondaryTrack(lines, parsedTrans.lines, 'translation');
            }
            if (parsedRoma && parsedRoma.lines.length > 0) {
              lines = mergeSecondaryTrack(lines, parsedRoma.lines, 'romaji');
            }
          }

          const transStats = getTranslationStats(lines);
          const hasHumanTranslation = transStats.translatedCount > 0 && transStats.coverage >= 0.45;
          const hasRomaji = lines.some((l) => Boolean(l.romaji));

          return this.buildCandidate({
            track,
            isCustomQuery,
            source: 'netease',
            sourceId: String(s.id),
            title: s.name,
            artist: artistStr,
            album: s.al?.name ?? s.album?.name,
            duration: durSec,
            synced,
            hasWordSync,
            hasHumanTranslation,
            hasRomaji,
            isRoughLrc: !usingYrc && Boolean(origRaw && isRoughColonLrc(origRaw)),
            offsetMs: usingYrc ? 0 : (parsedLrc?.offsetMs ?? 0),
            lines,
          });
        })
      );

      const candidates = fetched
        .filter((r): r is PromiseFulfilledResult<LyricCandidate | null> => r.status === 'fulfilled')
        .map((r) => r.value)
        .filter((c): c is LyricCandidate => c !== null);
      return { candidates, transientError: false };
    } catch {
      return { candidates: [], transientError: true };
    }
  }

  // ---- SOURCE 2: QQ Music (Original + Official Human trans) ----
  private async searchQQ(
    track: Track,
    query: string,
    isCustomQuery: boolean,
    maxFetch = 3
  ): Promise<{ candidates: LyricCandidate[]; transientError: boolean }> {
    interface QqSong {
      mid?: string;
      name?: string;
      singer?: Array<{ name?: string }>;
      album?: { name?: string };
      interval?: number;
    }

    try {
      let list: QqSong[] = [];
      let hadError = false;

      // Primary: client_search_cp (anonymous-friendly, returns exact songmid + interval + singer)
      try {
        const cpUrl = `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=6&w=${encodeURIComponent(
          query
        )}&format=json`;
        const cpRes = await net.fetch(cpUrl, {
          headers: {
            Referer: 'https://y.qq.com/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (cpRes.ok) {
          const cpData = (await cpRes.json()) as {
            code?: number;
            data?: {
              song?: {
                list?: Array<{
                  songmid?: string;
                  songname?: string;
                  albumname?: string;
                  interval?: number;
                  singer?: Array<{ name?: string }>;
                }>;
              };
            };
          };
          if (cpData.code === 0 || cpData.code === undefined) {
            list = (cpData.data?.song?.list ?? [])
              .filter((s) => s.songmid && s.songname)
              .map((s) => ({
                mid: s.songmid,
                name: s.songname,
                album: s.albumname ? { name: s.albumname } : undefined,
                interval: s.interval,
                singer: s.singer,
              }));
          } else {
            hadError = true;
          }
        } else {
          hadError = true;
        }
      } catch {
        hadError = true;
      }

      // Secondary fallback: smartbox_new.fcg (stays HTTP 200 even when client_search_cp returns 500)
      if (list.length === 0) {
        try {
          const sbUrl = `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=${encodeURIComponent(
            query
          )}&format=json`;
          const sbRes = await net.fetch(sbUrl, {
            headers: {
              Referer: 'https://y.qq.com/',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (sbRes.ok) {
            const sbData = (await sbRes.json()) as {
              code?: number;
              data?: {
                song?: {
                  itemlist?: Array<{ mid?: string; name?: string; singer?: string }>;
                };
              };
            };
            if (sbData.code === 0 || sbData.code === undefined) {
              list = (sbData.data?.song?.itemlist ?? [])
                .filter((s) => s.mid && s.name)
                .map((s) => ({
                  mid: s.mid,
                  name: s.name,
                  singer: s.singer ? [{ name: s.singer }] : [],
                }));
              if (list.length > 0) hadError = false;
            }
          }
        } catch {
          // continue to musicu.fcg fallback
        }
      }

      // Tertiary fallback: musicu.fcg if earlier QQ endpoints failed
      if (list.length === 0 && hadError) {
        try {
          const payload = JSON.stringify({
            comm: { ct: '19', cv: '1859', uin: '0' },
            req: {
              method: 'DoSearchForQQMusicDesktop',
              module: 'music.search.SearchCgiService',
              param: {
                grp: 1,
                num_per_page: 6,
                page_num: 1,
                query,
                search_type: 0,
              },
            },
          });
          const res = await net.fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Referer: 'https://y.qq.com/',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            body: payload,
            signal: AbortSignal.timeout(7000),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              code?: number;
              req?: { code?: number; data?: { body?: { song?: { list?: QqSong[] } } } };
            };
            if (
              (data.code === 0 || data.code === undefined) &&
              (data.req?.code === 0 || data.req?.code === undefined)
            ) {
              list = data.req?.data?.body?.song?.list ?? [];
              hadError = false;
            }
          }
        } catch {
          // keep hadError = true
        }
      }

      if (list.length === 0) return { candidates: [], transientError: hadError };

      const ranked = list
        .filter((s) => s.mid && s.name)
        .map((s) => {
          const artistStr = (s.singer ?? [])
            .map((a) => a.name || '')
            .filter(Boolean)
            .join(' / ');
          const durSec = s.interval ?? 0;
          const preScore = isCustomQuery
            ? scoreDurationMatch(track.duration, durSec) * 0.4
            : scoreBestTitleMatch(track, s.name || '') +
              scoreArtistMatch(track, artistStr) +
              scoreDurationMatch(track.duration, durSec) +
              scoreVersionConsistency(track, s.name || '', s.album?.name);
          return { s, artistStr, durSec, preScore };
        })
        .sort((a, b) => b.preScore - a.preScore)
        .slice(0, maxFetch);

      const fetched = await Promise.allSettled(
        ranked.map(async ({ s, artistStr, durSec }) => {
          const lyrUrl = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(
            s.mid!
          )}&format=json&nobase64=0`;
          const lyrRes = await net.fetch(lyrUrl, {
            headers: {
              Referer: 'https://y.qq.com/',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (!lyrRes.ok) return null;
          const lyrData = (await lyrRes.json()) as { lyric?: string; trans?: string };
          if (!lyrData.lyric) return null;

          const origRaw = Buffer.from(lyrData.lyric, 'base64').toString('utf-8');
          const parsedOrig = parseLrcText(origRaw);
          if (parsedOrig.lines.length === 0) return null;

          let lines = parsedOrig.lines;
          if (lyrData.trans) {
            const transRaw = Buffer.from(lyrData.trans, 'base64').toString('utf-8');
            const parsedTrans = parseLrcText(transRaw);
            if (parsedTrans.lines.length > 0) {
              lines = mergeSecondaryTrack(lines, parsedTrans.lines, 'translation');
            }
          }
          const transStats = getTranslationStats(lines);
          const hasHumanTranslation = transStats.translatedCount > 0 && transStats.coverage >= 0.45;

          return this.buildCandidate({
            track,
            isCustomQuery,
            source: 'qq',
            sourceId: s.mid!,
            title: s.name!,
            artist: artistStr,
            album: s.album?.name,
            duration: durSec,
            synced: parsedOrig.synced,
            hasHumanTranslation,
            hasRomaji: false,
            offsetMs: parsedOrig.offsetMs,
            lines,
          });
        })
      );

      const candidates = fetched
        .filter((r): r is PromiseFulfilledResult<LyricCandidate | null> => r.status === 'fulfilled')
        .map((r) => r.value)
        .filter((c): c is LyricCandidate => c !== null);
      return { candidates, transientError: false };
    } catch {
      return { candidates: [], transientError: true };
    }
  }

  // ---- SOURCE 3: Kugou Music (Studio-mastered KRC word-by-word + embedded TME trans/romaji, LRC fallback) ----
  private async searchKugou(
    track: Track,
    query: string,
    isCustomQuery: boolean
  ): Promise<LyricCandidate[]> {
    interface KgCandidate {
      id?: string;
      accesskey?: string;
      song?: string;
      singer?: string;
      duration?: number;
    }

    try {
      const durMs = track.duration > 0 ? Math.round(track.duration * 1000) : 0;
      const searchUrl = `https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${encodeURIComponent(
        query
      )}${durMs > 0 ? `&duration=${durMs}` : ''}`;
      const res = await net.fetch(searchUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 LumenMusic/0.2' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { candidates?: KgCandidate[] };
      // Fetch top 4 candidates: #2/#3 frequently include official [language:] Chinese trans + Romaji
      const cands = (data.candidates ?? []).filter((c) => c.id && c.accesskey).slice(0, 4);
      if (cands.length === 0) return [];

      const fetched = await Promise.allSettled(
        cands.map(async (c) => {
          let parsed: {
            lines: LyricLine[];
            synced: boolean;
            hasWordSync: boolean;
            offsetMs: number;
          } | null = null;
          let isRough = false;

          // 1. Prefer true millisecond word-by-word KRC (includes exact line endTime + official trans/romaji)
          try {
            const krcUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(
              c.id!
            )}&accesskey=${encodeURIComponent(c.accesskey!)}&fmt=krc&charset=utf8`;
            const krcRes = await net.fetch(krcUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 LumenMusic/0.2' },
              signal: AbortSignal.timeout(6000),
            });
            if (krcRes.ok) {
              const krcData = (await krcRes.json()) as { content?: string };
              if (krcData.content) {
                const decodedKrc = decodeKrcBase64(krcData.content);
                if (decodedKrc) {
                  const p = parseKrcText(decodedKrc);
                  if (p.lines.length >= 4) {
                    parsed = p;
                  }
                }
              }
            }
          } catch {
            // fall through to LRC
          }

          // 2. Fallback to standard LRC if KRC was unavailable or undecodable
          if (!parsed) {
            const dlUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(
              c.id!
            )}&accesskey=${encodeURIComponent(c.accesskey!)}&fmt=lrc&charset=utf8`;
            const dlRes = await net.fetch(dlUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 LumenMusic/0.2' },
              signal: AbortSignal.timeout(6000),
            });
            if (!dlRes.ok) return null;
            const dlData = (await dlRes.json()) as { content?: string };
            if (!dlData.content) return null;

            const origRaw = Buffer.from(dlData.content, 'base64').toString('utf-8');
            const p = parseLrcText(origRaw);
            if (p.lines.length === 0) return null;
            parsed = p;
            isRough = isRoughColonLrc(origRaw);
          }

          const transStats = getTranslationStats(parsed.lines);
          const hasHumanTranslation = transStats.translatedCount > 0 && transStats.coverage >= 0.45;
          const hasRomaji = parsed.lines.some((l) => Boolean(l.romaji));

          return this.buildCandidate({
            track,
            isCustomQuery,
            source: 'kugou',
            sourceId: c.id!,
            accessKey: c.accesskey,
            title: c.song || track.title,
            artist: c.singer || '',
            duration: (c.duration ?? 0) / 1000,
            synced: parsed.synced,
            hasWordSync: parsed.hasWordSync,
            hasHumanTranslation,
            hasRomaji,
            isRoughLrc: isRough,
            offsetMs: parsed.offsetMs,
            lines: parsed.lines,
          });
        })
      );

      return fetched
        .filter((r): r is PromiseFulfilledResult<LyricCandidate | null> => r.status === 'fulfilled')
        .map((r) => r.value)
        .filter((c): c is LyricCandidate => c !== null);
    } catch {
      return [];
    }
  }

  // ---- SOURCE 4: LRCLIB (Global / Western / Indie) ----
  private async searchLrclib(
    track: Track,
    query: string,
    isCustomQuery: boolean
  ): Promise<LyricCandidate[]> {
    interface LrclibRecord {
      id: number;
      trackName?: string;
      artistName?: string;
      albumName?: string;
      duration?: number;
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }

    try {
      const res = await net.fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        {
          headers: { 'User-Agent': 'LumenMusic/0.2 (local desktop player)' },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!res.ok) return [];
      const list = (await res.json()) as LrclibRecord[];
      if (!Array.isArray(list) || list.length === 0) return [];

      const out: LyricCandidate[] = [];
      for (const r of list.slice(0, 6)) {
        const raw = r.syncedLyrics || r.plainLyrics;
        if (!raw) continue;
        const parsed = parseLrcText(raw);
        if (parsed.lines.length === 0) continue;

        out.push(
          this.buildCandidate({
            track,
            isCustomQuery,
            source: 'lrclib',
            sourceId: String(r.id),
            title: r.trackName || track.title,
            artist: r.artistName || '',
            album: r.albumName,
            duration: r.duration ?? 0,
            synced: Boolean(r.syncedLyrics) && parsed.synced,
            hasHumanTranslation: parsed.lines.some((l) => Boolean(l.translation)),
            hasRomaji: false,
            offsetMs: parsed.offsetMs,
            lines: parsed.lines,
          })
        );
      }
      return out;
    } catch {
      return [];
    }
  }

  private buildCandidate(params: {
    track: Track;
    isCustomQuery: boolean;
    source: 'netease' | 'qq' | 'kugou' | 'lrclib';
    sourceId: string;
    accessKey?: string;
    title: string;
    artist: string;
    album?: string;
    duration: number;
    synced: boolean;
    hasWordSync?: boolean;
    hasHumanTranslation: boolean;
    hasRomaji: boolean;
    isRoughLrc?: boolean;
    offsetMs?: number;
    lines: LyricLine[];
  }): LyricCandidate {
    const expectedLang = inferExpectedLanguage(params.track);
    const actualLang = detectLyricLanguage(params.lines);

    let score = 0;
    let hardRejected = false;

    if (isInstrumentalStub(params.lines)) {
      score = -500;
      hardRejected = true;
    } else if (!params.isCustomQuery) {
      const titleScore = scoreBestTitleMatch(params.track, params.title);
      const artistScore = scoreArtistMatch(params.track, params.artist);
      const durScore = scoreDurationMatch(params.track.duration, params.duration);
      const langScore = scoreLanguageMatch(expectedLang, actualLang, params.track);
      const versionScore = scoreVersionConsistency(params.track, params.title, params.album);

      // Hard Guard 1: Never auto-match a completely different song title
      if (titleScore <= 0) {
        score = -500;
        hardRejected = true;
      } else if (titleScore < 30 && artistScore < 0) {
        // Hard Guard 2: Weak fuzzy title + mismatched artist is almost certainly a wrong song
        score = -420;
        hardRejected = true;
      } else {
        score += titleScore + artistScore + durScore + langScore + versionScore;

        // Hard Guard 3: Large audio duration divergence (e.g. TV Size vs Full, Remix cut)
        if (params.track.duration > 30 && params.duration > 0) {
          const durDiff = Math.abs(params.track.duration - params.duration);
          if (durDiff > 15) {
            score -= 240;
          } else if (durDiff > 8) {
            score -= 85;
          }
        }

        // Hard Guard 4: Actual synced lyric timeline bounds vs local audio length
        if (params.synced && params.track.duration > 30 && params.lines.length > 0) {
          const lastLineTime = params.lines[params.lines.length - 1].time;
          if (lastLineTime > params.track.duration + 6) {
            score -= 260;
          } else if (
            params.track.duration > 90 &&
            params.lines.length >= 8 &&
            lastLineTime < params.track.duration * 0.42
          ) {
            score -= 180;
          }
        }
      }
    } else {
      // Custom search still prefers matching duration, synced, original script, and human translation
      score += scoreDurationMatch(params.track.duration, params.duration) * 0.5;
      score += scoreLanguageMatch(expectedLang, actualLang, params.track) * 0.6;
      score += scoreVersionConsistency(params.track, params.title, params.album) * 0.35;
    }

    if (!hardRejected) {
      if (params.synced) score += 30;
      if (params.hasWordSync) score += 28; // Studio millisecond word-by-word (YRC/KRC) beats hand-tapped LRC
      if (params.hasHumanTranslation) score += 22;
      if (params.hasRomaji) score += 6;
      if (params.lines.length >= 8) score += 10;
      if (params.isRoughLrc) score -= 22; // Penalize amateur hand-tapped [mm:ss:xx] LRC with per-line jitter
    }

    return {
      uid: `${params.source}:${params.sourceId}`,
      source: params.source,
      sourceId: params.sourceId,
      accessKey: params.accessKey,
      title: params.title,
      artist: params.artist,
      album: params.album,
      duration: params.duration,
      synced: params.synced,
      hasWordSync: Boolean(params.hasWordSync),
      hasHumanTranslation: params.hasHumanTranslation,
      hasRomaji: params.hasRomaji,
      language: actualLang,
      score: Math.round(score),
      preview: makePreview(params.lines),
      offsetMs: params.offsetMs ?? 0,
      lines: params.lines,
    };
  }

  async searchCandidates(track: Track, customQuery?: string): Promise<LyricCandidate[]> {
    const isCustom = Boolean(customQuery?.trim());
    const { primary: cleanTitle } = cleanTitleForSearch(getEffectiveTrackTitle(track));
    const cleanArtist = cleanArtistForSearch(track);

    const primaryQuery = isCustom
      ? customQuery!.trim()
      : `${cleanTitle} ${cleanArtist}`.trim();
    const kugouQuery = isCustom ? customQuery!.trim() : `${cleanArtist} ${cleanTitle}`.trim();

    const [neRes, qqRes, kgRes, lrcRes] = await Promise.allSettled([
      this.searchNetease(track, primaryQuery, isCustom, 4),
      this.searchQQ(track, primaryQuery, isCustom, 4),
      this.searchKugou(track, kugouQuery, isCustom),
      this.searchLrclib(track, primaryQuery, isCustom),
    ]);

    const combined: LyricCandidate[] = [];
    const seen = new Set<string>();
    const pushAll = (list: LyricCandidate[]) => {
      for (const c of list) {
        if (!seen.has(c.uid)) {
          seen.add(c.uid);
          combined.push(c);
        }
      }
    };

    if (neRes.status === 'fulfilled') pushAll(neRes.value.candidates);
    if (qqRes.status === 'fulfilled') pushAll(qqRes.value.candidates);
    if (kgRes.status === 'fulfilled') pushAll(kgRes.value);
    if (lrcRes.status === 'fulfilled') pushAll(lrcRes.value);

    const bestSoFar = combined.reduce((m, c) => Math.max(m, c.score), -999);
    if (!isCustom && bestSoFar < 40 && cleanArtist && cleanTitle.length >= 2) {
      const [ne2, qq2, kg2] = await Promise.allSettled([
        this.searchNetease(track, cleanTitle, false, 3),
        this.searchQQ(track, cleanTitle, false, 3),
        this.searchKugou(track, cleanTitle, false),
      ]);
      if (ne2.status === 'fulfilled') pushAll(ne2.value.candidates);
      if (qq2.status === 'fulfilled') pushAll(qq2.value.candidates);
      if (kg2.status === 'fulfilled') pushAll(kg2.value);
    }

    combined.sort((a, b) => b.score - a.score);
    return combined.slice(0, 16);
  }

  /**
   * Smart Waterfall for automatic lyrics matching:
   * Stops as soon as a high-confidence synced + human-translated (or native Chinese) match is found,
   * dramatically cutting HTTP volume and preventing rate-limiting across 400+ track libraries.
   */
  private async autoMatchBestCandidate(
    track: Track,
    backgroundMode = false
  ): Promise<{ best: LyricCandidate | null; hadTransientError: boolean }> {
    const { primary: cleanTitle, secondary: subTitle } = cleanTitleForSearch(
      getEffectiveTrackTitle(track)
    );
    const cleanArtist = cleanArtistForSearch(track);
    const primaryQuery = `${cleanTitle} ${cleanArtist}`.trim();
    const kugouQuery = `${cleanArtist} ${cleanTitle}`.trim();

    const pool: LyricCandidate[] = [];
    const seen = new Set<string>();
    let hadTransientError = false;

    const addPool = (list: LyricCandidate[]) => {
      for (const c of list) {
        if (!seen.has(c.uid)) {
          seen.add(c.uid);
          pool.push(c);
        }
      }
      pool.sort((a, b) => b.score - a.score);
    };

    const hasTightDuration = (c?: LyricCandidate) =>
      Boolean(
        c &&
          (track.duration <= 0 ||
            c.duration <= 0 ||
            Math.abs(track.duration - c.duration) <= 2.5)
      );

    const isGoldWordSync = (c?: LyricCandidate) =>
      Boolean(
        c &&
          c.synced &&
          c.hasWordSync &&
          c.score >= 150 &&
          hasTightDuration(c) &&
          (c.hasHumanTranslation || c.language === 'zh')
      );

    if (!backgroundMode) {
      // Foreground playback / manual re-match: query NetEase YRC + Kugou KRC + QQ in parallel so
      // studio millisecond word-by-word masters compete fairly against amateur hand-tapped LRCs.
      const [ne1, kg1, qq1] = await Promise.allSettled([
        this.searchNetease(track, primaryQuery, false, 2),
        this.searchKugou(track, kugouQuery, false),
        this.searchQQ(track, primaryQuery, false, 2),
      ]);
      if (ne1.status === 'fulfilled') {
        if (ne1.value.transientError) hadTransientError = true;
        addPool(ne1.value.candidates);
      } else {
        hadTransientError = true;
      }
      if (kg1.status === 'fulfilled') {
        addPool(kg1.value);
      }
      if (qq1.status === 'fulfilled') {
        if (qq1.value.transientError) hadTransientError = true;
        addPool(qq1.value.candidates);
      } else {
        hadTransientError = true;
      }
      if (isGoldWordSync(pool[0])) {
        return { best: pool[0], hadTransientError };
      }
    } else {
      // Background bulk enrichment: try NetEase first; if it lacks true word-by-word YRC,
      // also check Kugou KRC so non-YRC tracks get studio millisecond word sync!
      const ne1 = await this.searchNetease(track, primaryQuery, false, 2);
      if (ne1.transientError) hadTransientError = true;
      addPool(ne1.candidates);
      if (isGoldWordSync(pool[0])) {
        return { best: pool[0], hadTransientError };
      }

      const kg1 = await this.searchKugou(track, kugouQuery, false);
      addPool(kg1);
      if (isGoldWordSync(pool[0])) {
        return { best: pool[0], hadTransientError };
      }

      const qq1 = await this.searchQQ(track, primaryQuery, false, 2);
      if (qq1.transientError) hadTransientError = true;
      addPool(qq1.candidates);
      if (isGoldWordSync(pool[0])) {
        return { best: pool[0], hadTransientError };
      }
    }

    // 3. LRCLIB fallback if top candidate is still missing or low-confidence
    if (!pool[0] || pool[0].score < 110) {
      const lrcRes = await this.searchLrclib(track, primaryQuery, false);
      addPool(lrcRes);
    }

    // 4. Clean title-only fallback (or secondary title in parens) if still no confident hit
    if ((!pool[0] || pool[0].score < 40) && cleanTitle.length >= 2) {
      const fallbackQuery = cleanArtist ? cleanTitle : subTitle || '';
      if (fallbackQuery) {
        const [ne2, kg2, qq2] = await Promise.allSettled([
          this.searchNetease(track, fallbackQuery, false, 2),
          this.searchKugou(track, fallbackQuery, false),
          this.searchQQ(track, fallbackQuery, false, 2),
        ]);
        if (ne2.status === 'fulfilled') {
          if (ne2.value.transientError) hadTransientError = true;
          addPool(ne2.value.candidates);
        }
        if (kg2.status === 'fulfilled') {
          addPool(kg2.value);
        }
        if (qq2.status === 'fulfilled') {
          if (qq2.value.transientError) hadTransientError = true;
          addPool(qq2.value.candidates);
        }
      }
    }

    const best = pool[0] && pool[0].score >= 30 && pool[0].lines?.length ? pool[0] : null;
    return { best, hadTransientError };
  }

  async applyCandidate(
    track: Track,
    candidate: LyricCandidate,
    autoTranslate: boolean,
    manualSelection = false
  ): Promise<TrackLyrics> {
    let lines = candidate.lines ?? [];
    const initialStats = getTranslationStats(lines);
    const hadHuman = initialStats.translatedCount > 0;
    let hasTranslation = hadHuman;
    let translationSource: TrackLyrics['translationSource'] = hadHuman ? 'human' : 'none';

    if (
      autoTranslate &&
      needsChineseTranslation(lines, candidate.language) &&
      initialStats.missingCount > 0 &&
      (!hadHuman || initialStats.coverage < 0.78)
    ) {
      // Preserves existing human translations and fills only missing untranslated lines
      lines = await translateLinesToChinese(lines);
      hasTranslation = lines.some((l) => Boolean(l.translation));
      if (hasTranslation && !hadHuman) translationSource = 'auto';
    }

    const result: CachedLyricsRecord = {
      schemaVersion: LYRICS_SCHEMA_VERSION,
      trackId: track.id,
      synced: candidate.synced,
      hasWordSync: Boolean(candidate.hasWordSync || lines.some((l) => Boolean(l.words?.length))),
      source: candidate.source,
      lines,
      hasTranslation,
      hasRomaji: lines.some((l) => Boolean(l.romaji)),
      translationSource,
      language: candidate.language,
      matchedTitle: candidate.title,
      matchedArtist: candidate.artist,
      offsetMs: candidate.offsetMs ?? 0,
      manualSelection,
    };

    this.writeCache(result);
    return result;
  }

  async getLyrics(
    track: Track,
    options: {
      allowOnline: boolean;
      autoTranslate: boolean;
      forceOnline?: boolean;
      backgroundMode?: boolean;
    }
  ): Promise<TrackLyrics> {
    let result: CachedLyricsRecord | null = null;
    let shouldTryWordSyncUpgrade = false;

    if (!options.forceOnline) {
      const cached = this.readCache(track.id, track);
      if (cached && cached.lines.length > 0) {
        result = cached;
        if (options.allowOnline && this.needsWordSyncUpgrade(cached)) {
          shouldTryWordSyncUpgrade = true;
        }
      }

      if (!result) {
        result = this.readLocalLrc(track);
      }

      if (!result) {
        result = await this.readEmbeddedLyrics(track);
      }
    }

    let hadTransientError = false;
    if (shouldTryWordSyncUpgrade && result) {
      // Safe non-destructive upgrade: check if studio KRC / YRC word-by-word exists;
      // if found, upgrade cleanly; otherwise preserve the working cached LRC and mark checked.
      const matched = await this.autoMatchBestCandidate(track, Boolean(options.backgroundMode));
      hadTransientError = matched.hadTransientError;
      if (matched.best && matched.best.hasWordSync) {
        return this.applyCandidate(track, matched.best, options.autoTranslate);
      }
      if (!hadTransientError) {
        this.writeCache(result);
      }
    } else if (!result && (options.allowOnline || options.forceOnline)) {
      const matched = await this.autoMatchBestCandidate(track, Boolean(options.backgroundMode));
      hadTransientError = matched.hadTransientError;
      if (matched.best) {
        return this.applyCandidate(track, matched.best, options.autoTranslate);
      }
    }

    if (!result) {
      const empty: CachedLyricsRecord = {
        schemaVersion: LYRICS_SCHEMA_VERSION,
        trackId: track.id,
        synced: false,
        source: 'none',
        lines: [],
        hasTranslation: false,
        hasRomaji: false,
        translationSource: 'none',
        offsetMs: 0,
      };
      // Only write negative cache when no network/rate-limit error occurred
      if ((options.allowOnline || options.forceOnline) && !hadTransientError) {
        this.writeCache(empty);
      }
      return empty;
    }

    const existingStats = getTranslationStats(result.lines);
    if (
      options.autoTranslate &&
      needsChineseTranslation(result.lines, result.language) &&
      existingStats.missingCount > 0 &&
      (!result.hasTranslation || existingStats.coverage < 0.78)
    ) {
      const hadExisting = existingStats.translatedCount > 0;
      const translatedLines = await translateLinesToChinese(result.lines);
      const hasTranslation = translatedLines.some((l) => Boolean(l.translation));
      result = {
        ...result,
        lines: translatedLines,
        hasTranslation,
        translationSource: hadExisting
          ? result.translationSource ?? 'human'
          : hasTranslation
            ? 'auto'
            : result.translationSource ?? 'none',
      };
    }

    this.writeCache(result);
    return result;
  }

  async translateTrackLyrics(track: Track): Promise<TrackLyrics> {
    let existing = this.readCache(track.id, track);
    if (!existing || existing.lines.length === 0) {
      existing = await this.getLyrics(track, {
        allowOnline: true,
        autoTranslate: false,
      });
    }
    if (existing.lines.length === 0) return existing;

    // Clear previous auto-translations if user explicitly requests re-translation, keep lines clean
    const baseLines = existing.lines.map((l) => ({
      ...l,
      translation: existing!.translationSource === 'human' ? l.translation : undefined,
    }));
    const translatedLines = await translateLinesToChinese(baseLines);
    const hasTranslation = translatedLines.some((l) => Boolean(l.translation));
    const updated: TrackLyrics = {
      ...existing,
      lines: translatedLines,
      hasTranslation,
      translationSource:
        existing.translationSource === 'human' ? 'human' : hasTranslation ? 'auto' : 'none',
    };
    this.writeCache(updated);
    return updated;
  }

  async importLrc(track: Track, lrcFilePath: string, autoTranslate: boolean): Promise<TrackLyrics> {
    const raw = fs.readFileSync(lrcFilePath, 'utf-8');
    const parsed = parseLrcText(raw);
    let lines = parsed.lines;
    const initialStats = getTranslationStats(lines);
    const hadLocal = initialStats.translatedCount > 0;
    let hasTranslation = hadLocal;
    let translationSource: TrackLyrics['translationSource'] = hadLocal ? 'local' : 'none';
    const lang = detectLyricLanguage(lines);

    if (
      autoTranslate &&
      needsChineseTranslation(lines, lang) &&
      initialStats.missingCount > 0 &&
      (!hadLocal || initialStats.coverage < 0.78)
    ) {
      lines = await translateLinesToChinese(lines);
      hasTranslation = lines.some((l) => Boolean(l.translation));
      if (hasTranslation && !hadLocal) translationSource = 'auto';
    }

    const data: TrackLyrics = {
      schemaVersion: LYRICS_SCHEMA_VERSION,
      trackId: track.id,
      synced: parsed.synced,
      hasWordSync: parsed.hasWordSync,
      source: 'local-lrc',
      lines,
      hasTranslation,
      hasRomaji: lines.some((l) => Boolean(l.romaji)),
      translationSource,
      language: lang,
      matchedTitle: track.title,
      matchedArtist: track.artist,
      offsetMs: parsed.offsetMs,
    };
    this.writeCache(data);
    return data;
  }

  exportToLocalLrc(track: Track): { ok: boolean; filePath?: string; error?: string } {
    const cached = this.readCache(track.id);
    if (!cached || cached.lines.length === 0) {
      return { ok: false, error: '当前歌曲暂无可保存的歌词' };
    }

    const dir = path.dirname(track.filePath);
    const stem = path.basename(track.filePath, path.extname(track.filePath));
    const outPath = path.join(dir, `${stem}.lrc`);

    const outLines: string[] = [
      `[ti:${track.title}]`,
      `[ar:${track.artist}]`,
      `[al:${track.album}]`,
      `[by:Lumen Music (${cached.source})]`,
    ];
    if (cached.offsetMs) {
      outLines.push(`[offset:${cached.offsetMs}]`);
    }

    for (const line of cached.lines) {
      if (cached.synced) {
        const ts = formatLrcTimestamp(line.time);
        outLines.push(`${ts}${line.text}`);
        if (line.translation) {
          outLines.push(`${ts}${line.translation}`);
        }
      } else {
        outLines.push(line.text);
        if (line.translation) outLines.push(line.translation);
      }
    }

    try {
      fs.writeFileSync(outPath, outLines.join('\n') + '\n', 'utf-8');
      return { ok: true, filePath: outPath };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  saveOffset(trackId: string, offsetMs: number): TrackLyrics {
    const cached = this.readCache(trackId);
    if (!cached) {
      return {
        schemaVersion: LYRICS_SCHEMA_VERSION,
        trackId,
        synced: false,
        source: 'none',
        lines: [],
        hasTranslation: false,
        hasRomaji: false,
        translationSource: 'none',
        offsetMs,
      };
    }
    const updated = { ...cached, offsetMs };
    this.writeCache(updated);
    return updated;
  }
}
