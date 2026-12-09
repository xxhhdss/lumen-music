import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  DesktopLyricsAction,
  DesktopLyricsClockPayload,
  DesktopLyricsConfig,
  DesktopLyricsResizeEdge,
  DesktopLyricsSyncPayload,
  EnrichmentStatus,
  LibraryScanResult,
  LumenAPI,
  NavTab,
  PlaybackTrayState,
  ShortcutAction,
  WindowDisplayState,
} from '../src/types/music';

function encodePath(filePath: string): string {
  const bytes = new TextEncoder().encode(filePath);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const api: LumenAPI = {
  // Window
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizedChange: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => ipcRenderer.removeListener('window:maximized-changed', handler);
  },
  windowToggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  windowGetDisplayState: () => ipcRenderer.invoke('window:get-display-state'),
  onWindowDisplayStateChange: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: WindowDisplayState) => cb(state);
    ipcRenderer.on('window:display-state-changed', handler);
    return () => ipcRenderer.removeListener('window:display-state-changed', handler);
  },
  onSettingsExternalUpdate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, settings: AppSettings) => cb(settings);
    ipcRenderer.on('settings:external-update', handler);
    return () => ipcRenderer.removeListener('settings:external-update', handler);
  },
  windowIsFocused: () => ipcRenderer.invoke('window:isFocused'),
  onWindowFocusChange: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:focus-changed', handler);
    return () => ipcRenderer.removeListener('window:focus-changed', handler);
  },
  onWindowForceRepaint: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('window:force-repaint', handler);
    return () => ipcRenderer.removeListener('window:force-repaint', handler);
  },
  quitApp: () => ipcRenderer.invoke('app:quit'),

  // Global Shortcuts & Tray Sync
  getShortcutStatus: () => ipcRenderer.invoke('shortcuts:status'),
  resetShortcuts: () => ipcRenderer.invoke('shortcuts:reset'),
  syncPlaybackState: (state: PlaybackTrayState) =>
    ipcRenderer.send('playback:sync-state', state),
  onGlobalAction: (cb: (action: ShortcutAction) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, action: ShortcutAction) => cb(action);
    ipcRenderer.on('shortcut:action', handler);
    return () => ipcRenderer.removeListener('shortcut:action', handler);
  },
  onOpenTab: (cb: (tab: NavTab) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, tab: NavTab) => cb(tab);
    ipcRenderer.on('nav:open-tab', handler);
    return () => ipcRenderer.removeListener('nav:open-tab', handler);
  },

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', patch),
  resetAppearance: () => ipcRenderer.invoke('settings:reset-appearance'),

  // Dialogs & Folders
  pickMusicFolder: () => ipcRenderer.invoke('dialog:pick-music-folder'),
  pickBackgroundImage: () => ipcRenderer.invoke('dialog:pick-background-image'),
  pickLrcFile: () => ipcRenderer.invoke('dialog:pick-lrc-file'),
  getSuggestedFolders: () => ipcRenderer.invoke('folders:suggested'),
  openInExplorer: (filePath: string) => ipcRenderer.invoke('shell:open-in-explorer', filePath),

  // Library
  scanLibrary: () => ipcRenderer.invoke('library:scan'),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  fetchMissingCover: (trackId: string) => ipcRenderer.invoke('library:fetch-cover', trackId),
  onLibraryUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, res: LibraryScanResult) => cb(res);
    ipcRenderer.on('library:updated', handler);
    return () => ipcRenderer.removeListener('library:updated', handler);
  },
  onScanProgress: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      prog: { current: number; total: number; file: string }
    ) => cb(prog);
    ipcRenderer.on('library:scan-progress', handler);
    return () => ipcRenderer.removeListener('library:scan-progress', handler);
  },

  // Background Auto-Enrichment
  getEnrichmentStatus: () => ipcRenderer.invoke('enrichment:status'),
  startEnrichment: (forceRetry = false) => ipcRenderer.invoke('enrichment:start', forceRetry),
  pauseEnrichment: () => ipcRenderer.invoke('enrichment:pause'),
  resumeEnrichment: () => ipcRenderer.invoke('enrichment:resume'),
  onEnrichmentProgress: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, status: EnrichmentStatus) => cb(status);
    ipcRenderer.on('enrichment:progress', handler);
    return () => ipcRenderer.removeListener('enrichment:progress', handler);
  },

  // Lyrics
  getLyrics: (trackId, forceOnline = false) =>
    ipcRenderer.invoke('lyrics:get', trackId, forceOnline),
  searchLyricCandidates: (trackId, customQuery) =>
    ipcRenderer.invoke('lyrics:search-candidates', trackId, customQuery),
  applyLyricCandidate: (trackId, candidate) =>
    ipcRenderer.invoke('lyrics:apply-candidate', trackId, candidate),
  translateLyrics: (trackId) => ipcRenderer.invoke('lyrics:translate', trackId),
  importLrcForTrack: (trackId, lrcFilePath) =>
    ipcRenderer.invoke('lyrics:import-lrc', trackId, lrcFilePath),
  exportLyricsToLocalLrc: (trackId) => ipcRenderer.invoke('lyrics:export-lrc', trackId),
  saveLyricsOffset: (trackId, offsetMs) =>
    ipcRenderer.invoke('lyrics:save-offset', trackId, offsetMs),

  // Playlists & QQ Music Import
  getPlaylists: () => ipcRenderer.invoke('playlists:get-all'),
  createPlaylist: (name, description, trackIds) =>
    ipcRenderer.invoke('playlists:create', name, description, trackIds),
  renamePlaylist: (id, name, description) =>
    ipcRenderer.invoke('playlists:rename', id, name, description),
  deletePlaylist: (id) => ipcRenderer.invoke('playlists:delete', id),
  addTracksToPlaylist: (playlistId, trackIds) =>
    ipcRenderer.invoke('playlists:add-tracks', playlistId, trackIds),
  removeTrackFromPlaylist: (playlistId, trackId) =>
    ipcRenderer.invoke('playlists:remove-track', playlistId, trackId),
  reorderPlaylistTrack: (playlistId, fromIndex, toIndex) =>
    ipcRenderer.invoke('playlists:reorder-track', playlistId, fromIndex, toIndex),
  importQQPlaylist: (urlOrId, customName) =>
    ipcRenderer.invoke('playlists:import-qq', urlOrId, customName),

  // Media URLs & Cache
  getAudioUrl: (filePath: string) => `lumen-media://file?p=${encodePath(filePath)}`,
  getFileImageUrl: (filePath: string) => `lumen-media://file?p=${encodePath(filePath)}`,
  getCacheStats: () => ipcRenderer.invoke('cache:stats'),
  clearCache: (kind) => ipcRenderer.invoke('cache:clear', kind),

  // Desktop Floating Lyrics
  toggleDesktopLyrics: (forceEnabled?: boolean) =>
    ipcRenderer.invoke('desktop-lyrics:toggle', forceEnabled),
  updateDesktopLyricsConfig: (patch: Partial<DesktopLyricsConfig>) =>
    ipcRenderer.invoke('desktop-lyrics:update-config', patch),
  resetDesktopLyricsPosition: () => ipcRenderer.invoke('desktop-lyrics:reset-position'),
  syncDesktopLyricsState: (payload: DesktopLyricsSyncPayload) =>
    ipcRenderer.send('desktop-lyrics:sync-state', payload),
  syncDesktopLyricsClock: (payload: DesktopLyricsClockPayload) =>
    ipcRenderer.send('desktop-lyrics:sync-clock', payload),
  onDesktopLyricsRequestSync: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on('desktop-lyrics:request-sync', handler);
    return () => ipcRenderer.removeListener('desktop-lyrics:request-sync', handler);
  },
  desktopLyricsGetInitial: () => ipcRenderer.invoke('desktop-lyrics:get-initial'),
  onDesktopLyricsState: (cb: (payload: DesktopLyricsSyncPayload) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: DesktopLyricsSyncPayload) =>
      cb(payload);
    ipcRenderer.on('desktop-lyrics:state', handler);
    return () => ipcRenderer.removeListener('desktop-lyrics:state', handler);
  },
  onDesktopLyricsClock: (cb: (payload: DesktopLyricsClockPayload) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: DesktopLyricsClockPayload) =>
      cb(payload);
    ipcRenderer.on('desktop-lyrics:clock', handler);
    return () => ipcRenderer.removeListener('desktop-lyrics:clock', handler);
  },
  onDesktopLyricsConfig: (cb: (config: DesktopLyricsConfig) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, config: DesktopLyricsConfig) => cb(config);
    ipcRenderer.on('desktop-lyrics:config', handler);
    return () => ipcRenderer.removeListener('desktop-lyrics:config', handler);
  },
  desktopLyricsAction: (action: DesktopLyricsAction) =>
    ipcRenderer.send('desktop-lyrics:action', action),
  desktopLyricsDragStart: (edge?: DesktopLyricsResizeEdge) =>
    ipcRenderer.send('desktop-lyrics:drag-start', edge ?? null),
  desktopLyricsDragMove: () => ipcRenderer.send('desktop-lyrics:drag-move'),
  desktopLyricsDragEnd: () => ipcRenderer.send('desktop-lyrics:drag-end'),
  desktopLyricsSetHoverInteractive: (interactive: boolean) =>
    ipcRenderer.send('desktop-lyrics:hover-interactive', interactive),
};

contextBridge.exposeInMainWorld('lumen', api);
