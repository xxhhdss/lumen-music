import {
  AudioLines,
  Captions,
  Languages,
  ListMusic,
  MessageSquareQuote,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio, useAudioTime } from '../context/AudioContext';
import { useLyrics } from '../context/LyricsContext';
import { getAudioFxPresetLabel } from '../utils/audioDsp';
import { formatAudioSpec, formatTime } from '../utils/format';
import { CoverArt } from './CoverArt';

function PlayerScrubber({
  hasTrack,
  duration,
  seek,
}: {
  hasTrack: boolean;
  duration: number;
  seek: (seconds: number) => void;
}) {
  const currentTime = useAudioTime();
  const barRef = useRef<HTMLDivElement | null>(null);
  const [draggingTime, setDraggingTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<{ x: number; time: number } | null>(null);

  const effectiveTime = draggingTime ?? currentTime;
  const progress = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;

  const calcTimeFromClientX = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const handleScrubStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasTrack || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = calcTimeFromClientX(e.clientX);
    setDraggingTime(t);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (rect && duration > 0) {
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      setHoverTime({ x: ratio * rect.width, time: ratio * duration });
    }
    if (draggingTime !== null) {
      setDraggingTime(calcTimeFromClientX(e.clientX));
    }
  };

  const handleScrubEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingTime !== null) {
      const t = calcTimeFromClientX(e.clientX);
      setDraggingTime(null);
      seek(t);
    }
  };

  return (
    <div className="playerbar__progress-row">
      <span className="time-label">{formatTime(effectiveTime)}</span>
      <div
        ref={barRef}
        className="scrubber"
        onPointerDown={handleScrubStart}
        onPointerMove={handleScrubMove}
        onPointerUp={handleScrubEnd}
        onPointerLeave={() => setHoverTime(null)}
      >
        {hoverTime && duration > 0 && (
          <div className="scrubber__tooltip" style={{ left: hoverTime.x }}>
            {formatTime(hoverTime.time)}
          </div>
        )}
        <div className="scrubber__track">
          <div className="scrubber__fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="scrubber__thumb" style={{ left: `${progress}%` }} />
      </div>
      <span className="time-label">{formatTime(duration)}</span>
    </div>
  );
}

export function PlayerBar() {
  const {
    settings,
    updateSettings,
    activeTab,
    setActiveTab,
    queueOpen,
    setQueueOpen,
    audioFxOpen,
    setAudioFxOpen,
    setPlaylistModal,
  } = useApp();
  const { popoverOpen, setPopoverOpen } = useLyrics();
  const {
    currentTrack,
    isPlaying,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = useAudio();

  const [volumeHover, setVolumeHover] = useState(false);
  const [volumeDragging, setVolumeDragging] = useState(false);

  const VolumeIcon = isMuted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const effectiveVolume = isMuted ? 0 : volume;
  const volumePct = Math.round(effectiveVolume * 100);
  const showVolumeTip = volumeHover || volumeDragging;
  const shimmerClass =
    settings?.flowingLight.edgeShimmer && !settings?.performance?.gameMode ? 'shimmer-border' : '';
  const audioFxActive = Boolean(
    settings?.audioFx?.enabled && settings.audioFx.preset !== 'off'
  );
  const audioFxLabel = getAudioFxPresetLabel(settings?.audioFx);
  const desktopLyricsEnabled = Boolean(settings?.desktopLyrics?.enabled);
  const desktopLyricsLocked = Boolean(settings?.desktopLyrics?.locked);

  return (
    <footer className={`playerbar surface-module surface-playerBar ${shimmerClass}`}>
      {/* Left: Now Playing Info */}
      <div className="playerbar__track">
        <button
          className="playerbar__cover-btn"
          onClick={() => setActiveTab(activeTab === 'lyrics' ? 'songs' : 'lyrics')}
          title={activeTab === 'lyrics' ? '返回曲库' : '展开沉浸歌词舞台 (L)'}
        >
          <CoverArt
            src={currentTrack?.coverUrl}
            alt={currentTrack?.title ?? '未在播放'}
            size={48}
            radius={9}
            elevated
          />
        </button>

        <div className="playerbar__meta">
          <div className="playerbar__title" title={currentTrack?.title}>
            {currentTrack ? currentTrack.title : '选择一首歌曲开始聆听'}
          </div>
          <div className="playerbar__subtitle">
            <span className="playerbar__artist">
              {currentTrack ? currentTrack.artist : 'Lumen Music · Apple Music 风格本地播放器'}
            </span>
            {currentTrack && (
              <span
                className={`quality-badge ${currentTrack.lossless ? 'quality-badge--lossless' : ''}`}
                title={formatAudioSpec(currentTrack)}
              >
                {currentTrack.lossless ? '无损' : currentTrack.format}
                {currentTrack.sampleRate
                  ? ` ${(currentTrack.sampleRate / 1000).toFixed(1)}k`
                  : ''}
              </span>
            )}
          </div>
        </div>
        {currentTrack && (
          <button
            className="icon-btn"
            onClick={() => setPlaylistModal({ mode: 'add-tracks', tracks: [currentTrack] })}
            title="将当前歌曲添加到歌单"
          >
            <Plus size={16} />
          </button>
        )}
      </div>

      {/* Center: Transport Controls + Scrubber */}
      <div className="playerbar__center">
        <div className="playerbar__controls">
          <button
            className={`icon-btn ${shuffle ? 'icon-btn--active' : ''}`}
            onClick={toggleShuffle}
            title="随机播放"
          >
            <Shuffle size={15} />
          </button>

          <button className="icon-btn icon-btn--lg" onClick={prev} title="上一首">
            <SkipBack size={18} fill="currentColor" />
          </button>

          <button
            className="play-pill-btn"
            onClick={togglePlay}
            title={isPlaying ? '暂停 (Space)' : '播放 (Space)'}
          >
            {isPlaying ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>

          <button className="icon-btn icon-btn--lg" onClick={next} title="下一首">
            <SkipForward size={18} fill="currentColor" />
          </button>

          <button
            className={`icon-btn ${repeat !== 'off' ? 'icon-btn--active' : ''}`}
            onClick={cycleRepeat}
            title={
              repeat === 'one'
                ? '单曲循环'
                : repeat === 'all'
                  ? '列表循环'
                  : '顺序播放'
            }
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
        </div>

        <PlayerScrubber hasTrack={Boolean(currentTrack)} duration={duration} seek={seek} />
      </div>

      {/* Right: Lyrics, Translation, Queue, Volume */}
      <div className="playerbar__right">
        <button
          className={`icon-btn ${activeTab === 'lyrics' ? 'icon-btn--active' : ''}`}
          onClick={() => setActiveTab(activeTab === 'lyrics' ? 'songs' : 'lyrics')}
          title="沉浸歌词舞台 (L)"
        >
          <MessageSquareQuote size={17} />
        </button>

        <button
          className={`icon-btn ${desktopLyricsEnabled ? 'icon-btn--active' : ''}`}
          onClick={() => void window.lumen.toggleDesktopLyrics()}
          title={
            desktopLyricsEnabled
              ? `关闭桌面悬浮歌词${desktopLyricsLocked ? '（当前已锁定穿透）' : ''}`
              : '开启桌面悬浮歌词（置顶悬浮 · 支持逐字扫过与鼠标穿透）'
          }
        >
          <Captions size={17} />
        </button>

        {settings && (
          <button
            className={`icon-btn ${settings.lyrics.showTranslation ? 'icon-btn--active' : ''}`}
            onClick={() =>
              updateSettings({
                lyrics: {
                  ...settings.lyrics,
                  showTranslation: !settings.lyrics.showTranslation,
                },
              })
            }
            title={settings.lyrics.showTranslation ? '隐藏歌词翻译' : '显示歌词翻译'}
          >
            <Languages size={17} />
          </button>
        )}

        <button
          data-audiofx-popover-trigger="true"
          className={`icon-btn ${audioFxOpen || audioFxActive ? 'icon-btn--active' : ''}`}
          onClick={() => {
            setPopoverOpen(false);
            setAudioFxOpen((o) => !o);
          }}
          title={`声效与空间音频 · 当前：${audioFxLabel}`}
        >
          <AudioLines size={16} />
        </button>

        <button
          data-lyrics-popover-trigger="true"
          className={`icon-btn ${popoverOpen ? 'icon-btn--active' : ''}`}
          onClick={() => {
            setAudioFxOpen(false);
            setPopoverOpen((o) => !o);
          }}
          title="歌词设置与微调（字体大小 / 逐字特效 / 罗马音 / 换歌词 / 偏移 / 存 LRC）"
        >
          <SlidersHorizontal size={16} />
        </button>

        <button
          className={`icon-btn ${queueOpen ? 'icon-btn--active' : ''}`}
          onClick={() => setQueueOpen((o) => !o)}
          title="播放队列"
        >
          <ListMusic size={17} />
        </button>

        <div
          className="volume-control"
          onMouseEnter={() => setVolumeHover(true)}
          onMouseLeave={() => setVolumeHover(false)}
          onWheel={(e) => {
            e.preventDefault();
            const step = e.deltaY < 0 ? 0.05 : -0.05;
            setVolume(effectiveVolume + step);
          }}
        >
          <button
            className="icon-btn"
            onClick={toggleMute}
            title={isMuted ? '取消静音 (M)' : `静音 (M) · 当前音量 ${volumePct}%`}
          >
            <VolumeIcon size={17} />
          </button>
          <div className="volume-slider-wrap">
            <div
              className={`volume-tooltip ${showVolumeTip ? 'volume-tooltip--visible' : ''}`}
              style={{ left: `${Math.min(92, Math.max(8, volumePct))}%` }}
            >
              {isMuted || volumePct === 0 ? '静音' : `${volumePct}%`}
            </div>
            <input
              type="range"
              className="apple-slider volume-slider"
              min={0}
              max={1}
              step={0.01}
              value={effectiveVolume}
              style={{
                background: `linear-gradient(90deg, rgba(255,255,255,0.9) 0%, var(--accent) ${volumePct}%, rgba(255,255,255,0.18) ${volumePct}%)`,
              }}
              onPointerDown={() => setVolumeDragging(true)}
              onPointerUp={() => setVolumeDragging(false)}
              onPointerCancel={() => setVolumeDragging(false)}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              aria-label="音量"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
