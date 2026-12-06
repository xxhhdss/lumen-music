import {
  Copy,
  Gauge,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

export function TitleBar() {
  const {
    settings,
    searchQuery,
    setSearchQuery,
    isScanning,
    scanProgress,
    enrichment,
    pauseEnrichment,
    resumeEnrichment,
    activeTab,
    setActiveTab,
    displayState,
    toggleFullscreen,
  } = useApp();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    window.lumen.windowIsMaximized().then(setIsMaximized);
    return window.lumen.onWindowMaximizedChange(setIsMaximized);
  }, []);

  const enrichLabel = enrichment.running
    ? enrichment.phase === 'covers'
      ? `补全封面 ${enrichment.coversDone}/${enrichment.coversTotal}`
      : `匹配歌词 ${enrichment.lyricsDone}/${enrichment.lyricsTotal}`
    : null;

  return (
    <header className="titlebar">
      <div className="titlebar__brand">
        <div className="titlebar__logo">
          <img src="./icon.png" alt="Lumen Music" draggable={false} />
        </div>
        <span className="titlebar__name">Lumen Music</span>
        {settings?.performance?.gameMode && (
          <button
            className="titlebar__scan-pill titlebar__scan-pill--btn"
            onClick={() => setActiveTab('settings')}
            title="游戏低占用模式已开启（点击前往设置调整）"
          >
            <Gauge size={11} />
            <span>低占用</span>
          </button>
        )}
        {isScanning ? (
          <span className="titlebar__scan-pill">
            <RefreshCw size={11} className="spin" />
            {scanProgress && scanProgress.total > 0
              ? `扫描 ${scanProgress.current}/${scanProgress.total}`
              : '正在扫描曲库…'}
          </span>
        ) : (
          enrichLabel && (
            <button
              className="titlebar__scan-pill titlebar__scan-pill--btn"
              onClick={() =>
                void (enrichment.paused ? resumeEnrichment() : pauseEnrichment())
              }
              title={
                enrichment.paused
                  ? `已暂停 · 点击继续后台匹配（当前：${enrichment.currentTitle}）`
                  : `正在后台匹配：${enrichment.currentTitle}（点击暂停）`
              }
            >
              {enrichment.paused ? (
                <Play size={10} fill="currentColor" />
              ) : (
                <Sparkles size={11} className="spin" />
              )}
              <span>{enrichment.paused ? `已暂停 · ${enrichLabel}` : enrichLabel}</span>
              {!enrichment.paused && <Pause size={10} style={{ opacity: 0.7 }} />}
            </button>
          )
        )}
      </div>

      <div className="titlebar__center">
        <div className="titlebar__search">
          <Search size={14} className="titlebar__search-icon" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (activeTab === 'lyrics' || activeTab === 'settings') {
                setActiveTab('songs');
              }
            }}
            placeholder="搜索歌曲、歌手或专辑…"
            spellCheck={false}
          />
          {searchQuery && (
            <button
              className="titlebar__search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="清空搜索"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="titlebar__controls">
        <button
          className={`win-btn ${displayState.isFullscreen ? 'win-btn--active' : ''}`}
          onClick={() => void toggleFullscreen()}
          title={displayState.isFullscreen ? '退出全屏 (F11 / Esc)' : '沉浸全屏模式 (F11)'}
        >
          {displayState.isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        <button
          className="win-btn"
          onClick={() => window.lumen.windowMinimize()}
          title="最小化"
        >
          <Minus size={14} />
        </button>
        <button
          className="win-btn"
          onClick={async () => setIsMaximized(await window.lumen.windowMaximize())}
          title={displayState.isFullscreen ? '退出全屏' : isMaximized ? '还原' : '最大化'}
        >
          {isMaximized || displayState.isFullscreen ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          className="win-btn win-btn--close"
          onClick={() => window.lumen.windowClose()}
          title={
            settings?.closeBehavior === 'tray'
              ? '隐藏到右下角系统托盘继续播放（右键托盘图标可退出）'
              : '关闭退出'
          }
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
