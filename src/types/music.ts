export type MaterialType = 'acrylic' | 'mica' | 'liquid-glass' | 'frosted' | 'solid';

export type ModuleKey = 'sidebar' | 'content' | 'playerBar' | 'lyricsPanel' | 'overlay';

export type FlowingLightStyle = 'apple-mesh' | 'aurora' | 'prism-halo' | 'off';

export type BackgroundMode = 'album-art' | 'custom-image' | 'gradient-preset' | 'none';

export type RepeatMode = 'off' | 'all' | 'one';

export type NavTab = 'songs' | 'albums' | 'artists' | 'playlists' | 'lyrics' | 'settings';

export type CloseBehavior = 'tray' | 'quit';

export type ShortcutAction =
  | 'playPause'
  | 'prevTrack'
  | 'nextTrack'
  | 'volumeUp'
  | 'volumeDown'
  | 'toggleMute'
  | 'toggleWindow'
  | 'toggleDesktopLyrics'
  | 'toggleDesktopLyricsLock';

export interface ShortcutsConfig {
  globalEnabled: boolean;
  keys: Record<ShortcutAction, string>;
}

export interface PlaybackTrayState {
  title?: string;
  artist?: string;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
}

export type LyricSource =
  | 'local-lrc'
  | 'embedded'
  | 'netease'
  | 'qq'
  | 'kugou'
  | 'lrclib'
  | 'cache'
  | 'none';

export type LyricLanguage = 'ja' | 'zh' | 'en' | 'ko' | 'romaji' | 'other';

export interface ModuleMaterialConfig {
  material: MaterialType;
  opacity: number; // 0 to 1
  blur: number; // 0 to 60 px
  saturation: number; // 100 to 240 %
  borderOpacity: number; // 0 to 1
  tintMode: 'dark' | 'album' | 'light';
}

export interface FlowingLightConfig {
  enabled: boolean;
  style: FlowingLightStyle;
  intensity: number; // 0 to 1
  speed: number; // 0.2 to 2.5
  audioReactive: boolean;
  edgeShimmer: boolean; // flowing border highlight on active surfaces
}

export interface StarfieldConfig {
  enabled: boolean;
  density: number; // 0.2 to 2.0
  brightness: number; // 0.2 to 1.0
  speed: number; // 0.2 to 2.0
  shootingStars: boolean;
  audioReactive: boolean;
}

export interface BackgroundConfig {
  mode: BackgroundMode;
  customImagePath: string | null;
  gradientPresetId: string;
  opacity: number; // 0 to 1
  blur: number; // 0 to 60 px
  brightness: number; // 0.2 to 1.2
  fit: 'cover' | 'contain';
}

export interface FolderEntry {
  path: string;
  enabled: boolean;
  recursive: boolean;
  addedAt: number;
}

export type WordByWordMode = 'sweep' | 'reveal' | 'off';

export interface LyricsConfig {
  showTranslation: boolean;
  showRomaji: boolean;
  autoFetchOnline: boolean;
  autoTranslate: boolean;
  wordByWordMode: WordByWordMode;
  fontSize: number; // 16 to 44 px
  blurInactive: boolean;
  align: 'left' | 'center';
  globalOffsetMs: number; // -1500 to +1500 ms global sync calibration across all tracks
}

export type DesktopLyricsColorPreset =
  | 'album'
  | 'white'
  | 'rose'
  | 'cyan'
  | 'gold'
  | 'emerald';

export type DesktopLyricsLayout = 'two-line' | 'single-line';

export type DesktopLyricsStroke = 'subtle' | 'medium' | 'strong';

export interface DesktopLyricsBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopLyricsConfig {
  enabled: boolean;
  locked: boolean;
  alwaysOnTop: boolean;
  layout: DesktopLyricsLayout;
  showTranslation: boolean;
  showRomaji: boolean;
  fontSize: number; // 18 to 52 px
  colorPreset: DesktopLyricsColorPreset;
  backgroundOpacity: number; // 0 to 0.85
  strokeStrength: DesktopLyricsStroke;
  bounds: DesktopLyricsBounds | null;
}

export interface DesktopLyricsTrackInfo {
  id: string;
  title: string;
  artist: string;
  duration: number;
}

export interface DesktopLyricsSyncPayload {
  track: DesktopLyricsTrackInfo | null;
  lyrics: TrackLyrics | null;
  isPlaying: boolean;
  anchorTimeSec: number;
  anchorWallMs: number;
  wordByWordMode: WordByWordMode;
  globalOffsetMs: number;
  accentColor: string;
  palettePrimary: [number, number, number];
}

export interface DesktopLyricsClockPayload {
  isPlaying: boolean;
  anchorTimeSec: number;
  anchorWallMs: number;
}

export type DesktopLyricsAction =
  | 'playPause'
  | 'prevTrack'
  | 'nextTrack'
  | 'showMainWindow'
  | 'close'
  | 'toggleLock'
  | 'openSettings';

export type DesktopLyricsResizeEdge =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'bottom-left'
  | 'bottom-right';

export interface PerformanceConfig {
  autoSleepOnBlur: boolean; // pause animated canvases, CSS loops & polling when window loses focus (e.g. gaming)
  keepLyricsOnBlur: boolean; // keep lightweight lyrics scrolling while unfocused (for second-monitor lyrics)
  gameMode: boolean; // persistent low-GPU mode even while focused (reduced blur, no noise/shimmer, lower FPS)
  canvasFpsLimit: 24 | 30 | 60; // cap background FlowingLight & Starfield FPS
}

export type AudioFxPresetId =
  | 'off'
  | 'dolby'
  | 'surround'
  | 'orbit3d'
  | 'hall'
  | 'bass'
  | 'vocal'
  | 'hifi'
  | 'cosmos'
  | 'custom';

export type ReverbSpace = 'studio' | 'hall' | 'club' | 'dome';

export interface AudioFxConfig {
  enabled: boolean;
  preset: AudioFxPresetId;
  spatialWidth: number; // 0.0 (mono) to 1.85 (wide surround), 1.0 = natural
  reverbMix: number; // 0.0 to 0.65
  reverbSpace: ReverbSpace;
  bassBoost: number; // -6 to +10 dB
  vocalClarity: number; // -4 to +8 dB
  orbit3d: boolean; // smooth 360° audio-thread panner rotation
  orbitSpeed: number; // 0.06 to 0.45 Hz
  limiter: boolean; // soft dynamics limiter / loudness protection
  eqBands: number[]; // 10-band EQ gain (-12 to +12 dB) at 32..16k Hz
}

export interface DisplayConfig {
  uiScale: number; // Global user zoom factor: 0.75 to 1.50 (default 1.0 = 100%)
  autoScaleOnFullscreen: boolean; // Proportionally enlarge all panels & text in Fullscreen / Maximized mode
}

export interface WindowDisplayState {
  isMaximized: boolean;
  isFullscreen: boolean;
  effectiveZoom: number;
  autoBoost: number;
}

export interface AppSettings {
  folders: FolderEntry[];
  watchFolders: boolean;
  autoFetchCovers: boolean;
  autoEnrichOnStartup: boolean;
  closeBehavior: CloseBehavior;
  shortcuts: ShortcutsConfig;
  performance: PerformanceConfig;
  display: DisplayConfig;
  audioFx: AudioFxConfig;
  windowMaterial: 'none' | 'acrylic' | 'mica';
  accentColor: string;
  materials: Record<ModuleKey, ModuleMaterialConfig>;
  flowingLight: FlowingLightConfig;
  starfield: StarfieldConfig;
  background: BackgroundConfig;
  lyrics: LyricsConfig;
  desktopLyrics: DesktopLyricsConfig;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  lastPlayedTrackId: string | null;
  lastQueueTrackIds: string[];
  lastQueueIndex: number;
}

export interface Track {
  id: string;
  filePath: string;
  fileName: string;
  folderPath: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  albumArtist: string;
  year?: number;
  trackNo?: number;
  duration: number; // seconds
  format: string; // e.g. 'FLAC', 'MP3'
  lossless: boolean;
  sampleRate?: number;
  bitsPerSample?: number;
  bitrate?: number;
  fileSize: number;
  mtimeMs: number;
  coverUrl: string | null; // lumen-media://cover/<hash>
  hasEmbeddedLyrics: boolean;
}

export interface LibraryScanResult {
  tracks: Track[];
  skippedEncryptedCount: number;
  skippedEncryptedSample: string[];
  folderCounts: Record<string, number>;
  scannedAt: number;
}

export interface LyricWord {
  start: number; // seconds
  duration: number; // seconds
  text: string;
}

export interface LyricLine {
  time: number; // seconds
  endTime?: number; // seconds (optional explicit line end from YRC)
  text: string;
  words?: LyricWord[];
  translation?: string;
  romaji?: string;
}

export interface TrackLyrics {
  schemaVersion?: number;
  trackId: string;
  synced: boolean;
  hasWordSync?: boolean;
  source: LyricSource;
  lines: LyricLine[];
  hasTranslation: boolean;
  hasRomaji?: boolean;
  translationSource?: 'human' | 'auto' | 'local' | 'none';
  language?: LyricLanguage;
  matchedTitle?: string;
  matchedArtist?: string;
  offsetMs: number;
}

export interface LyricCandidate {
  uid: string;
  source: 'netease' | 'qq' | 'kugou' | 'lrclib';
  sourceId: string;
  accessKey?: string; // Kugou download accesskey
  title: string;
  artist: string;
  album?: string;
  duration: number; // seconds
  synced: boolean;
  hasWordSync?: boolean;
  hasHumanTranslation: boolean;
  hasRomaji: boolean;
  language: LyricLanguage;
  score: number;
  preview: string;
  offsetMs?: number;
  // Optional pre-fetched payload (so applying an already-fetched candidate is instant)
  lines?: LyricLine[];
}

export interface UnmatchedPlaylistTrack {
  index: number; // 1-based original position in imported playlist
  title: string;
  artist: string;
  album?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[]; // Strictly ordered array of local Track.id
  createdAt: number;
  updatedAt: number;
  sourceUrl?: string;
  sourceTotal?: number;
  unmatched?: UnmatchedPlaylistTrack[];
}

export interface PlaylistImportResult {
  ok: boolean;
  playlist?: Playlist;
  matchedCount: number;
  totalCount: number;
  unmatched: UnmatchedPlaylistTrack[];
  error?: string;
}

export interface ColorPalette {
  primary: [number, number, number];
  secondary: [number, number, number];
  tertiary: [number, number, number];
  accent: [number, number, number];
}

export interface CacheStats {
  coverCount: number;
  coverBytes: number;
  lyricsCount: number;
  lyricsBytes: number;
}

export interface EnrichmentStatus {
  running: boolean;
  paused: boolean;
  phase: 'idle' | 'covers' | 'lyrics' | 'done';
  coversDone: number;
  coversTotal: number;
  coversMatched: number;
  lyricsDone: number;
  lyricsTotal: number;
  lyricsMatched: number;
  currentTitle: string;
}

export interface LumenAPI {
  // Window controls
  windowMinimize: () => Promise<void>;
  windowMaximize: () => Promise<boolean>;
  windowClose: () => Promise<void>;
  windowIsMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (cb: (isMaximized: boolean) => void) => () => void;
  windowToggleFullscreen: () => Promise<boolean>;
  windowGetDisplayState: () => Promise<WindowDisplayState>;
  onWindowDisplayStateChange: (cb: (state: WindowDisplayState) => void) => () => void;
  onSettingsExternalUpdate: (cb: (settings: AppSettings) => void) => () => void;
  windowIsFocused: () => Promise<boolean>;
  onWindowFocusChange: (cb: (isFocused: boolean) => void) => () => void;
  onWindowForceRepaint: (cb: () => void) => () => void;
  quitApp: () => Promise<void>;

  // Global Shortcuts & Tray Sync
  getShortcutStatus: () => Promise<Record<ShortcutAction, boolean>>;
  resetShortcuts: () => Promise<AppSettings>;
  syncPlaybackState: (state: PlaybackTrayState) => void;
  onGlobalAction: (cb: (action: ShortcutAction) => void) => () => void;
  onOpenTab: (cb: (tab: NavTab) => void) => () => void;

  // Settings
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  resetAppearance: () => Promise<AppSettings>;

  // Folders & dialogs
  pickMusicFolder: () => Promise<string | null>;
  pickBackgroundImage: () => Promise<string | null>;
  pickLrcFile: () => Promise<string | null>;
  getSuggestedFolders: () => Promise<Array<{ path: string; label: string; exists: boolean }>>;
  openInExplorer: (filePath: string) => Promise<void>;

  // Library
  scanLibrary: () => Promise<LibraryScanResult>;
  getLibrary: () => Promise<LibraryScanResult>;
  fetchMissingCover: (trackId: string) => Promise<string | null>;
  onLibraryUpdated: (cb: (result: LibraryScanResult) => void) => () => void;
  onScanProgress: (cb: (progress: { current: number; total: number; file: string }) => void) => () => void;

  // Background Auto-Enrichment
  getEnrichmentStatus: () => Promise<EnrichmentStatus>;
  startEnrichment: (forceRetry?: boolean) => Promise<EnrichmentStatus>;
  pauseEnrichment: () => Promise<EnrichmentStatus>;
  resumeEnrichment: () => Promise<EnrichmentStatus>;
  onEnrichmentProgress: (cb: (status: EnrichmentStatus) => void) => () => void;

  // Lyrics & Translation
  getLyrics: (trackId: string, forceOnline?: boolean) => Promise<TrackLyrics>;
  searchLyricCandidates: (trackId: string, customQuery?: string) => Promise<LyricCandidate[]>;
  applyLyricCandidate: (trackId: string, candidate: LyricCandidate) => Promise<TrackLyrics>;
  translateLyrics: (trackId: string) => Promise<TrackLyrics>;
  importLrcForTrack: (trackId: string, lrcFilePath: string) => Promise<TrackLyrics>;
  exportLyricsToLocalLrc: (
    trackId: string
  ) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  saveLyricsOffset: (trackId: string, offsetMs: number) => Promise<TrackLyrics>;

  // Playlists & QQ Music Import
  getPlaylists: () => Promise<Playlist[]>;
  createPlaylist: (name: string, description?: string, trackIds?: string[]) => Promise<Playlist>;
  renamePlaylist: (id: string, name: string, description?: string) => Promise<Playlist | null>;
  deletePlaylist: (id: string) => Promise<boolean>;
  addTracksToPlaylist: (playlistId: string, trackIds: string[]) => Promise<Playlist | null>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<Playlist | null>;
  reorderPlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => Promise<Playlist | null>;
  importQQPlaylist: (urlOrId: string, customName?: string) => Promise<PlaylistImportResult>;

  // Media URLs & Cache
  getAudioUrl: (filePath: string) => string;
  getFileImageUrl: (filePath: string) => string;
  getCacheStats: () => Promise<CacheStats>;
  clearCache: (kind: 'covers' | 'lyrics' | 'all') => Promise<CacheStats>;

  // Desktop Floating Lyrics
  toggleDesktopLyrics: (forceEnabled?: boolean) => Promise<DesktopLyricsConfig>;
  updateDesktopLyricsConfig: (patch: Partial<DesktopLyricsConfig>) => Promise<DesktopLyricsConfig>;
  resetDesktopLyricsPosition: () => Promise<DesktopLyricsConfig>;
  syncDesktopLyricsState: (payload: DesktopLyricsSyncPayload) => void;
  syncDesktopLyricsClock: (payload: DesktopLyricsClockPayload) => void;
  onDesktopLyricsRequestSync: (cb: () => void) => () => void;
  desktopLyricsGetInitial: () => Promise<{
    config: DesktopLyricsConfig;
    syncState: DesktopLyricsSyncPayload | null;
  }>;
  onDesktopLyricsState: (cb: (payload: DesktopLyricsSyncPayload) => void) => () => void;
  onDesktopLyricsClock: (cb: (payload: DesktopLyricsClockPayload) => void) => () => void;
  onDesktopLyricsConfig: (cb: (config: DesktopLyricsConfig) => void) => () => void;
  desktopLyricsAction: (action: DesktopLyricsAction) => void;
  desktopLyricsDragStart: (edge?: DesktopLyricsResizeEdge) => void;
  desktopLyricsDragMove: () => void;
  desktopLyricsDragEnd: () => void;
  desktopLyricsSetHoverInteractive: (interactive: boolean) => void;
}

declare global {
  interface Window {
    lumen: LumenAPI;
  }
}
