import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  ColorPalette,
  EnrichmentStatus,
  FolderEntry,
  LibraryScanResult,
  NavTab,
  Playlist,
  PlaylistImportResult,
  Track,
  WindowDisplayState,
} from '../types/music';
import { DEFAULT_PALETTE } from '../utils/colorExtractor';

interface ScanProgress {
  current: number;
  total: number;
  file: string;
}

interface AppContextValue {
  settings: AppSettings | null;
  library: LibraryScanResult;
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  enrichment: EnrichmentStatus;
  startEnrichment: (forceRetry?: boolean) => Promise<void>;
  pauseEnrichment: () => Promise<void>;
  resumeEnrichment: () => Promise<void>;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  queueOpen: boolean;
  setQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  audioFxOpen: boolean;
  setAudioFxOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settingsTabTarget: string | null;
  openSettingsTab: (tab: string) => void;
  clearSettingsTabTarget: () => void;
  playlists: Playlist[];
  activePlaylistId: string | null;
  openPlaylist: (playlistId: string) => void;
  playlistModal:
    | { mode: 'add-tracks'; tracks: Track[] }
    | { mode: 'create' }
    | { mode: 'import-qq' }
    | null;
  setPlaylistModal: React.Dispatch<
    React.SetStateAction<
      { mode: 'add-tracks'; tracks: Track[] } | { mode: 'create' } | { mode: 'import-qq' } | null
    >
  >;
  createPlaylist: (name: string, description?: string, trackIds?: string[]) => Promise<Playlist>;
  renamePlaylist: (id: string, name: string, description?: string) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  addTracksToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  reorderPlaylistTrack: (playlistId: string, fromIndex: number, toIndex: number) => Promise<void>;
  importQQPlaylist: (urlOrId: string, customName?: string) => Promise<PlaylistImportResult>;
  palette: ColorPalette;
  setPalette: (palette: ColorPalette) => void;
  windowFocused: boolean;
  documentHidden: boolean;
  effectsSleeping: boolean;
  displayState: WindowDisplayState;
  toggleFullscreen: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetAppearance: () => Promise<void>;
  resetShortcuts: () => Promise<void>;
  addFolder: (folderPath?: string) => Promise<void>;
  removeFolder: (folderPath: string) => Promise<void>;
  toggleFolder: (folderPath: string) => Promise<void>;
  toggleFolderRecursive: (folderPath: string) => Promise<void>;
  rescanLibrary: () => Promise<void>;
}

const EMPTY_LIBRARY: LibraryScanResult = {
  tracks: [],
  skippedEncryptedCount: 0,
  skippedEncryptedSample: [],
  folderCounts: {},
  scannedAt: 0,
};

const EMPTY_ENRICHMENT: EnrichmentStatus = {
  running: false,
  paused: false,
  phase: 'idle',
  coversDone: 0,
  coversTotal: 0,
  coversMatched: 0,
  lyricsDone: 0,
  lyricsTotal: 0,
  lyricsMatched: 0,
  currentTitle: '',
};

const EMPTY_DISPLAY_STATE: WindowDisplayState = {
  isMaximized: false,
  isFullscreen: false,
  effectiveZoom: 1,
  autoBoost: 1,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [library, setLibrary] = useState<LibraryScanResult>(EMPTY_LIBRARY);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [enrichment, setEnrichment] = useState<EnrichmentStatus>(EMPTY_ENRICHMENT);
  const [activeTab, setActiveTab] = useState<NavTab>('songs');
  const [searchQuery, setSearchQuery] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [audioFxOpen, setAudioFxOpen] = useState(false);
  const [settingsTabTarget, setSettingsTabTarget] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [playlistModal, setPlaylistModal] = useState<
    { mode: 'add-tracks'; tracks: Track[] } | { mode: 'create' } | { mode: 'import-qq' } | null
  >(null);
  const [palette, setPalette] = useState<ColorPalette>(DEFAULT_PALETTE);
  const [windowFocused, setWindowFocused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hasFocus() : true
  );
  const [documentHidden, setDocumentHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [displayState, setDisplayState] = useState<WindowDisplayState>(EMPTY_DISPLAY_STATE);
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearBlurTimer = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const setFocusDebounced = (focused: boolean) => {
      clearBlurTimer();
      if (focused) {
        setWindowFocused(true);
      } else {
        // Brief 150ms grace period avoids micro-flicker when opening dialogs or switching sub-menus
        blurTimerRef.current = window.setTimeout(() => {
          blurTimerRef.current = null;
          setWindowFocused(false);
        }, 150);
      }
    };

    void window.lumen.windowIsFocused().then((focused) => {
      clearBlurTimer();
      setWindowFocused(focused);
    });

    const offFocusIpc = window.lumen.onWindowFocusChange((focused) => {
      if (focused) {
        setDocumentHidden(false);
      }
      setFocusDebounced(focused);
    });

    const offForceRepaint = window.lumen.onWindowForceRepaint(() => {
      setDocumentHidden(document.hidden);
      void window.lumen.windowIsFocused().then((focused) => {
        if (focused) setDocumentHidden(false);
        setFocusDebounced(focused);
      });
      // Trigger a lightweight GPU layer re-commit on root & wake ambient canvases
      const root = document.getElementById('root');
      if (root) {
        root.style.transform = 'translateZ(0)';
        requestAnimationFrame(() => {
          root.style.transform = '';
        });
      }
      window.dispatchEvent(new Event('lumen-force-repaint'));
    });

    const onWinFocus = () => {
      setDocumentHidden(false);
      setFocusDebounced(true);
    };
    const onWinBlur = () => setFocusDebounced(false);
    const onVisChange = () => {
      const hidden = document.hidden;
      setDocumentHidden(hidden);
      if (hidden) {
        clearBlurTimer();
        setWindowFocused(false);
      } else {
        void window.lumen.windowIsFocused().then((focused) => {
          clearBlurTimer();
          setWindowFocused(focused);
        });
      }
    };

    window.addEventListener('focus', onWinFocus);
    window.addEventListener('blur', onWinBlur);
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      clearBlurTimer();
      offFocusIpc();
      offForceRepaint();
      window.removeEventListener('focus', onWinFocus);
      window.removeEventListener('blur', onWinBlur);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [s, lib, enr, pls] = await Promise.all([
        window.lumen.getSettings(),
        window.lumen.getLibrary(),
        window.lumen.getEnrichmentStatus(),
        window.lumen.getPlaylists(),
      ]);
      if (!mounted) return;
      setSettings(s);
      setLibrary(lib);
      setEnrichment(enr);
      setPlaylists(pls);
      if (pls.length > 0) {
        setActivePlaylistId((prev) => prev ?? pls[0].id);
      }
      if (s.folders.length > 0 && lib.scannedAt === 0) {
        setIsScanning(true);
        const scanned = await window.lumen.scanLibrary();
        if (mounted) {
          setLibrary(scanned);
          setIsScanning(false);
          setScanProgress(null);
        }
      }
    })();

    const offUpdated = window.lumen.onLibraryUpdated((res) => {
      setLibrary(res);
      setIsScanning(false);
      setScanProgress(null);
    });
    const offProgress = window.lumen.onScanProgress((prog) => {
      setIsScanning(true);
      setScanProgress(prog);
    });
    const offEnrich = window.lumen.onEnrichmentProgress((status) => {
      setEnrichment(status);
    });
    const offOpenTab = window.lumen.onOpenTab((tab) => {
      setActiveTab(tab);
    });
    const offDisplayState = window.lumen.onWindowDisplayStateChange((state) => {
      setDisplayState(state);
    });
    const offExtSettings = window.lumen.onSettingsExternalUpdate((nextSettings) => {
      setSettings(nextSettings);
    });
    void window.lumen.windowGetDisplayState().then((state) => {
      if (mounted) setDisplayState(state);
    });

    return () => {
      mounted = false;
      offUpdated();
      offProgress();
      offEnrich();
      offOpenTab();
      offDisplayState();
      offExtSettings();
    };
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ...patch,
        materials: patch.materials ? { ...prev.materials, ...patch.materials } : prev.materials,
        flowingLight: patch.flowingLight
          ? { ...prev.flowingLight, ...patch.flowingLight }
          : prev.flowingLight,
        starfield: patch.starfield
          ? { ...prev.starfield, ...patch.starfield }
          : prev.starfield,
        background: patch.background ? { ...prev.background, ...patch.background } : prev.background,
        lyrics: patch.lyrics ? { ...prev.lyrics, ...patch.lyrics } : prev.lyrics,
        desktopLyrics: patch.desktopLyrics
          ? { ...prev.desktopLyrics, ...patch.desktopLyrics }
          : prev.desktopLyrics,
        performance: patch.performance
          ? { ...prev.performance, ...patch.performance }
          : prev.performance,
        display: patch.display ? { ...prev.display, ...patch.display } : prev.display,
        audioFx: patch.audioFx
          ? {
              ...prev.audioFx,
              ...patch.audioFx,
              eqBands: patch.audioFx.eqBands
                ? [...patch.audioFx.eqBands]
                : prev.audioFx?.eqBands
                  ? [...prev.audioFx.eqBands]
                  : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            }
          : prev.audioFx,
        shortcuts: patch.shortcuts
          ? {
              globalEnabled: patch.shortcuts.globalEnabled ?? prev.shortcuts.globalEnabled,
              keys: { ...prev.shortcuts.keys, ...(patch.shortcuts.keys ?? {}) },
            }
          : prev.shortcuts,
      };
    });
    const saved = await window.lumen.saveSettings(patch);
    setSettings(saved);
  }, []);

  const resetAppearance = useCallback(async () => {
    const saved = await window.lumen.resetAppearance();
    setSettings(saved);
  }, []);

  const resetShortcuts = useCallback(async () => {
    const saved = await window.lumen.resetShortcuts();
    setSettings(saved);
  }, []);

  const addFolder = useCallback(
    async (providedPath?: string) => {
      const chosen = providedPath ?? (await window.lumen.pickMusicFolder());
      if (!chosen || !settings) return;
      const exists = settings.folders.some(
        (f) => f.path.toLowerCase() === chosen.toLowerCase()
      );
      if (exists) return;
      const nextFolders: FolderEntry[] = [
        ...settings.folders,
        { path: chosen, enabled: true, recursive: true, addedAt: Date.now() },
      ];
      setIsScanning(true);
      await updateSettings({ folders: nextFolders });
    },
    [settings, updateSettings]
  );

  const removeFolder = useCallback(
    async (folderPath: string) => {
      if (!settings) return;
      const nextFolders = settings.folders.filter((f) => f.path !== folderPath);
      setIsScanning(true);
      await updateSettings({ folders: nextFolders });
    },
    [settings, updateSettings]
  );

  const toggleFolder = useCallback(
    async (folderPath: string) => {
      if (!settings) return;
      const nextFolders = settings.folders.map((f) =>
        f.path === folderPath ? { ...f, enabled: !f.enabled } : f
      );
      setIsScanning(true);
      await updateSettings({ folders: nextFolders });
    },
    [settings, updateSettings]
  );

  const toggleFolderRecursive = useCallback(
    async (folderPath: string) => {
      if (!settings) return;
      const nextFolders = settings.folders.map((f) =>
        f.path === folderPath ? { ...f, recursive: !f.recursive } : f
      );
      setIsScanning(true);
      await updateSettings({ folders: nextFolders });
    },
    [settings, updateSettings]
  );

  const rescanLibrary = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await window.lumen.scanLibrary();
      setLibrary(res);
    } finally {
      setIsScanning(false);
      setScanProgress(null);
    }
  }, []);

  const startEnrichment = useCallback(async (forceRetry = false) => {
    const st = await window.lumen.startEnrichment(forceRetry);
    setEnrichment(st);
  }, []);

  const pauseEnrichment = useCallback(async () => {
    const st = await window.lumen.pauseEnrichment();
    setEnrichment(st);
  }, []);

  const resumeEnrichment = useCallback(async () => {
    const st = await window.lumen.resumeEnrichment();
    setEnrichment(st);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    await window.lumen.windowToggleFullscreen();
  }, []);

  const openSettingsTab = useCallback((tab: string) => {
    setSettingsTabTarget(tab);
    setActiveTab('settings');
  }, []);

  const clearSettingsTabTarget = useCallback(() => {
    setSettingsTabTarget(null);
  }, []);

  const openPlaylist = useCallback((playlistId: string) => {
    setActivePlaylistId(playlistId);
    setActiveTab('playlists');
  }, []);

  const createPlaylist = useCallback(
    async (name: string, description?: string, trackIds?: string[]) => {
      const created = await window.lumen.createPlaylist(name, description, trackIds);
      setPlaylists((prev) => [...prev, created]);
      return created;
    },
    []
  );

  const renamePlaylist = useCallback(async (id: string, name: string, description?: string) => {
    const updated = await window.lumen.renamePlaylist(id, name, description);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
    }
  }, []);

  const deletePlaylist = useCallback(
    async (id: string) => {
      const ok = await window.lumen.deletePlaylist(id);
      if (ok) {
        setPlaylists((prev) => {
          const next = prev.filter((p) => p.id !== id);
          if (activePlaylistId === id) {
            setActivePlaylistId(next[0]?.id ?? null);
            if (next.length === 0) setActiveTab('songs');
          }
          return next;
        });
      }
    },
    [activePlaylistId]
  );

  const addTracksToPlaylist = useCallback(async (playlistId: string, trackIds: string[]) => {
    const updated = await window.lumen.addTracksToPlaylist(playlistId, trackIds);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    }
  }, []);

  const removeTrackFromPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    const updated = await window.lumen.removeTrackFromPlaylist(playlistId, trackId);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    }
  }, []);

  const reorderPlaylistTrack = useCallback(
    async (playlistId: string, fromIndex: number, toIndex: number) => {
      const updated = await window.lumen.reorderPlaylistTrack(playlistId, fromIndex, toIndex);
      if (updated) {
        setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
      }
    },
    []
  );

  const importQQPlaylist = useCallback(async (urlOrId: string, customName?: string) => {
    const res = await window.lumen.importQQPlaylist(urlOrId, customName);
    if (res.ok && res.playlist) {
      const created = res.playlist;
      setPlaylists((prev) => [...prev, created]);
      setActivePlaylistId(created.id);
      setActiveTab('playlists');
    }
    return res;
  }, []);

  const autoSleepOnBlur = settings?.performance?.autoSleepOnBlur ?? true;
  const effectsSleeping = documentHidden || (autoSleepOnBlur && !windowFocused);

  const contextValue = useMemo<AppContextValue>(
    () => ({
      settings,
      library,
      isScanning,
      scanProgress,
      enrichment,
      startEnrichment,
      pauseEnrichment,
      resumeEnrichment,
      activeTab,
      setActiveTab,
      searchQuery,
      setSearchQuery,
      queueOpen,
      setQueueOpen,
      audioFxOpen,
      setAudioFxOpen,
      settingsTabTarget,
      openSettingsTab,
      clearSettingsTabTarget,
      playlists,
      activePlaylistId,
      openPlaylist,
      playlistModal,
      setPlaylistModal,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTracksToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTrack,
      importQQPlaylist,
      palette,
      setPalette,
      windowFocused,
      documentHidden,
      effectsSleeping,
      displayState,
      toggleFullscreen,
      updateSettings,
      resetAppearance,
      resetShortcuts,
      addFolder,
      removeFolder,
      toggleFolder,
      toggleFolderRecursive,
      rescanLibrary,
    }),
    [
      settings,
      library,
      isScanning,
      scanProgress,
      enrichment,
      startEnrichment,
      pauseEnrichment,
      resumeEnrichment,
      activeTab,
      searchQuery,
      queueOpen,
      audioFxOpen,
      settingsTabTarget,
      openSettingsTab,
      clearSettingsTabTarget,
      playlists,
      activePlaylistId,
      openPlaylist,
      playlistModal,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTracksToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTrack,
      importQQPlaylist,
      palette,
      windowFocused,
      documentHidden,
      effectsSleeping,
      displayState,
      toggleFullscreen,
      updateSettings,
      resetAppearance,
      resetShortcuts,
      addFolder,
      removeFolder,
      toggleFolder,
      toggleFolderRecursive,
      rescanLibrary,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
