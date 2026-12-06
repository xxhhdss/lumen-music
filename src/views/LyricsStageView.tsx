import {
  Check,
  FileUp,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CoverArt } from '../components/CoverArt';
import { useApp } from '../context/AppContext';
import { useAudio, useAudioTime } from '../context/AudioContext';
import { useLyrics } from '../context/LyricsContext';
import type {
  LyricLanguage,
  LyricLine,
  LyricSource,
  WordByWordMode,
} from '../types/music';
import { formatAudioSpec, formatTime } from '../utils/format';
import { buildLineWordTokens } from '../utils/wordLyrics';

const SOURCE_LABELS: Record<LyricSource, string> = {
  'local-lrc': '本地 LRC',
  embedded: '内嵌歌词',
  netease: '网易云音乐',
  qq: 'QQ 音乐',
  kugou: '酷狗音乐',
  lrclib: 'LRCLIB',
  cache: '本地缓存',
  none: '',
};

const LANG_LABELS: Record<LyricLanguage, string> = {
  ja: '日语原文',
  zh: '中文',
  en: '英语原文',
  ko: '韩语原文',
  romaji: '纯罗马音',
  other: '其他语种',
};

function WordSyncedLine({
  line,
  nextLine,
  trackDuration,
  adjustedTime,
  mode,
}: {
  line: LyricLine;
  nextLine?: LyricLine;
  trackDuration: number;
  adjustedTime: number;
  mode: WordByWordMode;
}) {
  const tokens = useMemo(
    () => buildLineWordTokens(line, nextLine, trackDuration),
    [line, nextLine, trackDuration]
  );

  if (mode === 'off' || tokens.length === 0) {
    return <span className="lyric-line__orig">{line.text}</span>;
  }

  return (
    <span className={`lyric-line__orig lyric-line__orig--wbw lyric-line__orig--${mode}`}>
      {tokens.map((tok, idx) => {
        const rawP = (adjustedTime - tok.start) / Math.max(0.05, tok.duration);
        const p = Math.max(0, Math.min(1, rawP));
        const isLit = p > 0;
        const isCurrent = p > 0 && p < 1;

        if (mode === 'reveal') {
          const eased = p * p * (3 - 2 * p);
          const alpha = 0.08 + eased * 0.92;
          const blurPx = (1 - eased) * 4.5;
          const yPx = (1 - eased) * 5.5 - (isCurrent ? Math.sin(p * Math.PI) * 2.2 : 0);
          const scale = 0.96 + eased * 0.04 + (isCurrent ? Math.sin(p * Math.PI) * 0.035 : 0);
          const glow = isCurrent ? Math.sin(p * Math.PI) : isLit ? 0.25 : 0;

          return (
            <span
              key={idx}
              className="wbw-token wbw-token--reveal"
              style={
                {
                  opacity: alpha.toFixed(3),
                  filter:
                    blurPx > 0.15
                      ? `blur(${blurPx.toFixed(2)}px)`
                      : glow > 0.05
                        ? `drop-shadow(0 0 ${(glow * 14).toFixed(1)}px rgba(255,255,255,0.65))`
                        : 'none',
                  transform: `translateY(${yPx.toFixed(2)}px) scale(${scale.toFixed(3)})`,
                } as React.CSSProperties
              }
            >
              {tok.text}
            </span>
          );
        }

        const lift = isCurrent ? Math.sin(p * Math.PI) : isLit ? 0.22 : 0;
        const glow = isCurrent ? Math.sin(p * Math.PI) : isLit ? 0.28 : 0;
        const stateClass =
          p >= 1 ? 'wbw-token--done' : p <= 0 ? 'wbw-token--pending' : 'wbw-token--active';
        const stopA = (p * 116 - 16).toFixed(1);
        const stopB = (p * 116).toFixed(1);

        return (
          <span
            key={idx}
            className={`wbw-token wbw-token--sweep ${stateClass}`}
            style={
              {
                '--wbw-a': `${stopA}%`,
                '--wbw-b': `${stopB}%`,
                '--wbw-lift': lift.toFixed(3),
                '--wbw-glow': glow.toFixed(3),
              } as React.CSSProperties
            }
          >
            {tok.text}
          </span>
        );
      })}
    </span>
  );
}

export function LyricsStageView() {
  const { settings } = useApp();
  const { currentTrack, isPlaying, togglePlay, next, prev, seek } = useAudio();
  const currentTime = useAudioTime();
  const {
    lyrics,
    loading,
    pickerOpen,
    setPickerOpen,
    searchingCands,
    candidates,
    customQuery,
    setCustomQuery,
    applyingUid,
    toastMsg,
    openCandidatePicker,
    searchCustomCandidates,
    applyCandidate,
    refetchOnline,
    importLrc,
  } = useLyrics();

  const [isHoveringList, setIsHoveringList] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const userScrollUntilRef = useRef<number>(0);

  const globalOffsetMs = settings?.lyrics?.globalOffsetMs ?? 0;
  const totalOffsetSec = ((lyrics?.offsetMs || 0) + globalOffsetMs) / 1000;

  const activeIndex = useMemo(() => {
    if (!lyrics || !lyrics.synced || lyrics.lines.length === 0) return -1;
    const adjustedTime = currentTime + totalOffsetSec;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (adjustedTime >= lyrics.lines[i].time - 0.02) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime, totalOffsetSec]);

  useEffect(() => {
    if (activeIndex < 0 || pickerOpen) return;
    if (Date.now() < userScrollUntilRef.current) return;
    const container = scrollContainerRef.current;
    const target = lineRefs.current[activeIndex];
    if (!container || !target) return;

    const containerHeight = container.clientHeight;
    const targetTop = target.offsetTop;
    const targetHeight = target.clientHeight;
    const desiredScroll = targetTop - containerHeight * 0.36 + targetHeight * 0.5;

    container.scrollTo({
      top: Math.max(0, desiredScroll),
      behavior: 'smooth',
    });
  }, [activeIndex, pickerOpen]);

  const handleManualScroll = () => {
    userScrollUntilRef.current = Date.now() + 3500;
  };

  const handleLineClick = (timeSec: number) => {
    if (!lyrics?.synced) return;
    userScrollUntilRef.current = 0;
    seek(Math.max(0, timeSec - totalOffsetSec));
  };

  if (!currentTrack) {
    return (
      <div className="view-empty">
        <div className="empty-card surface-module surface-lyricsPanel">
          <div className="empty-card__icon">
            <Music2 size={28} />
          </div>
          <h2>沉浸歌词舞台</h2>
          <p>
            先从曲库中播放一首歌曲，这里将呈现 Apple Music 风格的动态流光封面、逐字同步歌词、罗马音与双语翻译。
          </p>
        </div>
      </div>
    );
  }

  const showTrans = settings?.lyrics.showTranslation ?? true;
  const showRomaji = settings?.lyrics.showRomaji ?? false;
  const wordByWordMode: WordByWordMode = settings?.lyrics.wordByWordMode ?? 'sweep';
  const blurInactive =
    (settings?.lyrics.blurInactive ?? true) && !(settings?.performance?.gameMode ?? false);
  const fontSize = settings?.lyrics.fontSize ?? 26;
  const align = settings?.lyrics.align ?? 'left';
  const shimmerClass =
    settings?.flowingLight.edgeShimmer && !(settings?.performance?.gameMode ?? false)
      ? 'shimmer-border'
      : '';
  const adjustedTime = currentTime + totalOffsetSec;

  return (
    <div className="lyrics-stage">
      {/* Left: Pure Minimalist Apple Music Cover + Metadata */}
      <div className="lyrics-stage__left">
        <div className={`lyrics-cover-wrap ${isPlaying ? 'lyrics-cover-wrap--playing' : ''}`}>
          <div className="lyrics-cover-halo" />
          <div className={`lyrics-cover-frame ${shimmerClass}`}>
            <CoverArt
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              size="100%"
              radius={22}
              elevated
            />
          </div>
        </div>

        <div className="lyrics-stage__meta">
          <h1 className="lyrics-stage__title">{currentTrack.title}</h1>
          <div className="lyrics-stage__artist">{currentTrack.artist}</div>
          <div className="lyrics-stage__album">
            <span>{currentTrack.album}</span>
            <span
              className={`quality-badge ${currentTrack.lossless ? 'quality-badge--lossless' : ''}`}
            >
              {formatAudioSpec(currentTrack)}
            </span>
          </div>
        </div>

        <div className="lyrics-stage__transport">
          <button className="icon-btn icon-btn--lg" onClick={prev} title="上一首">
            <SkipBack size={20} fill="currentColor" />
          </button>
          <button className="play-pill-btn play-pill-btn--lg" onClick={togglePlay}>
            {isPlaying ? (
              <Pause size={22} fill="currentColor" />
            ) : (
              <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
          <button className="icon-btn icon-btn--lg" onClick={next} title="下一首">
            <SkipForward size={20} fill="currentColor" />
          </button>
        </div>

        {toastMsg && <div className="lyrics-toast">{toastMsg}</div>}
      </div>

      {/* Right: Apple Music Synchronized Scrolling Lyrics Panel OR Candidate Switcher */}
      <div
        className={`lyrics-stage__right surface-module surface-lyricsPanel lyrics-align--${align}`}
        onMouseEnter={() => setIsHoveringList(true)}
        onMouseLeave={() => setIsHoveringList(false)}
      >
        {pickerOpen ? (
          <div className="candidate-panel">
            <div className="candidate-panel__header">
              <div>
                <h3>切换候选歌词（四源聚合）</h3>
                <p>同时检索网易云音乐、QQ 音乐、酷狗与 LRCLIB，自动校验原语言与时长</p>
              </div>
              <button className="icon-btn" onClick={() => setPickerOpen(false)} title="关闭">
                <X size={16} />
              </button>
            </div>

            <form
              className="candidate-search-bar"
              onSubmit={(e) => {
                e.preventDefault();
                void searchCustomCandidates();
              }}
            >
              <Search size={14} className="titlebar__search-icon" />
              <input
                type="text"
                value={customQuery}
                onChange={(e) => setCustomQuery(e.target.value)}
                placeholder="输入歌名或歌手关键词，手动跨平台搜索…"
              />
              <button
                type="submit"
                className="btn-primary candidate-search-btn"
                disabled={searchingCands}
              >
                {searchingCands ? '搜索中…' : '搜索'}
              </button>
            </form>

            <div className="candidate-list">
              {searchingCands ? (
                <div className="lyrics-status">
                  <RefreshCw size={20} className="spin" />
                  <p>正在并行查询 4 个词库并校验原语言…</p>
                </div>
              ) : candidates.length === 0 ? (
                <div className="lyrics-status">
                  <p className="lyrics-status__title">未找到匹配候选</p>
                  <p className="lyrics-status__sub">
                    试试精简搜索词（例如只输入原曲歌名，不带括号或副标题）
                  </p>
                </div>
              ) : (
                candidates.map((cand) => (
                  <button
                    key={cand.uid}
                    className="candidate-card"
                    disabled={applyingUid !== null}
                    onClick={() => void applyCandidate(cand)}
                  >
                    <div className="candidate-card__top">
                      <span className={`source-pill source-pill--${cand.source}`}>
                        {SOURCE_LABELS[cand.source]}
                      </span>
                      <span className="candidate-card__title">{cand.title}</span>
                      <span className="candidate-card__artist">{cand.artist || '未知歌手'}</span>
                      <span className="candidate-card__dur">
                        {cand.duration > 0 ? formatTime(cand.duration) : '--:--'}
                      </span>
                    </div>

                    <div className="candidate-card__badges">
                      <span className="cand-tag">{LANG_LABELS[cand.language]}</span>
                      {cand.hasWordSync ? (
                        <span className="cand-tag cand-tag--human">真逐字时间轴</span>
                      ) : (
                        cand.synced && <span className="cand-tag">同步时间轴</span>
                      )}
                      {cand.hasHumanTranslation && (
                        <span className="cand-tag cand-tag--human">
                          <Check size={10} /> 人工译文
                        </span>
                      )}
                      {cand.hasRomaji && <span className="cand-tag cand-tag--roma">含罗马音</span>}
                      <span className="cand-tag cand-tag--score">匹配度 {cand.score}</span>
                    </div>

                    {cand.preview && <div className="candidate-card__preview">{cand.preview}</div>}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : loading ? (
          <div className="lyrics-status">
            <RefreshCw size={22} className="spin" />
            <p>正在通过多源引擎匹配原语种歌词与译文…</p>
          </div>
        ) : !lyrics || lyrics.lines.length === 0 ? (
          <div className="lyrics-status">
            <p className="lyrics-status__title">暂未自动命中原曲歌词</p>
            <p className="lyrics-status__sub">
              为避免错配其他语言的同名歌曲，系统已过滤低置信度结果。你可以点下方手动搜索候选，或导入本地 .lrc。
            </p>
            <div className="view-actions" style={{ marginTop: 14 }}>
              <button className="btn-primary" onClick={() => void openCandidatePicker()}>
                <Search size={14} />
                搜索四源候选歌词
              </button>
              <button className="btn-glass" onClick={() => void refetchOnline()}>
                <RefreshCw size={14} />
                重新自动匹配
              </button>
              <button className="btn-glass" onClick={() => void importLrc()}>
                <FileUp size={14} />
                导入 .lrc 文件
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={scrollContainerRef}
            className="lyrics-scroll"
            style={{ gap: `${Math.max(12, Math.round(fontSize * 0.68))}px` }}
            onWheel={handleManualScroll}
            onTouchMove={handleManualScroll}
          >
            {lyrics.synced && activeIndex === -1 && (
              <div className="lyrics-intro-dots" aria-label="前奏">
                <span />
                <span />
                <span />
              </div>
            )}

            {!lyrics.synced && (
              <div className="lyrics-unsynced-banner">纯文本歌词（无时间轴）</div>
            )}

            {lyrics.lines.map((line, idx) => {
              const isActive = lyrics.synced && idx === activeIndex;
              const isPast = lyrics.synced && activeIndex >= 0 && idx < activeIndex;
              const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
              const blurPx =
                lyrics.synced && blurInactive && !isHoveringList && !isActive
                  ? Math.min(4.5, dist * 0.85)
                  : 0;
              const opacity = !lyrics.synced
                ? 0.86
                : isActive
                  ? 1
                  : isHoveringList
                    ? 0.72
                    : Math.max(0.18, 0.56 - dist * 0.08);

              return (
                <button
                  key={`${line.time}-${idx}`}
                  ref={(el) => {
                    lineRefs.current[idx] = el;
                  }}
                  className={`lyric-line ${isActive ? 'lyric-line--active' : ''} ${
                    isPast ? 'lyric-line--past' : ''
                  }`}
                  style={{
                    fontSize: `${fontSize}px`,
                    filter: blurPx > 0 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                    opacity,
                  }}
                  onClick={() => handleLineClick(line.time)}
                >
                  {showRomaji && line.romaji && (
                    <span
                      className="lyric-line__romaji"
                      style={{ fontSize: `${Math.max(11, Math.round(fontSize * 0.42))}px` }}
                    >
                      {line.romaji}
                    </span>
                  )}
                  {isActive && wordByWordMode !== 'off' ? (
                    <WordSyncedLine
                      line={line}
                      nextLine={lyrics.lines[idx + 1]}
                      trackDuration={currentTrack.duration}
                      adjustedTime={adjustedTime}
                      mode={wordByWordMode}
                    />
                  ) : (
                    <span className="lyric-line__orig">{line.text}</span>
                  )}
                  {showTrans && line.translation && (
                    <span
                      className="lyric-line__trans"
                      style={{ fontSize: `${Math.max(12, Math.round(fontSize * 0.58))}px` }}
                    >
                      {line.translation}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="lyrics-scroll__bottom-pad" />
          </div>
        )}
      </div>
    </div>
  );
}
