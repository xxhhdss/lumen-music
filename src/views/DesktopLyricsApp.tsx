import {
  AppWindow,
  GripHorizontal,
  Languages,
  Lock,
  LockOpen,
  Minus,
  Palette,
  Pause,
  Play,
  Rows2,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DesktopLyricsConfig,
  DesktopLyricsResizeEdge,
  DesktopLyricsSyncPayload,
  LyricLine,
  WordByWordMode,
} from '../types/music';
import {
  DESKTOP_LYRICS_COLOR_ORDER,
  DESKTOP_LYRICS_COLORS,
  resolveDesktopLyricsColors,
} from '../utils/desktopLyricsPresets';
import { buildLineWordTokens } from '../utils/wordLyrics';

const DEFAULT_CONFIG: DesktopLyricsConfig = {
  enabled: true,
  locked: false,
  alwaysOnTop: true,
  layout: 'two-line',
  showTranslation: true,
  showRomaji: false,
  fontSize: 30,
  colorPreset: 'album',
  backgroundOpacity: 0,
  strokeStrength: 'medium',
  bounds: null,
};

function DesktopWordLine({
  line,
  nextLine,
  trackDuration,
  adjustedTime,
  wordByWordMode,
}: {
  line: LyricLine;
  nextLine?: LyricLine;
  trackDuration: number;
  adjustedTime: number;
  wordByWordMode: WordByWordMode;
}) {
  const tokens = useMemo(
    () => buildLineWordTokens(line, nextLine, trackDuration),
    [line, nextLine, trackDuration]
  );

  if (wordByWordMode === 'off' || tokens.length === 0) {
    return <span className="dl-line__solid">{line.text}</span>;
  }

  return (
    <span className="dl-wbw-line">
      {tokens.map((tok, idx) => {
        const rawP = (adjustedTime - tok.start) / Math.max(0.05, tok.duration);
        const p = Math.max(0, Math.min(1, rawP));
        const isSweeping = p > 0 && p < 1;
        const stopA = (p * 114 - 14).toFixed(1);
        const stopB = (p * 114).toFixed(1);
        const maskGrad = `linear-gradient(90deg, #000 0%, #000 ${stopA}%, transparent ${stopB}%, transparent 100%)`;
        return (
          <span key={idx} className="dl-wbw-tok">
            <span className="dl-wbw-tok__base">{tok.text}</span>
            {p > 0 && (
              <span
                className={`dl-wbw-tok__fill ${isSweeping ? 'dl-wbw-tok__fill--sweeping' : ''}`}
                aria-hidden="true"
                style={
                  isSweeping
                    ? {
                        WebkitMaskImage: maskGrad,
                        maskImage: maskGrad,
                      }
                    : undefined
                }
              >
                {tok.text}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function DesktopLyricsApp() {
  const [config, setConfig] = useState<DesktopLyricsConfig>(DEFAULT_CONFIG);
  const [sync, setSync] = useState<DesktopLyricsSyncPayload | null>(null);
  const [liveTime, setLiveTime] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);

  const clockRef = useRef<{
    isPlaying: boolean;
    anchorTimeSec: number;
    anchorWallMs: number;
  }>({
    isPlaying: false,
    anchorTimeSec: 0,
    anchorWallMs: Date.now(),
  });

  const dragActiveRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add('desktop-lyrics-mode');
    document.title = '';
    return () => {
      document.documentElement.classList.remove('desktop-lyrics-mode');
    };
  }, []);

  // Hydrate initial state & subscribe to main process broadcasts
  useEffect(() => {
    let mounted = true;
    void window.lumen.desktopLyricsGetInitial().then(({ config: initCfg, syncState }) => {
      if (!mounted) return;
      setConfig(initCfg);
      if (syncState) {
        setSync(syncState);
        clockRef.current = {
          isPlaying: syncState.isPlaying,
          anchorTimeSec: syncState.anchorTimeSec,
          anchorWallMs: syncState.anchorWallMs,
        };
        const est = syncState.isPlaying
          ? syncState.anchorTimeSec + (Date.now() - syncState.anchorWallMs) / 1000
          : syncState.anchorTimeSec;
        setLiveTime(Math.max(0, est));
      }
    });

    const offCfg = window.lumen.onDesktopLyricsConfig((nextCfg) => {
      setConfig(nextCfg);
      if (nextCfg.locked) {
        setDragging(false);
        dragActiveRef.current = false;
      }
    });

    const offState = window.lumen.onDesktopLyricsState((payload) => {
      setSync(payload);
      clockRef.current = {
        isPlaying: payload.isPlaying,
        anchorTimeSec: payload.anchorTimeSec,
        anchorWallMs: payload.anchorWallMs,
      };
      const est = payload.isPlaying
        ? payload.anchorTimeSec + (Date.now() - payload.anchorWallMs) / 1000
        : payload.anchorTimeSec;
      setLiveTime(Math.max(0, est));
    });

    const offClock = window.lumen.onDesktopLyricsClock((payload) => {
      const cur = clockRef.current;
      if (!payload.isPlaying) {
        clockRef.current = payload;
        setLiveTime(Math.max(0, payload.anchorTimeSec));
        return;
      }
      const localEst = cur.isPlaying
        ? cur.anchorTimeSec + (payload.anchorWallMs - cur.anchorWallMs) / 1000
        : cur.anchorTimeSec;
      // Only snap anchor when playback resumes or real drift exceeds 45ms to keep karaoke sweep silky
      if (!cur.isPlaying || Math.abs(payload.anchorTimeSec - localEst) > 0.045) {
        clockRef.current = payload;
        setLiveTime(Math.max(0, payload.anchorTimeSec));
      }
    });

    return () => {
      mounted = false;
      offCfg();
      offState();
      offClock();
    };
  }, []);

  // Local high-precision animation loop (runs only while actively playing synced lyrics)
  const isPlaying = Boolean(sync?.isPlaying);
  const hasSyncedLyrics = Boolean(sync?.lyrics?.synced && sync.lyrics.lines.length > 0);
  const wordByWordMode: WordByWordMode = sync?.wordByWordMode ?? 'sweep';

  useEffect(() => {
    if (!isPlaying || !hasSyncedLyrics) return;
    const minIntervalMs = wordByWordMode !== 'off' ? 28 : 110;
    let rafId = 0;
    let lastEmit = 0;

    const tick = (now: number) => {
      if (now - lastEmit >= minIntervalMs) {
        lastEmit = now;
        const c = clockRef.current;
        const t = c.isPlaying ? c.anchorTimeSec + (Date.now() - c.anchorWallMs) / 1000 : c.anchorTimeSec;
        setLiveTime(Math.max(0, t));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, hasSyncedLyrics, wordByWordMode]);

  const patchConfig = useCallback((patch: Partial<DesktopLyricsConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    void window.lumen.updateDesktopLyricsConfig(patch);
  }, []);

  // DPI-safe pointer drag & edge resize handled via Electron screen coordinates
  const beginDragOrResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, edge?: DesktopLyricsResizeEdge) => {
      if (config.locked || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!edge && target?.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragActiveRef.current = true;
      setDragging(true);
      window.lumen.desktopLyricsDragStart(edge);
    },
    [config.locked]
  );

  const onDragPointerMove = useCallback(() => {
    if (!dragActiveRef.current) return;
    window.lumen.desktopLyricsDragMove();
  }, []);

  const endDragOrResize = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!dragActiveRef.current) return;
    dragActiveRef.current = false;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    window.lumen.desktopLyricsDragEnd();
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (config.locked || !e.ctrlKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 2 : -2;
      const nextSize = Math.max(18, Math.min(52, config.fontSize + delta));
      if (nextSize !== config.fontSize) {
        patchConfig({ fontSize: nextSize });
      }
    },
    [config.locked, config.fontSize, patchConfig]
  );

  const cycleColorPreset = useCallback(() => {
    const idx = DESKTOP_LYRICS_COLOR_ORDER.indexOf(config.colorPreset);
    const next = DESKTOP_LYRICS_COLOR_ORDER[(idx + 1) % DESKTOP_LYRICS_COLOR_ORDER.length];
    patchConfig({ colorPreset: next });
  }, [config.colorPreset, patchConfig]);

  // Compute active line & secondary display line
  const lyrics = sync?.lyrics ?? null;
  const track = sync?.track ?? null;
  const totalOffsetSec = ((lyrics?.offsetMs || 0) + (sync?.globalOffsetMs || 0)) / 1000;
  const adjustedTime = liveTime + totalOffsetSec;

  const activeIndex = useMemo(() => {
    if (!lyrics || !lyrics.synced || lyrics.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (adjustedTime >= lyrics.lines[i].time - 0.02) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, adjustedTime]);

  const activeLine =
    lyrics && lyrics.synced && activeIndex >= 0 ? lyrics.lines[activeIndex] : null;
  const nextLine =
    lyrics && lyrics.synced && activeIndex >= 0 && activeIndex + 1 < lyrics.lines.length
      ? lyrics.lines[activeIndex + 1]
      : null;

  const firstUnsyncedLine =
    lyrics && !lyrics.synced && lyrics.lines.length > 0 ? lyrics.lines[0] : null;

  const resolvedColors = useMemo(
    () => resolveDesktopLyricsColors(config.colorPreset, sync?.palettePrimary),
    [config.colorPreset, sync?.palettePrimary]
  );

  const activeColorMeta =
    DESKTOP_LYRICS_COLORS.find((c) => c.id === config.colorPreset) ?? DESKTOP_LYRICS_COLORS[0];

  const showControls = !config.locked && (hovered || dragging);
  const showUnlockPill = config.locked && hovered;

  const effectiveBgOpacity = showControls
    ? Math.max(0.62, config.backgroundOpacity)
    : config.backgroundOpacity;

  const fontSize = Math.max(18, Math.min(52, config.fontSize || 30));
  const secondaryFontSize = Math.max(13, Math.round(fontSize * 0.56));
  const romajiFontSize = Math.max(11, Math.round(fontSize * 0.42));

  // Decide secondary line content
  const showTransLine = Boolean(
    config.showTranslation && activeLine?.translation && activeLine.translation.trim().length > 0
  );
  const showNextPreviewLine = Boolean(
    !showTransLine && config.layout === 'two-line' && nextLine?.text
  );

  const rootStyle = {
    '--dl-active-color': resolvedColors.activeColor,
    '--dl-glow-color': resolvedColors.glowColor,
    '--dl-bg-alpha': effectiveBgOpacity.toFixed(2),
    '--dl-font-size': `${fontSize}px`,
    '--dl-sub-font-size': `${secondaryFontSize}px`,
    '--dl-romaji-font-size': `${romajiFontSize}px`,
  } as React.CSSProperties;

  return (
    <div
      className={`dl-root dl-stroke--${config.strokeStrength} ${
        config.locked ? 'dl-root--locked' : 'dl-root--unlocked'
      } ${showControls ? 'dl-root--hovered' : ''} ${dragging ? 'dl-root--dragging' : ''}`}
      style={rootStyle}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        if (config.locked) {
          window.lumen.desktopLyricsSetHoverInteractive(false);
        }
      }}
      onPointerDown={(e) => beginDragOrResize(e)}
      onPointerMove={onDragPointerMove}
      onPointerUp={endDragOrResize}
      onPointerCancel={endDragOrResize}
      onWheel={handleWheel}
    >
      {/* Subtle unlock pill when locked & mouse hovers over the bar */}
      {showUnlockPill && (
        <div
          className="dl-unlock-bar"
          onMouseEnter={() => window.lumen.desktopLyricsSetHoverInteractive(true)}
          onMouseLeave={() => window.lumen.desktopLyricsSetHoverInteractive(false)}
        >
          <button
            className="dl-unlock-pill"
            onClick={(e) => {
              e.stopPropagation();
              window.lumen.desktopLyricsSetHoverInteractive(false);
              window.lumen.desktopLyricsAction('toggleLock');
            }}
            title="点击解锁桌面歌词，恢复拖动与调节"
          >
            <LockOpen size={12} />
            <span>解锁歌词</span>
          </button>
        </div>
      )}

      {/* Hover Toolbar (unlocked only, positioned cleanly without layout shift) */}
      {!config.locked && (
        <div
          className={`dl-toolbar ${showControls ? 'dl-toolbar--visible' : ''}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="dl-toolbar__grip" title="按住空白处拖动悬浮歌词位置">
            <GripHorizontal size={13} />
          </span>

          <button
            className="dl-tool-btn"
            onClick={() => window.lumen.desktopLyricsAction('prevTrack')}
            title="上一首"
          >
            <SkipBack size={13} fill="currentColor" />
          </button>

          <button
            className="dl-tool-btn dl-tool-btn--play"
            onClick={() => window.lumen.desktopLyricsAction('playPause')}
            title={isPlaying ? '暂停' : '播放'}
          >
            {isPlaying ? (
              <Pause size={13} fill="currentColor" />
            ) : (
              <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </button>

          <button
            className="dl-tool-btn"
            onClick={() => window.lumen.desktopLyricsAction('nextTrack')}
            title="下一首"
          >
            <SkipForward size={13} fill="currentColor" />
          </button>

          <span className="dl-toolbar__sep" />

          <button
            className={`dl-tool-btn ${config.showTranslation ? 'dl-tool-btn--active' : ''}`}
            onClick={() => patchConfig({ showTranslation: !config.showTranslation })}
            title={config.showTranslation ? '隐藏中文译文' : '显示中文译文'}
          >
            <Languages size={13} />
          </button>

          <button
            className={`dl-tool-btn ${config.layout === 'two-line' ? 'dl-tool-btn--active' : ''}`}
            onClick={() =>
              patchConfig({
                layout: config.layout === 'two-line' ? 'single-line' : 'two-line',
              })
            }
            title={config.layout === 'two-line' ? '当前：双行显示（点击切换单行）' : '当前：单行显示（点击切换双行）'}
          >
            {config.layout === 'two-line' ? <Rows2 size={13} /> : <Minus size={13} />}
          </button>

          <button
            className="dl-tool-btn dl-tool-btn--text"
            disabled={fontSize <= 18}
            onClick={() => patchConfig({ fontSize: Math.max(18, fontSize - 2) })}
            title="减小字号 (Ctrl + 滚轮)"
          >
            A-
          </button>

          <button
            className="dl-tool-btn dl-tool-btn--text"
            disabled={fontSize >= 52}
            onClick={() => patchConfig({ fontSize: Math.min(52, fontSize + 2) })}
            title="增大字号 (Ctrl + 滚轮)"
          >
            A+
          </button>

          <button
            className="dl-tool-btn"
            onClick={cycleColorPreset}
            title={`切换歌词配色 · 当前：${activeColorMeta.name}`}
          >
            <Palette size={13} style={{ color: resolvedColors.swatchColor }} />
          </button>

          <span className="dl-toolbar__sep" />

          <button
            className="dl-tool-btn"
            onClick={() => window.lumen.desktopLyricsAction('toggleLock')}
            title="锁定位置并开启鼠标穿透（不遮挡游戏/网页操作）"
          >
            <Lock size={13} />
          </button>

          <button
            className="dl-tool-btn"
            onClick={() => window.lumen.desktopLyricsAction('showMainWindow')}
            title="显示 Lumen Music 主窗口"
          >
            <AppWindow size={13} />
          </button>

          <button
            className="dl-tool-btn dl-tool-btn--close"
            onClick={() => window.lumen.desktopLyricsAction('close')}
            title="关闭桌面悬浮歌词"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main Lyrics Stage */}
      <div className="dl-content">
        {!track ? (
          <div className="dl-idle">
            <span className="dl-idle__note">♪</span>
            <span>Lumen Music · 暂未播放歌曲</span>
          </div>
        ) : activeLine ? (
          <>
            {config.showRomaji && activeLine.romaji && (
              <div className="dl-romaji">{activeLine.romaji}</div>
            )}

            <div className="dl-primary" key={`${track.id}-${activeIndex}`}>
              <DesktopWordLine
                line={activeLine}
                nextLine={nextLine ?? undefined}
                trackDuration={track.duration}
                adjustedTime={adjustedTime}
                wordByWordMode={wordByWordMode}
              />
            </div>

            {showTransLine && (
              <div className="dl-secondary dl-secondary--trans">{activeLine.translation}</div>
            )}

            {showNextPreviewLine && (
              <div className="dl-secondary dl-secondary--next">{nextLine!.text}</div>
            )}
          </>
        ) : lyrics && lyrics.synced && lyrics.lines.length > 0 ? (
          // Intro before first lyric line
          <div className="dl-intro">
            <div className="dl-primary dl-primary--meta">
              <span className="dl-line__solid">{track.title}</span>
            </div>
            {config.layout === 'two-line' && (
              <div className="dl-secondary dl-secondary--meta">
                <span>{track.artist}</span>
                {isPlaying && (
                  <span className="dl-intro-dots" aria-label="前奏">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </div>
            )}
          </div>
        ) : firstUnsyncedLine ? (
          <div className="dl-intro">
            <div className="dl-primary dl-primary--meta">
              <span className="dl-line__solid">{track.title}</span>
            </div>
            {config.layout === 'two-line' && (
              <div className="dl-secondary dl-secondary--meta">{firstUnsyncedLine.text}</div>
            )}
          </div>
        ) : (
          <div className="dl-intro">
            <div className="dl-primary dl-primary--meta">
              <span className="dl-line__solid">{track.title}</span>
            </div>
            {config.layout === 'two-line' && (
              <div className="dl-secondary dl-secondary--meta">
                {track.artist || '暂无同步歌词'}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom DPI-safe resize handles (unlocked only) */}
      {!config.locked && (
        <>
          <div
            className="dl-resize dl-resize--left"
            onPointerDown={(e) => beginDragOrResize(e, 'left')}
            onPointerMove={onDragPointerMove}
            onPointerUp={endDragOrResize}
            onPointerCancel={endDragOrResize}
          />
          <div
            className="dl-resize dl-resize--right"
            onPointerDown={(e) => beginDragOrResize(e, 'right')}
            onPointerMove={onDragPointerMove}
            onPointerUp={endDragOrResize}
            onPointerCancel={endDragOrResize}
          />
          <div
            className="dl-resize dl-resize--bottom"
            onPointerDown={(e) => beginDragOrResize(e, 'bottom')}
            onPointerMove={onDragPointerMove}
            onPointerUp={endDragOrResize}
            onPointerCancel={endDragOrResize}
          />
          <div
            className="dl-resize dl-resize--bottom-left"
            onPointerDown={(e) => beginDragOrResize(e, 'bottom-left')}
            onPointerMove={onDragPointerMove}
            onPointerUp={endDragOrResize}
            onPointerCancel={endDragOrResize}
          />
          <div
            className="dl-resize dl-resize--bottom-right"
            onPointerDown={(e) => beginDragOrResize(e, 'bottom-right')}
            onPointerMove={onDragPointerMove}
            onPointerUp={endDragOrResize}
            onPointerCancel={endDragOrResize}
          />
        </>
      )}
    </div>
  );
}
