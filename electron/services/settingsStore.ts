import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  AudioFxConfig,
  DesktopLyricsConfig,
  DisplayConfig,
  ModuleKey,
  ModuleMaterialConfig,
  PerformanceConfig,
  ShortcutsConfig,
} from '../../src/types/music';

export function createDefaultDesktopLyrics(): DesktopLyricsConfig {
  return {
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
}

export function createDefaultPerformance(): PerformanceConfig {
  return {
    autoSleepOnBlur: true,
    keepLyricsOnBlur: false,
    gameMode: false,
    canvasFpsLimit: 30,
  };
}

export function createDefaultDisplay(): DisplayConfig {
  return {
    uiScale: 1.0,
    autoScaleOnFullscreen: true,
  };
}

export function createDefaultAudioFx(): AudioFxConfig {
  return {
    enabled: false,
    preset: 'off',
    spatialWidth: 1.0,
    reverbMix: 0,
    reverbSpace: 'studio',
    bassBoost: 0,
    vocalClarity: 0,
    orbit3d: false,
    orbitSpeed: 0.14,
    limiter: true,
    eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function createDefaultShortcuts(): ShortcutsConfig {
  return {
    globalEnabled: true,
    keys: {
      playPause: 'CommandOrControl+Alt+Space',
      prevTrack: 'CommandOrControl+Alt+Left',
      nextTrack: 'CommandOrControl+Alt+Right',
      volumeUp: 'CommandOrControl+Alt+Up',
      volumeDown: 'CommandOrControl+Alt+Down',
      toggleMute: 'CommandOrControl+Alt+S',
      toggleWindow: 'CommandOrControl+Alt+B',
      toggleDesktopLyrics: 'CommandOrControl+Alt+D',
      toggleDesktopLyricsLock: 'CommandOrControl+Alt+L',
    },
  };
}

export function createDefaultAppearance(): Pick<
  AppSettings,
  | 'windowMaterial'
  | 'accentColor'
  | 'materials'
  | 'flowingLight'
  | 'starfield'
  | 'background'
  | 'lyrics'
> {
  const defaultMaterials: Record<ModuleKey, ModuleMaterialConfig> = {
    sidebar: {
      material: 'acrylic',
      opacity: 0.42,
      blur: 32,
      saturation: 180,
      borderOpacity: 0.14,
      tintMode: 'dark',
    },
    content: {
      material: 'mica',
      opacity: 0.28,
      blur: 24,
      saturation: 150,
      borderOpacity: 0.1,
      tintMode: 'dark',
    },
    playerBar: {
      material: 'liquid-glass',
      opacity: 0.56,
      blur: 38,
      saturation: 200,
      borderOpacity: 0.22,
      tintMode: 'album',
    },
    lyricsPanel: {
      material: 'frosted',
      opacity: 0.22,
      blur: 18,
      saturation: 160,
      borderOpacity: 0.1,
      tintMode: 'album',
    },
    overlay: {
      material: 'acrylic',
      opacity: 0.72,
      blur: 40,
      saturation: 190,
      borderOpacity: 0.18,
      tintMode: 'dark',
    },
  };

  return {
    windowMaterial: 'none',
    accentColor: '#fa2d48', // Apple Music signature rose-red
    materials: defaultMaterials,
    flowingLight: {
      enabled: true,
      style: 'apple-mesh',
      intensity: 0.82,
      speed: 1.0,
      audioReactive: true,
      edgeShimmer: true,
    },
    starfield: {
      enabled: true,
      density: 1.0,
      brightness: 0.78,
      speed: 0.85,
      shootingStars: true,
      audioReactive: true,
    },
    background: {
      mode: 'album-art',
      customImagePath: null,
      gradientPresetId: 'midnight-rose',
      opacity: 0.42,
      blur: 44,
      brightness: 0.58,
      fit: 'cover',
    },
    lyrics: {
      showTranslation: true,
      showRomaji: false,
      autoFetchOnline: true,
      autoTranslate: true,
      wordByWordMode: 'sweep',
      fontSize: 26,
      blurInactive: true,
      align: 'left',
      globalOffsetMs: 0,
    },
  };
}

export function createDefaultSettings(): AppSettings {
  return {
    folders: [],
    watchFolders: true,
    autoFetchCovers: true,
    autoEnrichOnStartup: true,
    closeBehavior: 'tray',
    shortcuts: createDefaultShortcuts(),
    performance: createDefaultPerformance(),
    display: createDefaultDisplay(),
    audioFx: createDefaultAudioFx(),
    desktopLyrics: createDefaultDesktopLyrics(),
    ...createDefaultAppearance(),
    volume: 0.8,
    shuffle: false,
    repeat: 'all',
    lastPlayedTrackId: null,
    lastQueueTrackIds: [],
    lastQueueIndex: -1,
  };
}

function deepMergeSettings(base: AppSettings, saved: Partial<AppSettings>): AppSettings {
  const mergedMaterials = { ...base.materials };
  if (saved.materials) {
    for (const key of Object.keys(base.materials) as ModuleKey[]) {
      if (saved.materials[key]) {
        mergedMaterials[key] = { ...base.materials[key], ...saved.materials[key] };
      }
    }
  }

  return {
    ...base,
    ...saved,
    folders: Array.isArray(saved.folders) ? saved.folders : base.folders,
    lastQueueTrackIds: Array.isArray(saved.lastQueueTrackIds)
      ? saved.lastQueueTrackIds.filter((id): id is string => typeof id === 'string')
      : base.lastQueueTrackIds,
    lastQueueIndex:
      typeof saved.lastQueueIndex === 'number' && Number.isFinite(saved.lastQueueIndex)
        ? Math.floor(saved.lastQueueIndex)
        : base.lastQueueIndex,
    materials: mergedMaterials,
    flowingLight: { ...base.flowingLight, ...(saved.flowingLight ?? {}) },
    starfield: { ...base.starfield, ...(saved.starfield ?? {}) },
    background: { ...base.background, ...(saved.background ?? {}) },
    lyrics: { ...base.lyrics, ...(saved.lyrics ?? {}) },
    desktopLyrics: {
      ...base.desktopLyrics,
      ...(saved.desktopLyrics ?? {}),
      bounds:
        saved.desktopLyrics?.bounds &&
        typeof saved.desktopLyrics.bounds.x === 'number' &&
        typeof saved.desktopLyrics.bounds.y === 'number' &&
        typeof saved.desktopLyrics.bounds.width === 'number' &&
        typeof saved.desktopLyrics.bounds.height === 'number'
          ? { ...saved.desktopLyrics.bounds }
          : saved.desktopLyrics?.bounds === null
            ? null
            : base.desktopLyrics.bounds,
    },
    performance: { ...base.performance, ...(saved.performance ?? {}) },
    display: { ...base.display, ...(saved.display ?? {}) },
    audioFx: {
      ...base.audioFx,
      ...(saved.audioFx ?? {}),
      eqBands:
        Array.isArray(saved.audioFx?.eqBands) && saved.audioFx.eqBands.length === 10
          ? [...saved.audioFx.eqBands]
          : [...base.audioFx.eqBands],
    },
    shortcuts: {
      globalEnabled: saved.shortcuts?.globalEnabled ?? base.shortcuts.globalEnabled,
      keys: {
        ...base.shortcuts.keys,
        ...(saved.shortcuts?.keys ?? {}),
      },
    },
  };
}

export class SettingsStore {
  private readonly filePath: string;
  private state: AppSettings;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'settings.json');
    this.state = this.load();
  }

  private load(): AppSettings {
    const defaults = createDefaultSettings();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return deepMergeSettings(defaults, parsed);
      }
    } catch (err) {
      console.error('[SettingsStore] Failed to load settings, using defaults:', err);
    }
    return defaults;
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (err) {
      console.error('[SettingsStore] Failed to persist settings:', err);
    }
  }

  get(): AppSettings {
    return this.state;
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.state = deepMergeSettings(this.state, patch);
    this.persist();
    return this.state;
  }

  resetAppearance(): AppSettings {
    const appearance = createDefaultAppearance();
    this.state = {
      ...this.state,
      ...appearance,
    };
    this.persist();
    return this.state;
  }

  resetShortcuts(): AppSettings {
    this.state = {
      ...this.state,
      shortcuts: createDefaultShortcuts(),
    };
    this.persist();
    return this.state;
  }
}
