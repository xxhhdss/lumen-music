import {
  AudioLines,
  CheckCircle2,
  FolderOpen,
  FolderPlus,
  Gauge,
  Image as ImageIcon,
  Keyboard,
  Layers,
  LogOut,
  Maximize2,
  MessageSquareQuote,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import type {
  AudioFxConfig,
  BackgroundMode,
  CacheStats,
  DesktopLyricsConfig,
  DesktopLyricsStroke,
  FlowingLightStyle,
  MaterialType,
  ModuleKey,
  ModuleMaterialConfig,
  ReverbSpace,
  ShortcutAction,
} from '../types/music';
import {
  AUDIO_FX_PRESETS,
  buildPresetConfig,
  EQ_LABELS,
  getAudioFxPresetLabel,
  REVERB_SPACE_LABELS,
} from '../utils/audioDsp';
import { DESKTOP_LYRICS_COLORS } from '../utils/desktopLyricsPresets';
import { formatBytes } from '../utils/format';
import {
  APPEARANCE_PRESETS,
  GRADIENT_PRESETS,
  MATERIAL_LABELS,
  MODULE_LABELS,
} from '../utils/themePresets';

type SettingsTab =
  | 'folders'
  | 'materials'
  | 'backdrop'
  | 'lyrics'
  | 'audio'
  | 'shortcuts'
  | 'performance';

const SHORTCUT_ITEMS: Array<{ action: ShortcutAction; label: string; desc: string }> = [
  { action: 'playPause', label: '播放 / 暂停', desc: '全局切换当前音乐播放状态' },
  { action: 'prevTrack', label: '上一首', desc: '立即切换到上一首歌曲（随机模式下回溯播放历史）' },
  { action: 'nextTrack', label: '下一首', desc: '切换到下一首歌曲' },
  { action: 'volumeUp', label: '增大音量 (+10%)', desc: '全局提高播放音量' },
  { action: 'volumeDown', label: '减小音量 (-10%)', desc: '全局降低播放音量' },
  { action: 'toggleMute', label: '静音 / 恢复', desc: '一键静音或取消静音' },
  { action: 'toggleWindow', label: '显示 / 隐藏主窗口', desc: '在托盘后台与前台之间快速切换' },
  {
    action: 'toggleDesktopLyrics',
    label: '显示 / 隐藏桌面悬浮歌词',
    desc: '在任意桌面、浏览器或游戏上方一键开关悬浮歌词栏',
  },
  {
    action: 'toggleDesktopLyricsLock',
    label: '锁定 / 解锁悬浮歌词穿透',
    desc: '切换桌面悬浮歌词的鼠标穿透锁定状态，防止误触拖动',
  },
];

function formatAccelerator(acc: string): string {
  if (!acc) return '未设置';
  return acc
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/\bControl\b/g, 'Ctrl')
    .replace(/Left/g, '←')
    .replace(/Right/g, '→')
    .replace(/Up/g, '↑')
    .replace(/Down/g, '↓');
}

function keyEventToAccelerator(e: React.KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  const code = e.code;
  // Ignore modifier-only presses
  if (
    code === 'ControlLeft' ||
    code === 'ControlRight' ||
    code === 'AltLeft' ||
    code === 'AltRight' ||
    code === 'ShiftLeft' ||
    code === 'ShiftRight' ||
    code === 'MetaLeft' ||
    code === 'MetaRight'
  ) {
    return null;
  }

  let mainKey: string | null = null;
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    mainKey = code;
  } else if (code === 'ArrowLeft') {
    mainKey = 'Left';
  } else if (code === 'ArrowRight') {
    mainKey = 'Right';
  } else if (code === 'ArrowUp') {
    mainKey = 'Up';
  } else if (code === 'ArrowDown') {
    mainKey = 'Down';
  } else if (code === 'Space') {
    mainKey = 'Space';
  } else if (/^Key[A-Z]$/.test(code)) {
    mainKey = code.slice(3);
  } else if (/^Digit[0-9]$/.test(code)) {
    mainKey = code.slice(5);
  } else if (code === 'Minus') {
    mainKey = '-';
  } else if (code === 'Equal') {
    mainKey = '=';
  } else if (code === 'BracketLeft') {
    mainKey = '[';
  } else if (code === 'BracketRight') {
    mainKey = ']';
  }

  if (!mainKey) return null;
  // Require a modifier unless it's a Function key F1-F12
  if (mods.length === 0 && !/^F\d+$/.test(mainKey)) return null;
  return [...mods, mainKey].join('+');
}

const ACCENT_SWATCHES = [
  { hex: '#fa2d48', name: 'Apple 绯红' },
  { hex: '#ff375f', name: '樱桃粉' },
  { hex: '#38bdf8', name: '冰川蓝' },
  { hex: '#a855f7', name: '暮光紫' },
  { hex: '#10b981', name: '翡翠绿' },
  { hex: '#f59e0b', name: '琥珀金' },
];

function Switch({ checked, onChange }: { checked: boolean; onChange: (val: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`ios-switch ${checked ? 'ios-switch--on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="ios-switch__knob" />
    </button>
  );
}

export function SettingsView() {
  const {
    settings,
    library,
    isScanning,
    enrichment,
    startEnrichment,
    pauseEnrichment,
    resumeEnrichment,
    updateSettings,
    resetAppearance,
    resetShortcuts,
    addFolder,
    removeFolder,
    toggleFolder,
    toggleFolderRecursive,
    rescanLibrary,
    displayState,
    toggleFullscreen,
    settingsTabTarget,
    clearSettingsTabTarget,
  } = useApp();

  const [tab, setTab] = useState<SettingsTab>('folders');
  const [selectedModule, setSelectedModule] = useState<ModuleKey>('sidebar');
  const [suggested, setSuggested] = useState<
    Array<{ path: string; label: string; exists: boolean }>
  >([]);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);
  const [shortcutStatus, setShortcutStatus] = useState<Record<ShortcutAction, boolean> | null>(
    null
  );
  const [draftUiScale, setDraftUiScale] = useState<number | null>(null);

  useEffect(() => {
    window.lumen.getSuggestedFolders().then(setSuggested);
    window.lumen.getCacheStats().then(setCacheStats);
  }, [library.scannedAt]);

  useEffect(() => {
    if (tab === 'shortcuts' && settings) {
      window.lumen.getShortcutStatus().then(setShortcutStatus);
    }
  }, [tab, settings?.shortcuts]);

  useEffect(() => {
    if (settingsTabTarget) {
      const valid: SettingsTab[] = [
        'folders',
        'materials',
        'backdrop',
        'lyrics',
        'audio',
        'shortcuts',
        'performance',
      ];
      if (valid.includes(settingsTabTarget as SettingsTab)) {
        setTab(settingsTabTarget as SettingsTab);
      }
      clearSettingsTabTarget();
    }
  }, [settingsTabTarget, clearSettingsTabTarget]);

  if (!settings) return null;

  const activeModCfg = settings.materials[selectedModule];

  const updateModuleConfig = (patch: Partial<ModuleMaterialConfig>) => {
    void updateSettings({
      materials: {
        ...settings.materials,
        [selectedModule]: {
          ...activeModCfg,
          ...patch,
        },
      },
    });
  };

  const handlePickBackground = async () => {
    const file = await window.lumen.pickBackgroundImage();
    if (!file) return;
    await updateSettings({
      background: {
        ...settings.background,
        mode: 'custom-image',
        customImagePath: file,
      },
    });
  };

  const handleClearCache = async (kind: 'covers' | 'lyrics' | 'all') => {
    const next = await window.lumen.clearCache(kind);
    setCacheStats(next);
    if (kind === 'covers' || kind === 'all') {
      await rescanLibrary();
    }
  };

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1 className="view-title">外观与设置</h1>
          <p className="view-subtitle">
            所有材质、不透明度、背景图片与流光参数均实时生效并自动保存
          </p>
        </div>
        <button className="btn-glass" onClick={() => void resetAppearance()}>
          <RotateCcw size={14} />
          恢复默认外观
        </button>
      </div>

      <div className="settings-layout">
        {/* Category Tabs */}
        <div className="settings-tabs">
          <button
            className={`pill-tab ${tab === 'folders' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('folders')}
          >
            <FolderOpen size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            音乐文件夹
          </button>
          <button
            className={`pill-tab ${tab === 'materials' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('materials')}
          >
            <Layers size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            模块材质与透明度
          </button>
          <button
            className={`pill-tab ${tab === 'backdrop' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('backdrop')}
          >
            <Sparkles size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            背景图片与流光特效
          </button>
          <button
            className={`pill-tab ${tab === 'lyrics' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('lyrics')}
          >
            <MessageSquareQuote size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            歌词与翻译
          </button>
          <button
            className={`pill-tab ${tab === 'audio' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('audio')}
          >
            <AudioLines size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            声效与均衡器
          </button>
          <button
            className={`pill-tab ${tab === 'shortcuts' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('shortcuts')}
          >
            <Keyboard size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            快捷键与后台托盘
          </button>
          <button
            className={`pill-tab ${tab === 'performance' ? 'pill-tab--active' : ''}`}
            onClick={() => setTab('performance')}
          >
            <Gauge size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            显示缩放与性能
          </button>
        </div>

        {/* TAB 1: Music Folders */}
        {tab === 'folders' && (
          <>
            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>本地音乐文件夹</h3>
                  <p>自动读取选定目录内的 FLAC / MP3 / WAV / M4A / OGG 等标准音频文件</p>
                </div>
                <div className="view-actions">
                  <button className="btn-primary" onClick={() => void addFolder()}>
                    <FolderPlus size={15} />
                    添加文件夹
                  </button>
                  <button
                    className="btn-glass"
                    onClick={() => void rescanLibrary()}
                    disabled={isScanning}
                  >
                    <RefreshCw size={14} className={isScanning ? 'spin' : ''} />
                    立即扫描
                  </button>
                </div>
              </div>

              {settings.folders.length === 0 ? (
                <div className="track-table__empty" style={{ padding: '26px 12px' }}>
                  还没有添加音乐文件夹，点击上方「添加文件夹」即可开始读取歌曲。
                </div>
              ) : (
                <div className="folder-list">
                  {settings.folders.map((folder) => (
                    <div key={folder.path} className="folder-item">
                      <div>
                        <div className="folder-item__path">{folder.path}</div>
                        <div className="folder-item__meta">
                          {folder.enabled
                            ? `已读取 ${library.folderCounts[folder.path] ?? 0} 首可播音频`
                            : '已暂停扫描'}
                          {' · '}
                          {folder.recursive ? '包含子文件夹' : '仅当前目录'}
                        </div>
                      </div>
                      <div className="folder-item__actions">
                        <button
                          className={`chip-btn ${folder.recursive ? 'chip-btn--active' : ''}`}
                          onClick={() => void toggleFolderRecursive(folder.path)}
                          title="是否递归扫描子目录"
                        >
                          子目录
                        </button>
                        <Switch
                          checked={folder.enabled}
                          onChange={() => void toggleFolder(folder.path)}
                        />
                        <button
                          className="row-act-btn"
                          onClick={() => void window.lumen.openInExplorer(folder.path)}
                          title="打开文件夹"
                        >
                          <FolderOpen size={14} />
                        </button>
                        <button
                          className="row-act-btn"
                          onClick={() => void removeFolder(folder.path)}
                          title="移除该目录"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {suggested.filter((s) => s.exists).length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>快捷添加：</span>
                  {suggested
                    .filter((s) => s.exists)
                    .map((s) => (
                      <button
                        key={s.path}
                        className="chip-btn"
                        onClick={() => void addFolder(s.path)}
                      >
                        + {s.label} ({s.path})
                      </button>
                    ))}
                </div>
              )}

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">自动监听文件夹变化</span>
                  <span className="setting-row__desc">
                    向指定文件夹新增、重命名或删除歌曲时，自动刷新曲库
                  </span>
                </div>
                <Switch
                  checked={settings.watchFolders}
                  onChange={(v) => void updateSettings({ watchFolders: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">启动时自动后台匹配全曲库封面与歌词</span>
                  <span className="setting-row__desc">
                    扫描完成后立即在后台分批补全缺失专辑封面（QQ 音乐 / 网易云 / iTunes）并预匹配多源双语歌词，专辑页自动点亮
                  </span>
                </div>
                <Switch
                  checked={settings.autoEnrichOnStartup}
                  onChange={(v) => void updateSettings({ autoEnrichOnStartup: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">自动在线补全缺失封面</span>
                  <span className="setting-row__desc">
                    自动为无内嵌封面的 FLAC/MP3 匹配高清专辑封面并本地持久化缓存
                  </span>
                </div>
                <Switch
                  checked={settings.autoFetchCovers}
                  onChange={(v) => void updateSettings({ autoFetchCovers: v })}
                />
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>全曲库自动补全进度</h3>
                  <p>
                    {enrichment.running
                      ? enrichment.paused
                        ? '后台匹配已暂停'
                        : enrichment.phase === 'covers'
                          ? `正在补全专辑封面：${enrichment.currentTitle}`
                          : `正在预匹配歌词与译文：${enrichment.currentTitle}`
                      : enrichment.phase === 'done'
                        ? '全曲库缺失封面与歌词已检查完毕（均已持久化缓存）'
                        : '点击右侧按钮可随时启动全曲库封面与歌词补全'}
                  </p>
                </div>
                <div className="view-actions">
                  {enrichment.running ? (
                    <button
                      className="btn-glass"
                      onClick={() =>
                        void (enrichment.paused ? resumeEnrichment() : pauseEnrichment())
                      }
                    >
                      {enrichment.paused ? '继续匹配' : '暂停匹配'}
                    </button>
                  ) : (
                    <>
                      <button
                        className="btn-primary"
                        onClick={() => void startEnrichment(false)}
                        disabled={library.tracks.length === 0}
                      >
                        <Sparkles size={14} />
                        补全缺失封面与歌词
                      </button>
                      <button
                        className="btn-glass"
                        onClick={() => void startEnrichment(true)}
                        disabled={library.tracks.length === 0}
                        title="忽略 24 小时未命中记录，重新尝试所有缺失封面的曲目"
                      >
                        强制重试未命中
                      </button>
                    </>
                  )}
                </div>
              </div>

              {(enrichment.coversTotal > 0 || enrichment.lyricsTotal > 0) && (
                <div className="enrich-bars">
                  {enrichment.coversTotal > 0 && (
                    <div className="enrich-bar-row">
                      <div className="enrich-bar-row__meta">
                        <span>专辑封面补全</span>
                        <span>
                          {enrichment.coversDone} / {enrichment.coversTotal}（成功{' '}
                          {enrichment.coversMatched}）
                        </span>
                      </div>
                      <div className="enrich-progress">
                        <div
                          className="enrich-progress__fill"
                          style={{
                            width: `${Math.round(
                              (enrichment.coversDone / Math.max(1, enrichment.coversTotal)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                  {enrichment.lyricsTotal > 0 && (
                    <div className="enrich-bar-row">
                      <div className="enrich-bar-row__meta">
                        <span>四源歌词与译文预匹配</span>
                        <span>
                          {enrichment.lyricsDone} / {enrichment.lyricsTotal}（命中{' '}
                          {enrichment.lyricsMatched}）
                        </span>
                      </div>
                      <div className="enrich-progress">
                        <div
                          className="enrich-progress__fill enrich-progress__fill--lyrics"
                          style={{
                            width: `${Math.round(
                              (enrichment.lyricsDone / Math.max(1, enrichment.lyricsTotal)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>本地缓存管理</h3>
                  <p>
                    封面缓存：{cacheStats?.coverCount ?? 0} 项（
                    {formatBytes(cacheStats?.coverBytes ?? 0)}） · 歌词/翻译缓存：
                    {cacheStats?.lyricsCount ?? 0} 项（{formatBytes(cacheStats?.lyricsBytes ?? 0)}）
                  </p>
                </div>
                <div className="view-actions">
                  <button className="btn-glass" onClick={() => void handleClearCache('lyrics')}>
                    清空歌词缓存
                  </button>
                  <button className="btn-glass" onClick={() => void handleClearCache('covers')}>
                    清空封面缓存
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* TAB 2: Per-Module Materials & Opacity */}
        {tab === 'materials' && (
          <>
            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>一键风格预设</h3>
                  <p>快速切换整体材质组合、透明度与流光氛围</p>
                </div>
                <div className="color-swatches" title="主题强调色">
                  {ACCENT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      className={`color-dot ${settings.accentColor === sw.hex ? 'color-dot--active' : ''}`}
                      style={{ background: sw.hex }}
                      onClick={() => void updateSettings({ accentColor: sw.hex })}
                      title={sw.name}
                    />
                  ))}
                </div>
              </div>

              <div className="preset-grid">
                {APPEARANCE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    className="preset-card"
                    onClick={() =>
                      void updateSettings({
                        ...preset.patch,
                        background: {
                          ...preset.patch.background,
                          // Preserve user's custom image path if already selected
                          customImagePath:
                            settings.background.customImagePath ??
                            preset.patch.background.customImagePath,
                        },
                      })
                    }
                  >
                    <span className="preset-card__name">{preset.name}</span>
                    <span className="preset-card__desc">{preset.desc}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>分模块材质与不透明度微调</h3>
                  <p>选择任意界面模块，独立定制材质（亚克力 / 云母 / 液态玻璃等）与透明参数</p>
                </div>
              </div>

              <div className="module-selector">
                {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((key) => (
                  <button
                    key={key}
                    className={`pill-tab ${selectedModule === key ? 'pill-tab--active' : ''}`}
                    onClick={() => setSelectedModule(key)}
                  >
                    {MODULE_LABELS[key].name}
                  </button>
                ))}
              </div>

              <div className="preset-grid">
                {(Object.keys(MATERIAL_LABELS) as MaterialType[]).map((mat) => (
                  <button
                    key={mat}
                    className={`preset-card ${
                      activeModCfg.material === mat ? 'preset-card--active' : ''
                    }`}
                    onClick={() => updateModuleConfig({ material: mat })}
                  >
                    <span className="preset-card__name">{MATERIAL_LABELS[mat].name}</span>
                    <span className="preset-card__desc">{MATERIAL_LABELS[mat].desc}</span>
                  </button>
                ))}
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">
                    {MODULE_LABELS[selectedModule].name} · 不透明度
                  </span>
                  <span className="setting-row__desc">
                    调低可透出更多背景图片与流光，调高增强文字对比度
                  </span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0}
                    max={1}
                    step={0.02}
                    value={activeModCfg.opacity}
                    onChange={(e) => updateModuleConfig({ opacity: parseFloat(e.target.value) })}
                  />
                  <span className="slider-val">{Math.round(activeModCfg.opacity * 100)}%</span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">毛玻璃模糊半径 (Blur)</span>
                  <span className="setting-row__desc">仅对非纯色材质生效</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0}
                    max={60}
                    step={1}
                    disabled={activeModCfg.material === 'solid'}
                    value={activeModCfg.blur}
                    onChange={(e) => updateModuleConfig({ blur: parseInt(e.target.value, 10) })}
                  />
                  <span className="slider-val">{activeModCfg.blur} px</span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">材质色彩饱和度</span>
                  <span className="setting-row__desc">模拟 Apple / 亚克力通透增艳效果</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={100}
                    max={240}
                    step={5}
                    disabled={activeModCfg.material === 'solid'}
                    value={activeModCfg.saturation}
                    onChange={(e) =>
                      updateModuleConfig({ saturation: parseInt(e.target.value, 10) })
                    }
                  />
                  <span className="slider-val">{activeModCfg.saturation}%</span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">玻璃高光描边</span>
                  <span className="setting-row__desc">控制模块边缘的细微高光轮廓</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0}
                    max={0.45}
                    step={0.02}
                    value={activeModCfg.borderOpacity}
                    onChange={(e) =>
                      updateModuleConfig({ borderOpacity: parseFloat(e.target.value) })
                    }
                  />
                  <span className="slider-val">
                    {Math.round(activeModCfg.borderOpacity * 100)}%
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">表面色泽基调</span>
                  <span className="setting-row__desc">暗色沉稳、随封面染色或轻盈亮雾</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(
                    [
                      ['dark', '深邃暗色'],
                      ['album', '随封面染色'],
                      ['light', '清透亮雾'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      className={`chip-btn ${activeModCfg.tintMode === mode ? 'chip-btn--active' : ''}`}
                      onClick={() => updateModuleConfig({ tintMode: mode })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">Windows 11 原生窗口材质 (DWM)</span>
                  <span className="setting-row__desc">
                    可选启用系统级 Acrylic / Mica 窗口合成（默认由内置渲染保证跨版本一致）
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(
                    [
                      ['none', '关闭'],
                      ['acrylic', '系统亚克力'],
                      ['mica', '系统云母'],
                    ] as const
                  ).map(([wm, label]) => (
                    <button
                      key={wm}
                      className={`chip-btn ${settings.windowMaterial === wm ? 'chip-btn--active' : ''}`}
                      onClick={() => void updateSettings({ windowMaterial: wm })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {/* TAB 3: Background Image & Flowing Light */}
        {tab === 'backdrop' && (
          <>
            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>背景图片与底图模式</h3>
                  <p>支持自定义本地图片（JPG / PNG / WebP / GIF）、自动跟随专辑封面或氛围渐变</p>
                </div>
                <button className="btn-primary" onClick={() => void handlePickBackground()}>
                  <ImageIcon size={15} />
                  选择背景图片
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(
                  [
                    ['album-art', '跟随当前专辑封面'],
                    ['custom-image', '自定义本地图片'],
                    ['gradient-preset', '内置氛围渐变'],
                    ['none', '纯黑底色'],
                  ] as Array<[BackgroundMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    className={`pill-tab ${settings.background.mode === mode ? 'pill-tab--active' : ''}`}
                    onClick={() =>
                      void updateSettings({
                        background: { ...settings.background, mode },
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>

              {settings.background.mode === 'custom-image' && (
                <div className="folder-item">
                  <div>
                    <div className="folder-item__path">
                      {settings.background.customImagePath || '尚未选择背景图片'}
                    </div>
                    <div className="folder-item__meta">
                      支持高分辨率壁纸与动态 GIF，配合下方模糊度与亚克力模块可调出极佳层次
                    </div>
                  </div>
                  <div className="folder-item__actions">
                    <button
                      className={`chip-btn ${settings.background.fit === 'cover' ? 'chip-btn--active' : ''}`}
                      onClick={() =>
                        void updateSettings({
                          background: { ...settings.background, fit: 'cover' },
                        })
                      }
                    >
                      裁切铺满
                    </button>
                    <button
                      className={`chip-btn ${settings.background.fit === 'contain' ? 'chip-btn--active' : ''}`}
                      onClick={() =>
                        void updateSettings({
                          background: { ...settings.background, fit: 'contain' },
                        })
                      }
                    >
                      完整适应
                    </button>
                  </div>
                </div>
              )}

              {settings.background.mode === 'gradient-preset' && (
                <div className="preset-grid">
                  {GRADIENT_PRESETS.map((g) => (
                    <button
                      key={g.id}
                      className={`preset-card ${
                        settings.background.gradientPresetId === g.id ? 'preset-card--active' : ''
                      }`}
                      onClick={() =>
                        void updateSettings({
                          background: { ...settings.background, gradientPresetId: g.id },
                        })
                      }
                    >
                      <div className="gradient-swatch" style={{ background: g.css }} />
                      <span className="preset-card__name">{g.name}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">背景不透明度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.background.opacity}
                    onChange={(e) =>
                      void updateSettings({
                        background: {
                          ...settings.background,
                          opacity: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {Math.round(settings.background.opacity * 100)}%
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">背景模糊度</span>
                  <span className="setting-row__desc">0 px 为清晰原图，调高呈现柔焦氛围</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0}
                    max={60}
                    step={1}
                    value={settings.background.blur}
                    onChange={(e) =>
                      void updateSettings({
                        background: {
                          ...settings.background,
                          blur: parseInt(e.target.value, 10),
                        },
                      })
                    }
                  />
                  <span className="slider-val">{settings.background.blur} px</span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">背景亮度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.2}
                    max={1.2}
                    step={0.02}
                    value={settings.background.brightness}
                    onChange={(e) =>
                      void updateSettings({
                        background: {
                          ...settings.background,
                          brightness: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {Math.round(settings.background.brightness * 100)}%
                  </span>
                </div>
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>动态流光特效</h3>
                  <p>实时提取当前歌曲封面主色，驱动流体光晕、极光丝带与边框流光</p>
                </div>
                <Switch
                  checked={settings.flowingLight.enabled}
                  onChange={(v) =>
                    void updateSettings({
                      flowingLight: { ...settings.flowingLight, enabled: v },
                    })
                  }
                />
              </div>

              <div className="preset-grid">
                {(
                  [
                    ['apple-mesh', '苹果流体光晕', '经典 Apple Music 多层柔性流体渐变'],
                    ['aurora', '极光流光', '斜向流动的绚丽极光色带'],
                    ['prism-halo', '棱镜光环', '优雅旋转的轨道光晕与棱镜色散'],
                    ['off', '关闭背景流光', '仅保留静态背景或边框流光'],
                  ] as Array<[FlowingLightStyle, string, string]>
                ).map(([style, name, desc]) => (
                  <button
                    key={style}
                    className={`preset-card ${
                      settings.flowingLight.style === style ? 'preset-card--active' : ''
                    }`}
                    onClick={() =>
                      void updateSettings({
                        flowingLight: { ...settings.flowingLight, style, enabled: style !== 'off' },
                      })
                    }
                  >
                    <span className="preset-card__name">{name}</span>
                    <span className="preset-card__desc">{desc}</span>
                  </button>
                ))}
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">流光强度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={settings.flowingLight.intensity}
                    onChange={(e) =>
                      void updateSettings({
                        flowingLight: {
                          ...settings.flowingLight,
                          intensity: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {Math.round(settings.flowingLight.intensity * 100)}%
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">流动速度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.2}
                    max={2.4}
                    step={0.1}
                    value={settings.flowingLight.speed}
                    onChange={(e) =>
                      void updateSettings({
                        flowingLight: {
                          ...settings.flowingLight,
                          speed: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">{settings.flowingLight.speed.toFixed(1)}x</span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">音频律动响应</span>
                  <span className="setting-row__desc">
                    使用 Web Audio 实时分析低频与人声能量，让流光随音乐节拍呼吸
                  </span>
                </div>
                <Switch
                  checked={settings.flowingLight.audioReactive}
                  onChange={(v) =>
                    void updateSettings({
                      flowingLight: { ...settings.flowingLight, audioReactive: v },
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">边框流光描边 (Edge Shimmer)</span>
                  <span className="setting-row__desc">
                    在底部播放栏与歌词封面边缘叠加旋转流光高光边
                  </span>
                </div>
                <Switch
                  checked={settings.flowingLight.edgeShimmer}
                  onChange={(v) =>
                    void updateSettings({
                      flowingLight: { ...settings.flowingLight, edgeShimmer: v },
                    })
                  }
                />
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>动态星空特效</h3>
                  <p>在背景层叠加三层景深闪烁星海、十字星芒与偶发流星，透过磨砂/亚克力玻璃呈现深空层次</p>
                </div>
                <Switch
                  checked={settings.starfield?.enabled ?? true}
                  onChange={(v) =>
                    void updateSettings({
                      starfield: { ...settings.starfield, enabled: v },
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">星星密度</span>
                  <span className="setting-row__desc">控制深空星尘与亮星的数量</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    disabled={!settings.starfield?.enabled}
                    value={settings.starfield?.density ?? 1.0}
                    onChange={(e) =>
                      void updateSettings({
                        starfield: {
                          ...settings.starfield,
                          density: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {Math.round((settings.starfield?.density ?? 1.0) * 100)}%
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">星光亮度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    disabled={!settings.starfield?.enabled}
                    value={settings.starfield?.brightness ?? 0.78}
                    onChange={(e) =>
                      void updateSettings({
                        starfield: {
                          ...settings.starfield,
                          brightness: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {Math.round((settings.starfield?.brightness ?? 0.78) * 100)}%
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">漂移与闪烁速度</span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    disabled={!settings.starfield?.enabled}
                    value={settings.starfield?.speed ?? 0.85}
                    onChange={(e) =>
                      void updateSettings({
                        starfield: {
                          ...settings.starfield,
                          speed: parseFloat(e.target.value),
                        },
                      })
                    }
                  />
                  <span className="slider-val">
                    {(settings.starfield?.speed ?? 0.85).toFixed(1)}x
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">偶发流星划过</span>
                  <span className="setting-row__desc">随机出现带渐隐尾迹的流星斜划背景夜空</span>
                </div>
                <Switch
                  checked={settings.starfield?.shootingStars ?? true}
                  onChange={(v) =>
                    void updateSettings({
                      starfield: { ...settings.starfield, shootingStars: v },
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">星芒随音乐律动</span>
                  <span className="setting-row__desc">播放音乐时亮星光晕与十字星芒随节奏轻柔呼吸</span>
                </div>
                <Switch
                  checked={settings.starfield?.audioReactive ?? true}
                  onChange={(v) =>
                    void updateSettings({
                      starfield: { ...settings.starfield, audioReactive: v },
                    })
                  }
                />
              </div>
            </section>
          </>
        )}

        {/* TAB 4: Lyrics */}
        {tab === 'lyrics' &&
          (() => {
            const dl: DesktopLyricsConfig = settings.desktopLyrics ?? {
              enabled: false,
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
            const patchDl = (patch: Partial<DesktopLyricsConfig>) => {
              void updateSettings({ desktopLyrics: { ...dl, ...patch } });
            };

            return (
              <>
                <section className="settings-card surface-module surface-overlay">
                  <div className="settings-card__header">
                    <div>
                      <h3>桌面悬浮歌词栏</h3>
                      <p>
                        独立透明置顶窗口，支持逐字扫过、双语翻译、自由拖放缩放、鼠标穿透锁定，最小化到托盘后依然流畅同步
                      </p>
                    </div>
                    <div className="view-actions">
                      <button
                        className="btn-glass"
                        onClick={() => void window.lumen.resetDesktopLyricsPosition()}
                        title="将悬浮歌词栏恢复到主屏幕底部居中位置"
                      >
                        <RotateCcw size={14} />
                        重置位置
                      </button>
                      <Switch
                        checked={dl.enabled}
                        onChange={(v) => patchDl({ enabled: v })}
                      />
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">锁定位置并开启鼠标穿透</span>
                      <span className="setting-row__desc">
                        开启后点击歌词将直接穿透至下方网页或游戏窗口；悬停顶部“解锁歌词”小标签或按快捷键即可解锁
                      </span>
                    </div>
                    <Switch
                      checked={dl.locked}
                      onChange={(v) => patchDl({ locked: v })}
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">始终置顶显示</span>
                      <span className="setting-row__desc">
                        保持悬浮在普通窗口与无边框应用上方
                      </span>
                    </div>
                    <Switch
                      checked={dl.alwaysOnTop}
                      onChange={(v) => patchDl({ alwaysOnTop: v })}
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">悬浮栏显示模式</span>
                      <span className="setting-row__desc">
                        双行模式优先显示“原句 + 中文译文”，无译文时自动预览下一句
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className={`chip-btn ${dl.layout === 'two-line' ? 'chip-btn--active' : ''}`}
                        onClick={() => patchDl({ layout: 'two-line' })}
                      >
                        双行显示
                      </button>
                      <button
                        className={`chip-btn ${dl.layout === 'single-line' ? 'chip-btn--active' : ''}`}
                        onClick={() => patchDl({ layout: 'single-line' })}
                      >
                        单行精简
                      </button>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">在悬浮栏显示中文译文</span>
                    </div>
                    <Switch
                      checked={dl.showTranslation}
                      onChange={(v) => patchDl({ showTranslation: v })}
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">在悬浮栏显示日文罗马音</span>
                    </div>
                    <Switch
                      checked={dl.showRomaji}
                      onChange={(v) => patchDl({ showRomaji: v })}
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">悬浮歌词字号</span>
                      <span className="setting-row__desc">
                        支持 18px ～ 52px，悬停悬浮栏按住 Ctrl + 滚轮也可即时缩放
                      </span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={18}
                        max={52}
                        step={1}
                        value={dl.fontSize}
                        onChange={(e) => patchDl({ fontSize: parseInt(e.target.value, 10) })}
                      />
                      <span className="slider-val">{dl.fontSize} px</span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">演唱高亮配色</span>
                      <span className="setting-row__desc">
                        默认跟随当前歌曲封面主色提亮，也可固定为高对比纯色
                      </span>
                    </div>
                    <div className="color-swatches">
                      {DESKTOP_LYRICS_COLORS.map((c) => (
                        <button
                          key={c.id}
                          className={`color-dot ${dl.colorPreset === c.id ? 'color-dot--active' : ''}`}
                          style={{ background: c.swatch }}
                          onClick={() => patchDl({ colorPreset: c.id })}
                          title={c.name}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">静默背景透明度</span>
                      <span className="setting-row__desc">
                        0% 为纯文字悬浮（仅悬停时显出玻璃边框与控制条），调高可常驻半透暗色底栏
                      </span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={0}
                        max={0.85}
                        step={0.05}
                        value={dl.backgroundOpacity}
                        onChange={(e) =>
                          patchDl({ backgroundOpacity: parseFloat(e.target.value) })
                        }
                      />
                      <span className="slider-val">
                        {Math.round(dl.backgroundOpacity * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">文字描边与阴影对比度</span>
                      <span className="setting-row__desc">
                        浅色网页或明亮桌面壁纸上建议选择“标准”或“高对比”
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {(
                        [
                          ['subtle', '柔和'],
                          ['medium', '标准'],
                          ['strong', '高对比'],
                        ] as Array<[DesktopLyricsStroke, string]>
                      ).map(([strength, label]) => (
                        <button
                          key={strength}
                          className={`chip-btn ${
                            dl.strokeStrength === strength ? 'chip-btn--active' : ''
                          }`}
                          onClick={() => patchDl({ strokeStrength: strength })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="settings-card surface-module surface-overlay">
            <div className="settings-card__header">
              <div>
                <h3>滚动歌词与翻译设置</h3>
                <p>
                  四源联合检索（网易云音乐 / QQ 音乐 / 酷狗 / LRCLIB），自动校验原曲语种并优先使用人工译文
                </p>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">显示中文翻译</span>
                <span className="setting-row__desc">
                  优先展示人工精校译文，无人工译文时回退自动翻译
                </span>
              </div>
              <Switch
                checked={settings.lyrics.showTranslation}
                onChange={(v) =>
                  void updateSettings({ lyrics: { ...settings.lyrics, showTranslation: v } })
                }
              />
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">显示日文罗马音（发音注音）</span>
                <span className="setting-row__desc">
                  当匹配的歌词包含罗马音（如网易云日文曲库）时，在原句上方显示发音注音
                </span>
              </div>
              <Switch
                checked={settings.lyrics.showRomaji}
                onChange={(v) =>
                  void updateSettings({ lyrics: { ...settings.lyrics, showRomaji: v } })
                }
              />
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">自动在线多源匹配同步歌词</span>
                <span className="setting-row__desc">
                  本地无 .lrc 时自动并行检索网易云、QQ 音乐、酷狗与 LRCLIB 并本地缓存
                </span>
              </div>
              <Switch
                checked={settings.lyrics.autoFetchOnline}
                onChange={(v) =>
                  void updateSettings({ lyrics: { ...settings.lyrics, autoFetchOnline: v } })
                }
              />
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">外语歌词自动翻译为中文</span>
                <span className="setting-row__desc">
                  检测到日语 / 英语 / 韩语歌词且无内置译文时自动翻译并持久化缓存
                </span>
              </div>
              <Switch
                checked={settings.lyrics.autoTranslate}
                onChange={(v) =>
                  void updateSettings({ lyrics: { ...settings.lyrics, autoTranslate: v } })
                }
              />
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">歌词逐字显现效果</span>
                <span className="setting-row__desc">
                  优先使用网易云 YRC / 增强型 LRC 毫秒级真逐字时间轴，普通歌词自动按语种节奏平滑逐字点亮
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    ['sweep', 'Apple 流光逐字扫过'],
                    ['reveal', '逐字清晰浮现'],
                    ['off', '整行高亮'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    className={`chip-btn ${
                      (settings.lyrics.wordByWordMode ?? 'sweep') === mode
                        ? 'chip-btn--active'
                        : ''
                    }`}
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

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">Apple Music 景深虚化</span>
                <span className="setting-row__desc">
                  非当前演唱行按距离渐进模糊，鼠标悬停时清晰显示便于点击跳转
                </span>
              </div>
              <Switch
                checked={settings.lyrics.blurInactive}
                onChange={(v) =>
                  void updateSettings({ lyrics: { ...settings.lyrics, blurInactive: v } })
                }
              />
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">歌词字体大小</span>
                <span className="setting-row__desc">
                  支持 16px ～ 44px 精细调节，也可在底部播放栏右侧「歌词微调」弹窗内随时调整
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={16}
                    max={44}
                    step={1}
                    value={settings.lyrics.fontSize}
                    onChange={(e) =>
                      void updateSettings({
                        lyrics: { ...settings.lyrics, fontSize: parseInt(e.target.value, 10) },
                      })
                    }
                  />
                  <span className="slider-val">{settings.lyrics.fontSize} px</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      [20, '20px 精致'],
                      [26, '26px 舒适'],
                      [30, '30px 标准'],
                      [36, '36px 大号'],
                    ] as const
                  ).map(([sz, label]) => (
                    <button
                      key={sz}
                      className={`chip-btn ${settings.lyrics.fontSize === sz ? 'chip-btn--active' : ''}`}
                      onClick={() =>
                        void updateSettings({
                          lyrics: { ...settings.lyrics, fontSize: sz },
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">全局歌词时间同步补偿</span>
                <span className="setting-row__desc">
                  已自动扣除声卡输出延迟；若蓝牙耳机或特定设备仍有固定 0.几秒偏差，可在此一次性校准（正值提前，负值延后）
                </span>
              </div>
              <div className="slider-control">
                <input
                  type="range"
                  className="apple-slider"
                  min={-1000}
                  max={1000}
                  step={50}
                  value={settings.lyrics.globalOffsetMs ?? 0}
                  onChange={(e) =>
                    void updateSettings({
                      lyrics: {
                        ...settings.lyrics,
                        globalOffsetMs: parseInt(e.target.value, 10),
                      },
                    })
                  }
                />
                <span className="slider-val" style={{ minWidth: 58 }}>
                  {(settings.lyrics.globalOffsetMs ?? 0) > 0 ? '+' : ''}
                  {((settings.lyrics.globalOffsetMs ?? 0) / 1000).toFixed(2)}s
                </span>
              </div>
            </div>

            <div className="setting-row">
              <div className="setting-row__info">
                <span className="setting-row__label">歌词排版对齐</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className={`chip-btn ${settings.lyrics.align === 'left' ? 'chip-btn--active' : ''}`}
                  onClick={() =>
                    void updateSettings({ lyrics: { ...settings.lyrics, align: 'left' } })
                  }
                >
                  左对齐（Apple 经典）
                </button>
                <button
                  className={`chip-btn ${settings.lyrics.align === 'center' ? 'chip-btn--active' : ''}`}
                  onClick={() =>
                    void updateSettings({ lyrics: { ...settings.lyrics, align: 'center' } })
                  }
                >
                  居中舞台
                </button>
              </div>
            </div>
          </section>
              </>
            );
          })()}

        {/* TAB 4.5: Audio FX & 10-Band Equalizer */}
        {tab === 'audio' &&
          (() => {
            const fx: AudioFxConfig = settings.audioFx ?? buildPresetConfig('off');
            const fxActive = fx.enabled && fx.preset !== 'off';
            const eqBands =
              fx.eqBands?.length === 10 ? fx.eqBands : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

            const patchFx = (patch: Partial<AudioFxConfig>, markCustom = true) => {
              void updateSettings({
                audioFx: {
                  ...fx,
                  ...patch,
                  enabled: patch.enabled ?? true,
                  preset: markCustom ? 'custom' : (patch.preset ?? fx.preset),
                },
              });
            };

            return (
              <>
                <section className="settings-card surface-module surface-overlay">
                  <div className="settings-card__header">
                    <div>
                      <h3>空间音频与声效预设</h3>
                      <p>
                        当前：{getAudioFxPresetLabel(fx)} · 基于 Web Audio 实时 DSP（Mid/Side
                        声场拓宽 + 卷积空间混响 + 3D 音频线程环绕 + 防破音限幅）
                      </p>
                    </div>
                    <div className="view-actions">
                      <Switch
                        checked={fxActive}
                        onChange={(v) => {
                          if (!v) {
                            void updateSettings({ audioFx: { ...fx, enabled: false } });
                          } else if (fx.preset === 'off') {
                            void updateSettings({ audioFx: buildPresetConfig('dolby') });
                          } else {
                            void updateSettings({ audioFx: { ...fx, enabled: true } });
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div className="preset-grid">
                    {AUDIO_FX_PRESETS.map((p) => {
                      const selected =
                        p.id === 'off' ? !fxActive : fxActive && fx.preset === p.id;
                      return (
                        <button
                          key={p.id}
                          className={`preset-card ${selected ? 'preset-card--active' : ''}`}
                          onClick={() => void updateSettings({ audioFx: buildPresetConfig(p.id) })}
                        >
                          <span className="preset-card__name">
                            {p.name}{' '}
                            <span
                              style={{
                                fontSize: 10.5,
                                opacity: 0.72,
                                fontWeight: 500,
                                marginLeft: 4,
                              }}
                            >
                              · {p.badge}
                            </span>
                          </span>
                          <span className="preset-card__desc">{p.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="settings-card surface-module surface-overlay">
                  <div className="settings-card__header">
                    <div>
                      <h3>环绕声场与声学空间微调</h3>
                      <p>采用中侧分离（Mid/Side）高通声场矩阵，扩宽立体声的同时保证人声居中清晰、低频不发虚</p>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">立体声场宽度（环绕度）</span>
                      <span className="setting-row__desc">
                        100% 为原始声场，调高至 140%～180% 可获得宽阔的杜比 / 360° 环绕包围感
                      </span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={0}
                        max={1.85}
                        step={0.05}
                        value={fxActive ? fx.spatialWidth : 1.0}
                        onChange={(e) => patchFx({ spatialWidth: parseFloat(e.target.value) })}
                      />
                      <span className="slider-val">
                        {Math.round((fxActive ? fx.spatialWidth : 1.0) * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">声学空间类型（卷积混响）</span>
                      <span className="setting-row__desc">
                        实时合成左右去相关立体声脉冲响应，还原不同场馆的真实早期反射
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(Object.keys(REVERB_SPACE_LABELS) as ReverbSpace[]).map((sp) => (
                        <button
                          key={sp}
                          className={`chip-btn ${fx.reverbSpace === sp ? 'chip-btn--active' : ''}`}
                          onClick={() =>
                            patchFx({
                              reverbSpace: sp,
                              reverbMix: fx.reverbMix < 0.06 ? 0.2 : fx.reverbMix,
                            })
                          }
                          title={REVERB_SPACE_LABELS[sp].desc}
                        >
                          {REVERB_SPACE_LABELS[sp].name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">空间混响湿度</span>
                      <span className="setting-row__desc">控制空间反射与混响尾音占比（推荐 12%～35%）</span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={0}
                        max={0.65}
                        step={0.02}
                        value={fxActive ? fx.reverbMix : 0}
                        onChange={(e) => patchFx({ reverbMix: parseFloat(e.target.value) })}
                      />
                      <span className="slider-val">
                        {Math.round((fxActive ? fx.reverbMix : 0) * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">超重低音增强 (Bass Shelf)</span>
                      <span className="setting-row__desc">增强 88Hz 以下低频下潜与鼓点弹性</span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={-6}
                        max={10}
                        step={0.5}
                        value={fxActive ? fx.bassBoost : 0}
                        onChange={(e) => patchFx({ bassBoost: parseFloat(e.target.value) })}
                      />
                      <span className="slider-val">
                        {(fxActive ? fx.bassBoost : 0) > 0 ? '+' : ''}
                        {(fxActive ? fx.bassBoost : 0).toFixed(1)} dB
                      </span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">人声清晰度 (Vocal Presence)</span>
                      <span className="setting-row__desc">强化 2.8kHz 人声临场感与通透咬字</span>
                    </div>
                    <div className="slider-control">
                      <input
                        type="range"
                        className="apple-slider"
                        min={-4}
                        max={8}
                        step={0.5}
                        value={fxActive ? fx.vocalClarity : 0}
                        onChange={(e) => patchFx({ vocalClarity: parseFloat(e.target.value) })}
                      />
                      <span className="slider-val">
                        {(fxActive ? fx.vocalClarity : 0) > 0 ? '+' : ''}
                        {(fxActive ? fx.vocalClarity : 0).toFixed(1)} dB
                      </span>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">3D 流动环绕（8D 环耳漫游）</span>
                      <span className="setting-row__desc">
                        由音频底层线程驱动声源轻柔环绕移动（0 CPU 占用，隐藏托盘也可持续工作）
                      </span>
                    </div>
                    <Switch
                      checked={fxActive && fx.orbit3d}
                      onChange={(v) => patchFx({ orbit3d: v })}
                    />
                  </div>

                  {fxActive && fx.orbit3d && (
                    <div className="setting-row">
                      <div className="setting-row__info">
                        <span className="setting-row__label">3D 环绕转速</span>
                        <span className="setting-row__desc">数值越小环绕越舒缓，推荐 0.12～0.18 Hz</span>
                      </div>
                      <div className="slider-control">
                        <input
                          type="range"
                          className="apple-slider"
                          min={0.06}
                          max={0.4}
                          step={0.02}
                          value={fx.orbitSpeed}
                          onChange={(e) => patchFx({ orbitSpeed: parseFloat(e.target.value) })}
                        />
                        <span className="slider-val">{fx.orbitSpeed.toFixed(2)} Hz</span>
                      </div>
                    </div>
                  )}

                  <div className="setting-row">
                    <div className="setting-row__info">
                      <span className="setting-row__label">智能动态限幅（防爆音护耳）</span>
                      <span className="setting-row__desc">
                        在增强低音、EQ 或环绕声时自动压制削波破音，并保持影院级饱满响度
                      </span>
                    </div>
                    <Switch
                      checked={fx.limiter}
                      onChange={(v) => patchFx({ limiter: v }, false)}
                    />
                  </div>
                </section>

                <section className="settings-card surface-module surface-overlay">
                  <div className="settings-card__header">
                    <div>
                      <h3>10 段专业图示均衡器 (EQ)</h3>
                      <p>32Hz ～ 16kHz 独立增益微调（±12 dB），实时平滑响应无爆音</p>
                    </div>
                    <button
                      className="btn-glass"
                      onClick={() => patchFx({ eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] })}
                    >
                      <RotateCcw size={13} />
                      EQ 归零拉平
                    </button>
                  </div>

                  <div className="eq-grid">
                    {EQ_LABELS.map((label, idx) => {
                      const val = fxActive ? (eqBands[idx] ?? 0) : 0;
                      return (
                        <div key={label} className="eq-band">
                          <span className="eq-band__db">
                            {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                          </span>
                          <div className="eq-band__track">
                            <input
                              type="range"
                              className="eq-slider"
                              min={-12}
                              max={12}
                              step={0.5}
                              value={val}
                              onChange={(e) => {
                                const nextBands = [...eqBands];
                                nextBands[idx] = parseFloat(e.target.value);
                                patchFx({ eqBands: nextBands });
                              }}
                              aria-label={`${label}Hz 增益`}
                            />
                          </div>
                          <span className="eq-band__freq">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            );
          })()}

        {/* TAB 5: Global Shortcuts & System Tray */}
        {tab === 'shortcuts' && (
          <>
            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>关闭窗口与系统托盘</h3>
                  <p>像 QQ 音乐一样，点击右上角 × 可隐藏到右下角托盘继续后台播放并自动省电</p>
                </div>
                <button
                  className="btn-glass"
                  onClick={() => void window.lumen.quitApp()}
                  title="彻底关闭并退出 Lumen Music"
                >
                  <LogOut size={14} />
                  彻底退出程序
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">点击主窗口右上角「×」时</span>
                  <span className="setting-row__desc">
                    隐藏到托盘后，点击托盘图标恢复主窗口，右键托盘图标可切歌、调音量或彻底退出
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`chip-btn ${
                      settings.closeBehavior === 'tray' ? 'chip-btn--active' : ''
                    }`}
                    onClick={() => void updateSettings({ closeBehavior: 'tray' })}
                  >
                    最小化到系统托盘（推荐）
                  </button>
                  <button
                    className={`chip-btn ${
                      settings.closeBehavior === 'quit' ? 'chip-btn--active' : ''
                    }`}
                    onClick={() => void updateSettings({ closeBehavior: 'quit' })}
                  >
                    直接退出软件
                  </button>
                </div>
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>全局快捷键（后台/切换软件时也生效）</h3>
                  <p>
                    同时自动支持键盘硬件多媒体键；点击右侧按键框后直接按下新的组合键即可自定义
                  </p>
                </div>
                <div className="view-actions">
                  <button
                    className="btn-glass"
                    onClick={async () => {
                      await resetShortcuts();
                      setRecordingAction(null);
                      setShortcutStatus(await window.lumen.getShortcutStatus());
                    }}
                  >
                    <RotateCcw size={13} />
                    恢复默认
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">启用全局快捷键</span>
                  <span className="setting-row__desc">
                    开启后即使最小化到托盘或在游戏/浏览器中也能随时切歌、暂停和调音量
                  </span>
                </div>
                <Switch
                  checked={settings.shortcuts.globalEnabled}
                  onChange={async (v) => {
                    await updateSettings({
                      shortcuts: { ...settings.shortcuts, globalEnabled: v },
                    });
                    setShortcutStatus(await window.lumen.getShortcutStatus());
                  }}
                />
              </div>

              <div className="shortcut-list">
                {SHORTCUT_ITEMS.map((item) => {
                  const isRecording = recordingAction === item.action;
                  const acc = settings.shortcuts.keys[item.action] || '';
                  const isOk = shortcutStatus ? shortcutStatus[item.action] : true;
                  const showConflict = settings.shortcuts.globalEnabled && Boolean(acc) && !isOk;

                  return (
                    <div key={item.action} className="shortcut-row">
                      <div className="setting-row__info">
                        <span className="setting-row__label">{item.label}</span>
                        <span className="setting-row__desc">{item.desc}</span>
                      </div>

                      <div className="shortcut-row__controls">
                        {settings.shortcuts.globalEnabled && acc && (
                          <span
                            className={`shortcut-state ${
                              showConflict ? 'shortcut-state--warn' : 'shortcut-state--ok'
                            }`}
                            title={
                              showConflict
                                ? '该组合键已被其他软件占用，点击右侧按键框重新录制'
                                : '全局快捷键已注册生效'
                            }
                          >
                            {showConflict ? (
                              <>
                                <TriangleAlert size={12} /> 已冲突
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={12} /> 已生效
                              </>
                            )}
                          </span>
                        )}

                        <button
                          type="button"
                          data-shortcut-recorder="true"
                          className={`shortcut-keycap ${
                            isRecording ? 'shortcut-keycap--recording' : ''
                          }`}
                          disabled={!settings.shortcuts.globalEnabled}
                          onClick={() => setRecordingAction(isRecording ? null : item.action)}
                          onBlur={() => {
                            if (isRecording) setRecordingAction(null);
                          }}
                          onKeyDown={async (e) => {
                            if (!isRecording) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (e.key === 'Escape') {
                              setRecordingAction(null);
                              return;
                            }
                            if (e.key === 'Backspace' || e.key === 'Delete') {
                              await updateSettings({
                                shortcuts: {
                                  ...settings.shortcuts,
                                  keys: { ...settings.shortcuts.keys, [item.action]: '' },
                                },
                              });
                              setRecordingAction(null);
                              setShortcutStatus(await window.lumen.getShortcutStatus());
                              return;
                            }
                            const nextAcc = keyEventToAccelerator(e);
                            if (nextAcc) {
                              await updateSettings({
                                shortcuts: {
                                  ...settings.shortcuts,
                                  keys: { ...settings.shortcuts.keys, [item.action]: nextAcc },
                                },
                              });
                              setRecordingAction(null);
                              setShortcutStatus(await window.lumen.getShortcutStatus());
                            }
                          }}
                        >
                          {isRecording ? '请按下组合键… (Esc取消)' : formatAccelerator(acc)}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>应用内快捷操作</h3>
                  <p>当 Lumen Music 窗口位于前台时可直接使用</p>
                </div>
              </div>
              <div className="preset-grid">
                {[
                  ['Space', '播放 / 暂停'],
                  ['Ctrl + ← / →', '上一首 / 下一首'],
                  ['← / →', '快退 / 快进 5 秒'],
                  ['↑ / ↓', '音量增大 / 减小'],
                  ['M', '一键静音'],
                  ['L', '打开沉浸歌词舞台'],
                  ['F11', '切换沉浸全屏模式'],
                  ['Ctrl + +/-/0', '放大 / 缩小 / 重置全局缩放'],
                  ['点击任意歌词行', '精确跳转到该句时间'],
                ].map(([k, v]) => (
                  <div key={k} className="preset-card">
                    <span className="preset-card__name">{k}</span>
                    <span className="preset-card__desc">{v}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* TAB 6: Display Scaling & Performance */}
        {tab === 'performance' && (
          <>
            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>全局缩放与全屏适配</h3>
                  <p>
                    当前实际缩放：{Math.round(displayState.effectiveZoom * 100)}%
                    {displayState.autoBoost > 1.01
                      ? `（全局 ${Math.round((settings.display?.uiScale ?? 1) * 100)}% × ${
                          displayState.isFullscreen ? '全屏' : '最大化'
                        }自适应 ${Math.round(displayState.autoBoost * 100)}%）`
                      : '（支持随时按 Ctrl + +/- 缩放、Ctrl + 0 重置）'}
                  </p>
                </div>
                <div className="view-actions">
                  <button
                    className="btn-glass"
                    onClick={() => void toggleFullscreen()}
                    title="快捷键 F11"
                  >
                    {displayState.isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    {displayState.isFullscreen ? '退出全屏' : '进入全屏'}
                  </button>
                  <button
                    className="btn-glass"
                    onClick={() => {
                      setDraftUiScale(null);
                      void updateSettings({
                        display: {
                          ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                          uiScale: 1.0,
                        },
                      });
                    }}
                  >
                    <RotateCcw size={13} />
                    重置 100%
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">全局界面缩放</span>
                  <span className="setting-row__desc">
                    拖动滑块预览比例，松手后应用矢量缩放（防止拖动过程中界面位移）
                  </span>
                </div>
                <div className="slider-control">
                  <input
                    type="range"
                    className="apple-slider"
                    min={0.75}
                    max={1.5}
                    step={0.05}
                    value={draftUiScale ?? settings.display?.uiScale ?? 1.0}
                    onChange={(e) => setDraftUiScale(parseFloat(e.target.value))}
                    onPointerUp={() => {
                      if (draftUiScale === null) return;
                      const nextScale = draftUiScale;
                      setDraftUiScale(null);
                      if (Math.abs(nextScale - (settings.display?.uiScale ?? 1.0)) > 0.001) {
                        void updateSettings({
                          display: {
                            ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                            uiScale: nextScale,
                          },
                        });
                      }
                    }}
                    onTouchEnd={() => {
                      if (draftUiScale === null) return;
                      const nextScale = draftUiScale;
                      setDraftUiScale(null);
                      if (Math.abs(nextScale - (settings.display?.uiScale ?? 1.0)) > 0.001) {
                        void updateSettings({
                          display: {
                            ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                            uiScale: nextScale,
                          },
                        });
                      }
                    }}
                    onKeyUp={() => {
                      if (draftUiScale === null) return;
                      const nextScale = draftUiScale;
                      setDraftUiScale(null);
                      if (Math.abs(nextScale - (settings.display?.uiScale ?? 1.0)) > 0.001) {
                        void updateSettings({
                          display: {
                            ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                            uiScale: nextScale,
                          },
                        });
                      }
                    }}
                    onBlur={() => {
                      if (draftUiScale === null) return;
                      const nextScale = draftUiScale;
                      setDraftUiScale(null);
                      if (Math.abs(nextScale - (settings.display?.uiScale ?? 1.0)) > 0.001) {
                        void updateSettings({
                          display: {
                            ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                            uiScale: nextScale,
                          },
                        });
                      }
                    }}
                  />
                  <span className="slider-val" style={{ minWidth: draftUiScale !== null ? 88 : 48 }}>
                    {Math.round((draftUiScale ?? settings.display?.uiScale ?? 1.0) * 100)}%
                    {draftUiScale !== null &&
                      Math.abs(draftUiScale - (settings.display?.uiScale ?? 1.0)) > 0.001 && (
                        <span style={{ fontSize: 10, opacity: 0.72, marginLeft: 4 }}>松手生效</span>
                      )}
                  </span>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">常用缩放档位</span>
                  <span className="setting-row__desc">一键切换，也可按 Ctrl + / Ctrl - 随时微调</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[0.85, 1.0, 1.15, 1.25, 1.4, 1.5].map((scale) => {
                    const active =
                      Math.abs((draftUiScale ?? settings.display?.uiScale ?? 1.0) - scale) < 0.01;
                    return (
                      <button
                        key={scale}
                        className={`chip-btn ${active ? 'chip-btn--active' : ''}`}
                        onClick={() => {
                          setDraftUiScale(null);
                          void updateSettings({
                            display: {
                              ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                              uiScale: scale,
                            },
                          });
                        }}
                      >
                        {Math.round(scale * 100)}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">全屏 / 最大化时自动等比放大适配（推荐）</span>
                  <span className="setting-row__desc">
                    进入全屏（F11）或最大化窗口时，按屏幕分辨率自动同步放大所有模块与字体，消除大屏空旷感；还原窗口后自动恢复
                  </span>
                </div>
                <Switch
                  checked={settings.display?.autoScaleOnFullscreen ?? true}
                  onChange={(v) =>
                    void updateSettings({
                      display: {
                        ...(settings.display ?? { uiScale: 1, autoScaleOnFullscreen: true }),
                        autoScaleOnFullscreen: v,
                      },
                    })
                  }
                />
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>失焦自动休眠（防玩游戏卡顿）</h3>
                  <p>
                    切到游戏或其他软件时自动冻结动态背景与 CSS 动画，避免抢占显卡与打断 Windows DWM / VRR 游戏帧同步
                  </p>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">窗口失焦时自动休眠特效（推荐）</span>
                  <span className="setting-row__desc">
                    鼠标切到游戏或其他窗口后立即静止流光、星空与旋转边框（保留当前静态画面），GPU 与 DWM 提交降至接近 0；切回软件瞬间恢复
                  </span>
                </div>
                <Switch
                  checked={settings.performance?.autoSleepOnBlur ?? true}
                  onChange={(v) =>
                    void updateSettings({
                      performance: { ...settings.performance, autoSleepOnBlur: v },
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">失焦时保留歌词滚动（副屏看词用）</span>
                  <span className="setting-row__desc">
                    适合双屏把歌词舞台放在副屏边玩游戏边看歌词；动态背景仍保持冻结，仅以低频轻量更新歌词。单屏玩游戏建议关闭
                  </span>
                </div>
                <Switch
                  checked={settings.performance?.keepLyricsOnBlur ?? false}
                  onChange={(v) =>
                    void updateSettings({
                      performance: { ...settings.performance, keepLyricsOnBlur: v },
                    })
                  }
                />
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>前台渲染与低占用模式</h3>
                  <p>限制动态画布刷新率与毛玻璃重算开销，高刷显示器（144Hz～240Hz）下效果尤为显著</p>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">游戏低占用模式（常驻轻量化）</span>
                  <span className="setting-row__desc">
                    开启后即使前台也关闭主面板实时毛玻璃、亚克力噪点、流光描边与歌词景深模糊，并将画布锁定至 24 FPS
                  </span>
                </div>
                <Switch
                  checked={settings.performance?.gameMode ?? false}
                  onChange={(v) =>
                    void updateSettings({
                      performance: { ...settings.performance, gameMode: v },
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-row__info">
                  <span className="setting-row__label">流光与星空帧率上限</span>
                  <span className="setting-row__desc">
                    柔和背景在 30 FPS 下肉眼已足够顺滑，相比高刷满帧可降低 75%～85% 显卡开销
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(
                    [
                      [24, '24 FPS（极省电）'],
                      [30, '30 FPS（均衡推荐）'],
                      [60, '60 FPS（高帧率）'],
                    ] as const
                  ).map(([fps, label]) => (
                    <button
                      key={fps}
                      className={`chip-btn ${
                        (settings.performance?.canvasFpsLimit ?? 30) === fps
                          ? 'chip-btn--active'
                          : ''
                      }`}
                      onClick={() =>
                        void updateSettings({
                          performance: { ...settings.performance, canvasFpsLimit: fps },
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="settings-card surface-module surface-overlay">
              <div className="settings-card__header">
                <div>
                  <h3>内置架构级优化说明</h3>
                  <p>以下优化已默认长期生效，无需手动配置</p>
                </div>
              </div>
              <div className="preset-grid">
                {[
                  ['进度条与曲库隔离', '播放时曲库列表（数百首歌）0 次无效重渲染，彻底消除 CPU/GC 卡顿'],
                  ['星芒贴图预渲染', '星空光晕采用离屏贴图缓存 + 自适应像素密度，大幅降低绘制开销'],
                  ['纯色 / 低占用零重算', '模糊半径为 0 时直接关闭 Chromium 毛玻璃回读通道，释放显存带宽'],
                  ['托盘极速挂起', '点右上角 × 藏入系统托盘后所有画布与定时轮询完全休眠，配合全局快捷键畅玩游戏'],
                ].map(([k, v]) => (
                  <div key={k} className="preset-card">
                    <span className="preset-card__name">{k}</span>
                    <span className="preset-card__desc">{v}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
