import type { LyricLine, LyricWord } from '../types/music';

const SMALL_KANA_RE = /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー]$/;
const PUNCT_RE = /^[\s、,，。\.!！?？…—\-~～・·:：;；'"`’‘「」『』()（）\[\]【】]+$/;
const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function tokenizeText(text: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // CJK / Japanese Kana / Korean Hangul -> 1 character per token for fluid char-by-char sweep
    if (CJK_CHAR_RE.test(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }

    // Latin / numeric word + optional single trailing space
    if (/[a-zA-Z0-9'’-]/.test(ch)) {
      let end = i + 1;
      while (end < text.length && /[a-zA-Z0-9'’-]/.test(text[end])) {
        end++;
      }
      // Attach trailing space(s) so word wrapping stays completely natural
      while (end < text.length && text[end] === ' ') {
        end++;
      }
      tokens.push(text.slice(i, end));
      i = end;
      continue;
    }

    // Keep intra-line spaces as short breath-pause tokens for CJK/Japanese lines
    // (e.g. "お呪いが お呪いが") while Latin spaces stay attached to words above.
    if (ch === ' ' || ch === '\u3000') {
      let end = i + 1;
      while (end < text.length && (text[end] === ' ' || text[end] === '\u3000')) end++;
      tokens.push(text.slice(i, end));
      i = end;
      continue;
    }

    tokens.push(ch);
    i++;
  }
  return tokens;
}

function estimateTokenWeight(token: string): number {
  const trimmed = token.trim();
  // Intra-line whitespace in Japanese/Chinese lyrics usually marks a musical breath/rest
  if (!trimmed) return 0.65;
  if (SMALL_KANA_RE.test(trimmed)) return 0.55;
  if (PUNCT_RE.test(trimmed)) return 0.85;
  if (CJK_CHAR_RE.test(trimmed)) return 1.0;
  // Latin word weighted by approximate syllable length
  return Math.max(0.65, Math.min(2.8, trimmed.length * 0.24));
}

/**
 * Returns millisecond-accurate word segments when the track has real YRC / KRC / Enhanced LRC data,
 * or computes linguistically weighted per-character / per-word segments for standard LRC lines.
 */
export function buildLineWordTokens(
  line: LyricLine,
  nextLine: LyricLine | undefined,
  trackDuration: number
): LyricWord[] {
  if (line.words && line.words.length > 0) {
    return line.words;
  }

  const rawTokens = tokenizeText(line.text);
  if (rawTokens.length === 0) return [];

  const weights = rawTokens.map(estimateTokenWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // Use exact line.endTime when provided (YRC / KRC / LRC empty-line end marker)
  const hasExplicitEnd = Boolean(line.endTime && line.endTime > line.time + 0.15);
  const rawSpan = hasExplicitEnd
    ? line.endTime! - line.time
    : nextLine && nextLine.time > line.time
      ? nextLine.time - line.time
      : Math.max(2.0, Math.min(5.5, (trackDuration || line.time + 3.5) - line.time));

  // For standard LRC without explicit endTime, bound simulated phrase sweep by natural vocal length
  // so a short line before an 18-second instrumental break finishes naturally instead of crawling 5.5s.
  const naturalVocalSpan = Math.max(0.95, totalWeight * 0.27 + 0.42);
  const effectiveDuration = hasExplicitEnd
    ? Math.max(0.35, rawSpan)
    : Math.max(0.45, Math.min(rawSpan * 0.92, naturalVocalSpan * 1.18));

  let cursor = line.time;
  return rawTokens.map((text, idx) => {
    const dur = Math.max(0.06, (weights[idx] / totalWeight) * effectiveDuration);
    const seg: LyricWord = { start: cursor, duration: dur, text };
    cursor += dur;
    return seg;
  });
}
