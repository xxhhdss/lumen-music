import {
  ALargeSmall,
  Captions,
  Clock,
  Download,
  FileUp,
  Languages,
  ListFilter,
  Lock,
  LockOpen,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import { useLyrics } from '../context/LyricsContext';
import type { LyricLanguage, LyricSource, WordByWordMode } from '../types/music';

const SOURCE_LABELS: Record<LyricSource, string> = {
  'local-lrc': '本地 LRC',
  embedded: '内嵌歌词',
  netease: '网易云音乐',
  qq: 'QQ 音乐',
  kugou: '酷狗音乐',
  lrclib: 'LRCLIB',
  cache: '本地缓存',
  none: '暂无歌词',
};

const LANG_LABELS: Record<LyricLanguage, string> = {
  ja: '日语原文',
  zh: '中文',
  en: '英语原文',
  ko: '韩语原文',
  romaji: '纯罗马音',
  other: '其他语种',
};

export function LyricsControlsPopover() {
  const { settings, updateSettings } = useApp();
  const { currentTrack } = useAudio();
  const {
    lyrics,
    loading,
    translating,
    popoverOpen,
    setPopoverOpen,
    toastMsg,
    openCandidatePicker,
    translateNow,
    importLrc,
    exportLrc,
    adjustOffset,
    resetOffset,
  } = useLyrics();

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-lyrics-popover-trigger="true"]')) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [popoverOpen, setPopoverOpen]);

  if (!popoverOpen || !settings) return null;

  const showTrans = settings.lyrics.showTranslation;
  const showRomaji = settings.lyrics.showRomaji;
  const fontSize = settings.lyrics.fontSize ?? 26;
  const globalOffsetMs = settings.lyrics.globalOffsetMs ?? 0;
  const wordByWordMode: WordByWordMode = settings.lyrics.wordByWordMode ?? 'sweep';
  const desktopLyricsEnabled = Boolean(settings.desktopLyrics?.enabled);
  const desktopLyricsLocked = Boolean(settings.desktopLyrics?.locked);
  const hasLines = Boolean(lyrics && lyrics.lines.length > 0);

  const setGlobalOffsetMs = (nextMs: number) => {
    const clamped = Math.max(-1500, Math.min(1500, Math.round(nextMs / 50) * 50));
    if (clamped === globalOffsetMs) return;
    void updateSettings({
      lyrics: { ...settings.lyrics, globalOffsetMs: clamped },
    });
  };

  const setLyricsFontSize = (nextSize: number) => {
    const clamped = Math.max(16, Math.min(44, Math.round(nextSize)));
    if (clamped === fontSize) return;
    void updateSettings({
      lyrics: { ...settings.lyrics, fontSize: clamped },
    });
  };

  const transLabel =
    lyrics?.translationSource === 'human'
      ? '人工译文'
      : lyrics?.translationSource === 'auto'
        ? '自动翻译'
        : lyrics?.translationSource === 'local'
          ? '本地译文'
          : null;

  return (
    <div ref={panelRef} className="lyrics-popover surface-module surface-overlay">
      <div className="lyrics-popover__header">
        <div>
          <h4>歌词控制与微调</h4>
          <p>{currentTrack ? currentTrack.title : '当前未在播放歌曲'}</p>
        </div>
        <button className="icon-btn" onClick={() => setPopoverOpen(false)} title="关闭">
          <X size={15} />
        </button>
      </div>

      {/* Metadata Status Tags */}
      {lyrics && (
        <div className="lyrics-popover__meta">
          <span className="lyrics-meta-pill">{SOURCE_LABELS[lyrics.source]}</span>
          {lyrics.hasWordSync && (
            <span className="lyrics-meta-pill lyrics-meta-pill--accent">真逐字时间轴</span>
          )}
          {transLabel && <span className="lyrics-meta-pill">{transLabel}</span>}
          {lyrics.language && (
            <span className="lyrics-meta-pill">{LANG_LABELS[lyrics.language]}</span>
          )}
        </div>
      )}

      {/* Word-by-word segmented control */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__label">
          <Wand2 size={13} />
          <span>逐字显现特效</span>
        </div>
        <div className="segmented-control">
          {(
            [
              ['sweep', '逐字扫过'],
              ['reveal', '逐字浮现'],
              ['off', '整行高亮'],
            ] as Array<[WordByWordMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              className={`segmented-btn ${wordByWordMode === mode ? 'segmented-btn--active' : ''}`}
              onClick={() =>
                void updateSettings({
                  lyrics: { ...settings.lyrics, wordByWordMode: mode },
                })
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Translation & Romaji quick toggles */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__toggle-grid">
          <button
            className={`popover-toggle-btn ${showTrans ? 'popover-toggle-btn--active' : ''}`}
            onClick={() =>
              void updateSettings({
                lyrics: { ...settings.lyrics, showTranslation: !showTrans },
              })
            }
          >
            <Languages size={14} />
            <span>中文译文</span>
          </button>

          <button
            className={`popover-toggle-btn ${showRomaji ? 'popover-toggle-btn--active' : ''}`}
            onClick={() =>
              void updateSettings({
                lyrics: { ...settings.lyrics, showRomaji: !showRomaji },
              })
            }
            title={
              lyrics?.hasRomaji
                ? '开关日文罗马音'
                : '开启罗马音（当前源如无罗马音，可在「换歌词」选择含罗马音的网易云版本）'
            }
          >
            <Type size={14} />
            <span>罗马音</span>
          </button>

          <button
            className={`popover-toggle-btn ${desktopLyricsEnabled ? 'popover-toggle-btn--active' : ''}`}
            onClick={() => void window.lumen.toggleDesktopLyrics()}
            title="在桌面顶层显示独立悬浮歌词栏"
          >
            <Captions size={14} />
            <span>悬浮歌词</span>
          </button>

          <button
            className={`popover-toggle-btn ${
              desktopLyricsEnabled && desktopLyricsLocked ? 'popover-toggle-btn--active' : ''
            }`}
            disabled={!desktopLyricsEnabled}
            onClick={() =>
              void window.lumen.updateDesktopLyricsConfig({ locked: !desktopLyricsLocked })
            }
            title="锁定悬浮歌词位置并开启鼠标穿透"
          >
            {desktopLyricsLocked ? <Lock size={14} /> : <LockOpen size={14} />}
            <span>{desktopLyricsLocked ? '已锁定穿透' : '锁定穿透'}</span>
          </button>
        </div>
      </div>

      {/* Lyrics font size quick adjustment */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__label">
          <ALargeSmall size={13} />
          <span>歌词字体大小</span>
          <button
            className="lyrics-offset-val"
            onClick={() => setLyricsFontSize(26)}
            title="点击重置为默认 26px"
          >
            {fontSize}px
          </button>
        </div>
        <div className="lyrics-font-row">
          <button
            className="offset-step-btn lyrics-font-btn"
            disabled={fontSize <= 16}
            onClick={() => setLyricsFontSize(fontSize - 2)}
            title="减小字号"
          >
            A-
          </button>
          <input
            type="range"
            className="apple-slider lyrics-font-slider"
            min={16}
            max={44}
            step={1}
            value={fontSize}
            onChange={(e) => setLyricsFontSize(parseInt(e.target.value, 10))}
            aria-label="歌词字体大小"
          />
          <button
            className="offset-step-btn lyrics-font-btn"
            disabled={fontSize >= 44}
            onClick={() => setLyricsFontSize(fontSize + 2)}
            title="增大字号"
          >
            A+
          </button>
        </div>
      </div>

      {/* Sync offset fine-tuning (Per-track + Global) */}
      {lyrics && lyrics.synced && (
        <div className="lyrics-popover__section">
          <div className="lyrics-popover__label">
            <Clock size={13} />
            <span>本曲时间轴微调</span>
            <button
              className="lyrics-offset-val"
              onClick={() => void resetOffset()}
              title="点击重置本曲偏移为 0.0s（正值提前，负值延后）"
            >
              {lyrics.offsetMs > 0 ? '+' : ''}
              {(lyrics.offsetMs / 1000).toFixed(2)}s
            </button>
          </div>
          <div className="offset-step-row">
            <button className="offset-step-btn" onClick={() => void adjustOffset(-500)}>
              -0.5s
            </button>
            <button className="offset-step-btn" onClick={() => void adjustOffset(-100)}>
              -0.1s
            </button>
            <button className="offset-step-btn" onClick={() => void resetOffset()}>
              归零
            </button>
            <button className="offset-step-btn" onClick={() => void adjustOffset(100)}>
              +0.1s
            </button>
            <button className="offset-step-btn" onClick={() => void adjustOffset(500)}>
              +0.5s
            </button>
          </div>
        </div>
      )}

      <div className="lyrics-popover__section">
        <div className="lyrics-popover__label">
          <Clock size={13} />
          <span>全局同步补偿（蓝牙/声卡）</span>
          <button
            className="lyrics-offset-val"
            onClick={() => setGlobalOffsetMs(0)}
            title="点击重置全局补偿为 0.00s（所有歌曲通用；正值提前，负值延后）"
          >
            {globalOffsetMs > 0 ? '+' : ''}
            {(globalOffsetMs / 1000).toFixed(2)}s
          </button>
        </div>
        <div className="offset-step-row">
          <button
            className="offset-step-btn"
            onClick={() => setGlobalOffsetMs(globalOffsetMs - 200)}
          >
            -0.2s
          </button>
          <button
            className="offset-step-btn"
            onClick={() => setGlobalOffsetMs(globalOffsetMs - 50)}
          >
            -0.05s
          </button>
          <button className="offset-step-btn" onClick={() => setGlobalOffsetMs(0)}>
            归零
          </button>
          <button
            className="offset-step-btn"
            onClick={() => setGlobalOffsetMs(globalOffsetMs + 50)}
          >
            +0.05s
          </button>
          <button
            className="offset-step-btn"
            onClick={() => setGlobalOffsetMs(globalOffsetMs + 200)}
          >
            +0.2s
          </button>
        </div>
      </div>

      {/* Actions 2x2 grid */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__actions">
          <button
            className="popover-act-btn"
            disabled={!currentTrack}
            onClick={() => void openCandidatePicker()}
          >
            <ListFilter size={14} />
            <span>换歌词 / 搜候选</span>
          </button>

          <button
            className="popover-act-btn"
            disabled={!currentTrack || !hasLines}
            onClick={() => void exportLrc()}
          >
            <Download size={14} />
            <span>存为本地 LRC</span>
          </button>

          <button
            className="popover-act-btn"
            disabled={!currentTrack || !hasLines || translating || loading}
            onClick={() => void translateNow()}
          >
            <Sparkles size={14} className={translating ? 'spin' : ''} />
            <span>{translating ? '正在机翻…' : '自动机翻'}</span>
          </button>

          <button
            className="popover-act-btn"
            disabled={!currentTrack}
            onClick={() => void importLrc()}
          >
            <FileUp size={14} />
            <span>导入 LRC</span>
          </button>
        </div>
      </div>

      {toastMsg && <div className="lyrics-popover__toast">{toastMsg}</div>}
    </div>
  );
}
