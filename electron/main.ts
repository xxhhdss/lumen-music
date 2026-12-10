import { app, BrowserWindow, dialog, ipcMain, powerMonitor, screen, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  DesktopLyricsAction,
  DesktopLyricsClockPayload,
  DesktopLyricsConfig,
  DesktopLyricsResizeEdge,
  DesktopLyricsSyncPayload,
  LyricCandidate,
  NavTab,
  PlaybackTrayState,
  ShortcutAction,
  WindowDisplayState,
} from '../src/types/music';
import { DesktopLyricsWindowManager } from './services/desktopLyricsWindow';
import { EnrichmentService } from './services/enrichmentService';
import { LibraryService } from './services/libraryService';
import { LyricsService } from './services/lyricsService';
import { registerMediaProtocolHandler, registerMediaScheme } from './services/mediaProtocol';
import { PlaylistService } from './services/playlistService';
import { SettingsStore } from './services/settingsStore';
import { ShortcutManager, TrayManager } from './services/trayAndShortcuts';

registerMediaScheme();

// Prevent Windows 10/11 Chromium occlusion tracking from stranding tray-hidden
// windows on a blank surface (#09090d / #ffffff) when restored after games, lockscreen, or long idle.
// Lumen Music manages its own focus/hide canvas sleep explicitly via IPC.
if (process.platform === 'win32') {
  const existingDisabled = app.commandLine.getSwitchValue('disable-features');
  const features = existingDisabled
    ? `${existingDisabled},CalculateNativeWinOcclusion`
    : 'CalculateNativeWinOcclusion';
  app.commandLine.appendSwitch('disable-features', features);
  app.setAppUserModelId('com.lumen.music');
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let settingsStore: SettingsStore;
let libraryService: LibraryService;
let lyricsService: LyricsService;
let enrichmentService: EnrichmentService;
let playlistService: PlaylistService;
let trayManager: TrayManager;
let shortcutManager: ShortcutManager;
let desktopLyricsManager: DesktopLyricsWindowManager;
let isQuitting = false;
let mainWasHiddenOrMinimized = false;
let needsGpuSurfaceRecovery = false;
let pendingReloadOnShow = false;
let lastRepaintKickAt = 0;
let autoRecoveryTimestamps: number[] = [];
let whiteCheckTimer: NodeJS.Timeout | null = null;
let lastDisplayState: WindowDisplayState = {
  isMaximized: false,
  isFullscreen: false,
  effectiveZoom: 1,
  autoBoost: 1,
};

const BASE_WINDOW_WIDTH = 1360;
const BASE_WINDOW_HEIGHT = 860;

function computeDisplayState(win: BrowserWindow): WindowDisplayState {
  const display = settingsStore?.get().display ?? { uiScale: 1, autoScaleOnFullscreen: true };
  const isFullscreen = win.isFullScreen();
  const isMaximized = win.isMaximized();
  const expanded = isFullscreen || isMaximized;

  let autoBoost = 1;
  if (expanded && display.autoScaleOnFullscreen) {
    const [w, h] = win.getContentSize();
    const rawRatio = Math.min(w / BASE_WINDOW_WIDTH, h / BASE_WINDOW_HEIGHT);
    if (rawRatio > 1.03) {
      autoBoost = Math.min(1.5, Math.round(rawRatio * 100) / 100);
    } else if (isFullscreen && w >= 1480 && h >= 840) {
      // Gentle presence boost on 1080p@125% screens in true fullscreen
      autoBoost = 1.08;
    }
  }

  const uiScale = Math.max(0.75, Math.min(1.5, Number(display.uiScale) || 1));
  const effectiveZoom = Math.max(
    0.7,
    Math.min(1.85, Math.round(uiScale * autoBoost * 100) / 100)
  );

  return {
    isMaximized,
    isFullscreen,
    effectiveZoom,
    autoBoost,
  };
}

function applyDisplayZoom(win: BrowserWindow | null, forceEmit = false): WindowDisplayState {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
    return lastDisplayState;
  }
  const next = computeDisplayState(win);
  try {
    if (Math.abs(win.webContents.getZoomFactor() - next.effectiveZoom) > 0.004) {
      win.webContents.setZoomFactor(next.effectiveZoom);
    }
  } catch {
    // ignore if webContents not ready
  }

  const changed =
    forceEmit ||
    next.isMaximized !== lastDisplayState.isMaximized ||
    next.isFullscreen !== lastDisplayState.isFullscreen ||
    next.effectiveZoom !== lastDisplayState.effectiveZoom ||
    next.autoBoost !== lastDisplayState.autoBoost;

  lastDisplayState = next;
  if (changed) {
    sendToRenderer('window:display-state-changed', next);
  }
  return next;
}

function adjustGlobalScaleBy(delta: number | 'reset'): void {
  if (!settingsStore) return;
  const cur = settingsStore.get().display ?? { uiScale: 1, autoScaleOnFullscreen: true };
  const nextScale =
    delta === 'reset'
      ? 1.0
      : Math.max(0.75, Math.min(1.5, Math.round((cur.uiScale + delta) * 20) / 20));
  if (Math.abs(nextScale - cur.uiScale) < 0.001) return;
  const saved = settingsStore.update({
    display: { ...cur, uiScale: nextScale },
  });
  applyDisplayZoom(mainWindow, true);
  sendToRenderer('settings:external-update', saved);
}

function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.webContents.isDestroyed() &&
    !mainWindow.webContents.isCrashed()
  ) {
    try {
      mainWindow.webContents.send(channel, ...args);
    } catch {
      // ignore if frame was disposed mid-reload
    }
  }
}

function loadMainWindowContent(win: BrowserWindow): void {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function canAutoRecoverRenderer(): boolean {
  const now = Date.now();
  autoRecoveryTimestamps = autoRecoveryTimestamps.filter((t) => now - t < 60_000);
  if (autoRecoveryTimestamps.length >= 3) return false;
  autoRecoveryTimestamps.push(now);
  return true;
}

function recoverMainWindowRenderer(reason: string): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  if (!canAutoRecoverRenderer()) {
    console.warn('[MainWindow] Skipping auto-reload due to rate limit:', reason);
    return;
  }
  console.warn('[MainWindow] Auto-recovering renderer:', reason);
  pendingReloadOnShow = false;
  needsGpuSurfaceRecovery = false;
  try {
    mainWindow.setBackgroundColor('#09090d');
    mainWindow.webContents.reloadIgnoringCache();
  } catch {
    loadMainWindowContent(mainWindow);
  }
}

function getDpiAlignmentStep(scaleFactor: number): number {
  if (Math.abs(scaleFactor - 1.5) < 0.01) return 2;
  if (Math.abs(scaleFactor - 1.25) < 0.01 || Math.abs(scaleFactor - 1.75) < 0.01) return 4;
  return 2;
}

function alignDipForScale(val: number, scaleFactor: number): number {
  const step = getDpiAlignmentStep(scaleFactor);
  return Math.round(val / step) * step;
}

function performZeroDriftResizeKick(win: BrowserWindow, allowMaximizedToggle = false): void {
  if (win.isDestroyed() || win.webContents.isDestroyed() || !win.isVisible() || win.isMinimized()) {
    return;
  }
  const wc = win.webContents;
  if (win.isFullScreen()) {
    try {
      wc.invalidate();
    } catch {
      // ignore
    }
    return;
  }
  if (win.isMaximized()) {
    if (allowMaximizedToggle) {
      try {
        win.unmaximize();
        setTimeout(() => {
          if (!win.isDestroyed() && !wc.isDestroyed()) {
            win.maximize();
            try {
              wc.invalidate();
            } catch {
              // ignore
            }
            sendToRenderer('window:force-repaint');
          }
        }, 36);
      } catch {
        // ignore
      }
    }
    return;
  }

  try {
    const cur = win.getBounds();
    const sf = screen.getDisplayMatching(cur).scaleFactor || 1;
    const step = getDpiAlignmentStep(sf);
    const snapped = {
      x: alignDipForScale(cur.x, sf),
      y: alignDipForScale(cur.y, sf),
      width: alignDipForScale(cur.width, sf),
      height: alignDipForScale(cur.height, sf),
    };
    win.setBounds({ ...snapped, height: snapped.height + step });
    setTimeout(() => {
      if (!win.isDestroyed() && !wc.isDestroyed() && !win.isMaximized() && !win.isFullScreen()) {
        try {
          win.setBounds(snapped);
          wc.invalidate();
        } catch {
          // ignore
        }
        sendToRenderer('window:force-repaint');
      }
    }, 28);
  } catch {
    // ignore
  }
}

function recreateMainWindow(reason: string): void {
  if (!canAutoRecoverRenderer()) {
    console.warn('[MainWindow] Skipping recreate due to rate limit:', reason);
    return;
  }
  console.warn('[MainWindow] Recreating BrowserWindow to recover orphaned GPU surface:', reason);
  let savedBounds: Electron.Rectangle | undefined;
  let wasMaximized = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    wasMaximized = mainWindow.isMaximized();
    if (!wasMaximized && !mainWindow.isFullScreen()) {
      savedBounds = mainWindow.getBounds();
    }
    const oldWin = mainWindow;
    mainWindow = null;
    try {
      oldWin.destroy();
    } catch {
      // ignore
    }
  }
  createWindow(savedBounds, wasMaximized);
}

function scheduleSurfaceHealthWatchdog(attempt = 0): void {
  if (whiteCheckTimer) {
    clearTimeout(whiteCheckTimer);
    whiteCheckTimer = null;
  }
  if (process.platform !== 'win32') return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;

  const delayMs = attempt === 0 ? 420 : attempt === 1 ? 520 : 1200;
  whiteCheckTimer = setTimeout(async () => {
    whiteCheckTimer = null;
    if (
      !mainWindow ||
      mainWindow.isDestroyed() ||
      mainWindow.webContents.isDestroyed() ||
      !mainWindow.isVisible() ||
      mainWindow.isMinimized() ||
      mainWindow.webContents.isLoading()
    ) {
      return;
    }

    const handleUnhealthySurface = (reason: string) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (attempt === 0) {
        // Stage 1: non-destructive real LocalSurfaceId resize kick (keeps audio playing uninterrupted)
        console.warn('[MainWindow] Blank/dead surface detected (Stage 1 resize recovery):', reason);
        performZeroDriftResizeKick(mainWindow, true);
        try {
          mainWindow.webContents.invalidate();
        } catch {
          // ignore
        }
        sendToRenderer('window:force-repaint');
        scheduleSurfaceHealthWatchdog(1);
      } else if (attempt === 1) {
        // Stage 2: reload renderer if Stage 1 resize did not restore presentation
        recoverMainWindowRenderer(`blank-surface-stage2:${reason}`);
        scheduleSurfaceHealthWatchdog(2);
      } else {
        // Stage 3: HWND DirectComposition/DXGI surface is permanently orphaned -> recreate BrowserWindow
        recreateMainWindow(`blank-surface-stage3:${reason}`);
      }
    };

    try {
      if (mainWindow.webContents.isCrashed()) {
        recoverMainWindowRenderer('crashed-on-show');
        return;
      }
      const domAlive = await Promise.race<boolean>([
        mainWindow.webContents.executeJavaScript(
          'Boolean(document.getElementById("root") && document.getElementById("root").childElementCount > 0)',
          true
        ),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 600)),
      ]);
      if (!domAlive) {
        recoverMainWindowRenderer('empty-root-after-show');
        return;
      }

      // Capture the presented compositor surface. If DelegatedFrameHost has no embedded surface,
      // capturePage() rejects ("Current display surface not available for capture"), stalls, or
      // returns a completely flat uniform solid frame (#09090d / #07070b / #000000 / #ffffff).
      let img: Electron.NativeImage | null;
      try {
        img = await Promise.race<Electron.NativeImage | null>([
          mainWindow.webContents.capturePage(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
      } catch (capErr) {
        const msg = capErr instanceof Error ? capErr.message : String(capErr);
        handleUnhealthySurface(`capturePage-failed:${msg}`);
        return;
      }

      if (!img) {
        handleUnhealthySurface('capturePage-timeout');
        return;
      }

      const { width, height } = img.getSize();
      if (width < 64 || height < 64) {
        handleUnhealthySurface(`empty-capture-size:${width}x${height}`);
        return;
      }
      const bmp = img.toBitmap(); // BGRA 32-bit
      if (bmp.length < width * height * 4) return;

      const xs = [24, Math.floor(width / 2), width - 25];
      const ys = [24, Math.floor(height / 2), height - 25];
      let minB = 255;
      let maxB = 0;
      let minG = 255;
      let maxG = 0;
      let minR = 255;
      let maxR = 0;

      for (const y of ys) {
        for (const x of xs) {
          const idx = (y * width + x) * 4;
          const b = bmp[idx];
          const g = bmp[idx + 1];
          const r = bmp[idx + 2];
          if (b < minB) minB = b;
          if (b > maxB) maxB = b;
          if (g < minG) minG = g;
          if (g > maxG) maxG = g;
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
        }
      }

      const isFlatUniformSurface =
        maxR - minR <= 3 && maxG - minG <= 3 && maxB - minB <= 3;

      if (isFlatUniformSurface) {
        handleUnhealthySurface(`uniform-flat-rgb(${minR},${minG},${minB})`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      handleUnhealthySurface(`watchdog-exception:${msg}`);
    }
  }, delayMs);
}

function kickMainWindowRepaint(forceSurfaceReset = false, allowMaximizedToggle = false): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  const win = mainWindow;
  const wc = win.webContents;

  if (wc.isCrashed() || pendingReloadOnShow) {
    recoverMainWindowRenderer(wc.isCrashed() ? 'webcontents-crashed' : 'pending-reload');
    return;
  }

  const now = Date.now();
  const isDuplicateKick = now - lastRepaintKickAt < 160;
  lastRepaintKickAt = now;

  try {
    win.setBackgroundColor('#09090d');
    wc.invalidate();
  } catch {
    // ignore
  }

  sendToRenderer('window:force-repaint');
  applyDisplayZoom(win, true);

  // Trigger a genuine zero-drift DPI-aligned OS resize to force Chromium's
  // RenderWidgetHostViewAura to allocate a fresh LocalSurfaceId & GPU swapchain
  // after FrameEvictor culling or hybrid-GPU switching, without interrupting playback.
  if (forceSurfaceReset && !isDuplicateKick) {
    needsGpuSurfaceRecovery = false;
    performZeroDriftResizeKick(win, allowMaximizedToggle);
  }

  setTimeout(() => {
    if (!win.isDestroyed() && !wc.isDestroyed() && win.isVisible()) {
      try {
        wc.invalidate();
      } catch {
        // ignore
      }
    }
  }, 140);

  scheduleSurfaceHealthWatchdog(0);
}

function showMainWindow(forceFullRefresh = false): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  const shouldRecoverSurface =
    forceFullRefresh ||
    mainWasHiddenOrMinimized ||
    needsGpuSurfaceRecovery ||
    !mainWindow.isVisible() ||
    mainWindow.isMinimized();
  mainWasHiddenOrMinimized = false;

  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  kickMainWindowRepaint(shouldRecoverSurface, forceFullRefresh);
}

function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showMainWindow();
  }
}

function updateDesktopLyricsSettings(
  patch: Partial<DesktopLyricsConfig>,
  broadcastToMain = true
): DesktopLyricsConfig {
  const cur = settingsStore.get().desktopLyrics;
  const saved = settingsStore.update({
    desktopLyrics: {
      ...cur,
      ...patch,
    },
  });
  desktopLyricsManager?.applyConfig(saved.desktopLyrics);
  trayManager?.updateDesktopLyrics(saved.desktopLyrics);
  if (broadcastToMain) {
    sendToRenderer('settings:external-update', saved);
  }
  return saved.desktopLyrics;
}

function handleGlobalAction(action: ShortcutAction): void {
  if (action === 'toggleWindow') {
    toggleMainWindow();
    return;
  }
  if (action === 'toggleDesktopLyrics') {
    const cur = settingsStore?.get().desktopLyrics;
    if (cur) {
      updateDesktopLyricsSettings({ enabled: !cur.enabled });
    }
    return;
  }
  if (action === 'toggleDesktopLyricsLock') {
    const cur = settingsStore?.get().desktopLyrics;
    if (cur && cur.enabled) {
      updateDesktopLyricsSettings({ locked: !cur.locked });
    }
    return;
  }
  sendToRenderer('shortcut:action', action);
}

function quitApplication(): void {
  isQuitting = true;
  desktopLyricsManager?.destroy();
  app.quit();
}

function applyWindowMaterial(
  win: BrowserWindow | null,
  material: AppSettings['windowMaterial'],
  isInitial = false
): void {
  if (!win || process.platform !== 'win32') return;
  if (isInitial && material === 'none') {
    // Avoid calling setBackgroundMaterial('none') on startup; keeps default DWM surface untouched
    return;
  }
  try {
    if (material === 'acrylic' || material === 'mica') {
      win.setBackgroundMaterial(material);
    } else {
      win.setBackgroundMaterial('none');
    }
  } catch {
    // Windows 10 or unsupported build fallback
  }
}

function resolveBuildAsset(fileName: string): string {
  if (app.isPackaged) {
    const resPath = path.join(process.resourcesPath, 'build', fileName);
    if (fs.existsSync(resPath)) return resPath;
  }
  return path.join(__dirname, '../build', fileName);
}

function createWindow(restoreBounds?: Electron.Rectangle, restoreMaximized = false): void {
  const settings = settingsStore.get();
  const iconPath = resolveBuildAsset('icon.ico');
  const primary = screen.getPrimaryDisplay();
  const sf = primary.scaleFactor || 1;
  const wa = primary.workArea;
  const initWidth = alignDipForScale(restoreBounds?.width ?? BASE_WINDOW_WIDTH, sf);
  const initHeight = alignDipForScale(restoreBounds?.height ?? BASE_WINDOW_HEIGHT, sf);
  const initX = alignDipForScale(
    restoreBounds?.x ?? wa.x + Math.round((wa.width - initWidth) / 2),
    sf
  );
  const initY = alignDipForScale(
    restoreBounds?.y ?? wa.y + Math.round((wa.height - initHeight) / 2),
    sf
  );

  const win = new BrowserWindow({
    x: initX,
    y: initY,
    width: initWidth,
    height: initHeight,
    minWidth: 980,
    minHeight: 650,
    frame: false,
    transparent: false,
    backgroundColor: '#09090d',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    title: 'Lumen Music',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  mainWindow = win;

  applyWindowMaterial(win, settings.windowMaterial, true);

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    if (restoreMaximized) win.maximize();
    win.show();
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[MainWindow] render-process-gone:', details.reason, details.exitCode);
    if (isQuitting || details.reason === 'clean-exit') return;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      setTimeout(() => recoverMainWindowRenderer(`render-process-gone:${details.reason}`), 150);
    } else {
      pendingReloadOnShow = true;
    }
  });

  let resizeZoomTimer: NodeJS.Timeout | null = null;
  const scheduleDisplayZoom = (delayMs = 45, forceEmit = false) => {
    if (resizeZoomTimer) clearTimeout(resizeZoomTimer);
    resizeZoomTimer = setTimeout(() => {
      resizeZoomTimer = null;
      applyDisplayZoom(mainWindow, forceEmit);
    }, delayMs);
  };

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    void mainWindow.webContents.setVisualZoomLevelLimits(1, 1);
    applyDisplayZoom(mainWindow, true);
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !mainWindow || mainWindow.isDestroyed()) return;
    if (input.key === 'F11' && !input.control && !input.alt && !input.meta) {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }
    if ((input.control || input.meta) && !input.alt) {
      if (input.key === '=' || input.key === '+' || input.code === 'NumpadAdd') {
        event.preventDefault();
        adjustGlobalScaleBy(0.05);
      } else if (input.key === '-' || input.key === '_' || input.code === 'NumpadSubtract') {
        event.preventDefault();
        adjustGlobalScaleBy(-0.05);
      } else if (input.key === '0' || input.code === 'Numpad0') {
        event.preventDefault();
        adjustGlobalScaleBy('reset');
      }
    }
  });

  mainWindow.on('maximize', () => {
    sendToRenderer('window:maximized-changed', true);
    applyDisplayZoom(mainWindow, true);
    scheduleDisplayZoom(60, true);
  });
  mainWindow.on('unmaximize', () => {
    sendToRenderer('window:maximized-changed', false);
    applyDisplayZoom(mainWindow, true);
    scheduleDisplayZoom(60, true);
  });
  mainWindow.on('enter-full-screen', () => {
    applyDisplayZoom(mainWindow, true);
    scheduleDisplayZoom(60, true);
  });
  mainWindow.on('leave-full-screen', () => {
    applyDisplayZoom(mainWindow, true);
    scheduleDisplayZoom(60, true);
  });
  mainWindow.on('resize', () => {
    scheduleDisplayZoom(60, false);
  });
  mainWindow.on('focus', () => {
    sendToRenderer('window:focus-changed', true);
  });
  mainWindow.on('blur', () => {
    sendToRenderer('window:focus-changed', false);
  });
  mainWindow.on('minimize', () => {
    mainWasHiddenOrMinimized = true;
    sendToRenderer('window:focus-changed', false);
  });
  mainWindow.on('hide', () => {
    mainWasHiddenOrMinimized = true;
    sendToRenderer('window:focus-changed', false);
  });
  mainWindow.on('show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const needKick = mainWasHiddenOrMinimized || needsGpuSurfaceRecovery;
      mainWasHiddenOrMinimized = false;
      sendToRenderer('window:focus-changed', mainWindow.isFocused());
      if (needKick) {
        kickMainWindowRepaint(true);
      }
    }
  });
  mainWindow.on('restore', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const needKick = mainWasHiddenOrMinimized || needsGpuSurfaceRecovery;
      mainWasHiddenOrMinimized = false;
      sendToRenderer('window:focus-changed', mainWindow.isFocused());
      kickMainWindowRepaint(needKick);
    }
  });
  mainWindow.on('close', (e) => {
    if (!isQuitting && settingsStore?.get().closeBehavior === 'tray') {
      e.preventDefault();
      mainWindow?.hide();
    } else {
      isQuitting = true;
      desktopLyricsManager?.destroy();
    }
  });
  mainWindow.on('closed', () => {
    if (resizeZoomTimer) {
      clearTimeout(resizeZoomTimer);
      resizeZoomTimer = null;
    }
    if (whiteCheckTimer) {
      clearTimeout(whiteCheckTimer);
      whiteCheckTimer = null;
    }
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  loadMainWindowContent(mainWindow);
}

app.on('child-process-gone', (_e, details) => {
  if (isQuitting) return;
  if (details.type === 'GPU') {
    console.warn('[App] GPU child process gone:', details.reason, details.exitCode);
    needsGpuSurfaceRecovery = true;
    desktopLyricsManager?.recoverSurface();
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      setTimeout(() => kickMainWindowRepaint(true), 200);
    }
  }
});

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(() => {
  settingsStore = new SettingsStore();
  libraryService = new LibraryService();
  lyricsService = new LyricsService(libraryService.lyricsDir);
  enrichmentService = new EnrichmentService(libraryService, lyricsService, settingsStore);
  playlistService = new PlaylistService();
  shortcutManager = new ShortcutManager(handleGlobalAction);
  trayManager = new TrayManager({
    onShowWindow: () => showMainWindow(false),
    onRefreshWindow: () => showMainWindow(true),
    onOpenTab: (tab: NavTab) => sendToRenderer('nav:open-tab', tab),
    onAction: handleGlobalAction,
    onQuit: quitApplication,
  });
  registerMediaProtocolHandler(libraryService.coversDir);

  const initialSettingsForTray = settingsStore.get();
  desktopLyricsManager = new DesktopLyricsWindowManager(initialSettingsForTray.desktopLyrics, {
    onBoundsCommit: (bounds) => {
      const cur = settingsStore.get().desktopLyrics;
      const saved = settingsStore.update({
        desktopLyrics: { ...cur, bounds },
      });
      sendToRenderer('settings:external-update', saved);
    },
    onRequestMainSync: () => {
      sendToRenderer('desktop-lyrics:request-sync');
    },
    onWindowClosedExternally: () => {
      if (!isQuitting) {
        updateDesktopLyricsSettings({ enabled: false });
      }
    },
  });
  trayManager.init(
    resolveBuildAsset('icon.ico'),
    initialSettingsForTray.shortcuts,
    initialSettingsForTray.desktopLyrics
  );
  shortcutManager.apply(initialSettingsForTray.shortcuts);

  enrichmentService.setProgressCallback((status) => {
    sendToRenderer('enrichment:progress', status);
  });

  let lastEnrichedScanAt = 0;
  libraryService.setCallbacks(
    (result) => {
      sendToRenderer('library:updated', result);
      if (
        result.scannedAt > 0 &&
        result.scannedAt !== lastEnrichedScanAt &&
        settingsStore.get().autoEnrichOnStartup
      ) {
        lastEnrichedScanAt = result.scannedAt;
        enrichmentService.start(false);
      }
    },
    (progress) => {
      sendToRenderer('library:scan-progress', progress);
    }
  );

  // Window IPC
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
      return mainWindow.isMaximized();
    }
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });
  ipcMain.handle('window:get-display-state', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return lastDisplayState;
    return applyDisplayZoom(mainWindow, false);
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle(
    'window:isFocused',
    () =>
      Boolean(
        mainWindow &&
          !mainWindow.isDestroyed() &&
          mainWindow.isVisible() &&
          !mainWindow.isMinimized() &&
          mainWindow.isFocused()
      )
  );
  ipcMain.handle('app:quit', () => quitApplication());

  // Shortcuts & Tray IPC
  ipcMain.handle('shortcuts:status', () => shortcutManager.getStatus());
  ipcMain.handle('shortcuts:reset', () => {
    const next = settingsStore.resetShortcuts();
    shortcutManager.apply(next.shortcuts);
    trayManager.updateShortcuts(next.shortcuts);
    return next;
  });
  ipcMain.on('playback:sync-state', (_e, state: PlaybackTrayState) => {
    trayManager.updatePlayback(state);
  });

  // Desktop Floating Lyrics IPC
  ipcMain.handle('desktop-lyrics:toggle', (_e, forceEnabled?: boolean) => {
    const cur = settingsStore.get().desktopLyrics;
    const nextEnabled = typeof forceEnabled === 'boolean' ? forceEnabled : !cur.enabled;
    return updateDesktopLyricsSettings({ enabled: nextEnabled });
  });

  ipcMain.handle(
    'desktop-lyrics:update-config',
    (_e, patch: Partial<DesktopLyricsConfig>) => {
      return updateDesktopLyricsSettings(patch);
    }
  );

  ipcMain.handle('desktop-lyrics:reset-position', () => {
    const bounds = desktopLyricsManager.resetPosition();
    return updateDesktopLyricsSettings({ bounds });
  });

  ipcMain.handle('desktop-lyrics:get-initial', () => {
    return desktopLyricsManager.getInitialPayload();
  });

  ipcMain.on('desktop-lyrics:sync-state', (_e, payload: DesktopLyricsSyncPayload) => {
    desktopLyricsManager.updateSyncState(payload);
  });

  ipcMain.on('desktop-lyrics:sync-clock', (_e, payload: DesktopLyricsClockPayload) => {
    desktopLyricsManager.updateClock(payload);
  });

  ipcMain.on('desktop-lyrics:drag-start', (_e, edge: DesktopLyricsResizeEdge | null) => {
    desktopLyricsManager.startDrag(edge);
  });

  ipcMain.on('desktop-lyrics:drag-move', () => {
    desktopLyricsManager.moveDrag();
  });

  ipcMain.on('desktop-lyrics:drag-end', () => {
    desktopLyricsManager.endDrag();
  });

  ipcMain.on('desktop-lyrics:hover-interactive', (_e, interactive: boolean) => {
    desktopLyricsManager.setHoverInteractive(Boolean(interactive));
  });

  ipcMain.on('desktop-lyrics:action', (_e, action: DesktopLyricsAction) => {
    switch (action) {
      case 'playPause':
      case 'prevTrack':
      case 'nextTrack':
        sendToRenderer('shortcut:action', action);
        break;
      case 'showMainWindow':
        showMainWindow();
        break;
      case 'openSettings':
        showMainWindow();
        sendToRenderer('nav:open-tab', 'settings');
        break;
      case 'toggleLock': {
        const cur = settingsStore.get().desktopLyrics;
        updateDesktopLyricsSettings({ locked: !cur.locked });
        break;
      }
      case 'close':
        updateDesktopLyricsSettings({ enabled: false });
        break;
    }
  });

  // Settings IPC
  ipcMain.handle('settings:get', () => settingsStore.get());
  ipcMain.handle('settings:save', async (_e, patch: Partial<AppSettings>) => {
    const prev = settingsStore.get();
    const next = settingsStore.update(patch);

    if (patch.windowMaterial && patch.windowMaterial !== prev.windowMaterial) {
      applyWindowMaterial(mainWindow, next.windowMaterial);
    }

    if (patch.display !== undefined) {
      applyDisplayZoom(mainWindow, true);
    }

    if (patch.shortcuts !== undefined) {
      shortcutManager.apply(next.shortcuts);
      trayManager.updateShortcuts(next.shortcuts);
    }

    if (patch.desktopLyrics !== undefined) {
      desktopLyricsManager.applyConfig(next.desktopLyrics);
      trayManager.updateDesktopLyrics(next.desktopLyrics);
    }

    if (patch.autoEnrichOnStartup === false) {
      enrichmentService.stop();
    } else if (patch.autoEnrichOnStartup === true && !prev.autoEnrichOnStartup) {
      enrichmentService.start(false);
    }

    const foldersChanged =
      patch.folders !== undefined || patch.watchFolders !== undefined;
    if (foldersChanged) {
      libraryService.watchFolders(next.folders, next.watchFolders);
      if (patch.folders !== undefined) {
        void libraryService.scanFolders(next.folders);
      }
    }
    return next;
  });
  ipcMain.handle('settings:reset-appearance', () => {
    const next = settingsStore.resetAppearance();
    applyWindowMaterial(mainWindow, next.windowMaterial);
    return next;
  });

  // Dialogs & folders IPC
  ipcMain.handle('dialog:pick-music-folder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地音乐文件夹',
      properties: ['openDirectory'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:pick-background-image', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择背景图片',
      properties: ['openFile'],
      filters: [{ name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:pick-lrc-file', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择 LRC 歌词文件',
      properties: ['openFile'],
      filters: [{ name: '歌词文件', extensions: ['lrc', 'txt'] }],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('folders:suggested', () => {
    const candidates = [
      { path: app.getPath('music'), label: '系统默认音乐文件夹' },
      { path: path.join(app.getPath('downloads')), label: '下载文件夹' },
    ];
    return candidates.map((c) => ({
      ...c,
      exists: fs.existsSync(c.path),
    }));
  });

  ipcMain.handle('shell:open-in-explorer', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  // Library IPC
  ipcMain.handle('library:get', () => libraryService.getLibrary());
  ipcMain.handle('library:scan', async () => {
    const settings = settingsStore.get();
    return libraryService.scanFolders(settings.folders);
  });
  ipcMain.handle('library:fetch-cover', (_e, trackId: string) => {
    return libraryService.fetchMissingCover(trackId);
  });
  ipcMain.handle('cache:stats', () => libraryService.getCacheStats());
  ipcMain.handle('cache:clear', (_e, kind: 'covers' | 'lyrics' | 'all') => {
    return libraryService.clearCache(kind);
  });

  // Background Auto-Enrichment IPC
  ipcMain.handle('enrichment:status', () => enrichmentService.getStatus());
  ipcMain.handle('enrichment:start', (_e, forceRetry = false) =>
    enrichmentService.start(forceRetry)
  );
  ipcMain.handle('enrichment:pause', () => enrichmentService.pause());
  ipcMain.handle('enrichment:resume', () => enrichmentService.resume());

  // Lyrics & Translation IPC
  ipcMain.handle('lyrics:get', async (_e, trackId: string, forceOnline = false) => {
    const track = libraryService.getTrackById(trackId);
    if (!track) {
      return {
        trackId,
        synced: false,
        source: 'none',
        lines: [],
        hasTranslation: false,
        offsetMs: 0,
      };
    }
    const doneForeground = enrichmentService.beginForegroundPriority();
    try {
      const settings = settingsStore.get();
      return await lyricsService.getLyrics(track, {
        allowOnline: settings.lyrics.autoFetchOnline,
        autoTranslate: settings.lyrics.autoTranslate,
        forceOnline,
      });
    } finally {
      doneForeground();
    }
  });

  ipcMain.handle('lyrics:translate', async (_e, trackId: string) => {
    const track = libraryService.getTrackById(trackId);
    if (!track) {
      return {
        trackId,
        synced: false,
        source: 'none',
        lines: [],
        hasTranslation: false,
        offsetMs: 0,
      };
    }
    return lyricsService.translateTrackLyrics(track);
  });

  ipcMain.handle('lyrics:import-lrc', async (_e, trackId: string, lrcFilePath: string) => {
    const track = libraryService.getTrackById(trackId);
    if (!track) {
      return {
        trackId,
        synced: false,
        source: 'none',
        lines: [],
        hasTranslation: false,
        offsetMs: 0,
      };
    }
    const settings = settingsStore.get();
    return lyricsService.importLrc(track, lrcFilePath, settings.lyrics.autoTranslate);
  });

  ipcMain.handle('lyrics:save-offset', (_e, trackId: string, offsetMs: number) => {
    return lyricsService.saveOffset(trackId, offsetMs);
  });

  ipcMain.handle('lyrics:search-candidates', async (_e, trackId: string, customQuery?: string) => {
    const track = libraryService.getTrackById(trackId);
    if (!track) return [];
    return lyricsService.searchCandidates(track, customQuery);
  });

  ipcMain.handle(
    'lyrics:apply-candidate',
    async (_e, trackId: string, candidate: LyricCandidate) => {
      const track = libraryService.getTrackById(trackId);
      if (!track) {
        return {
          trackId,
          synced: false,
          source: 'none',
          lines: [],
          hasTranslation: false,
          offsetMs: 0,
        };
      }
      const settings = settingsStore.get();
      return lyricsService.applyCandidate(track, candidate, settings.lyrics.autoTranslate, true);
    }
  );

  ipcMain.handle('lyrics:export-lrc', (_e, trackId: string) => {
    const track = libraryService.getTrackById(trackId);
    if (!track) return { ok: false, error: '未找到曲目' };
    return lyricsService.exportToLocalLrc(track);
  });

  // Playlists & QQ Music Import IPC
  ipcMain.handle('playlists:get-all', () => playlistService.getAll());
  ipcMain.handle(
    'playlists:create',
    (_e, name: string, description?: string, trackIds?: string[]) =>
      playlistService.create(name, description, trackIds)
  );
  ipcMain.handle('playlists:rename', (_e, id: string, name: string, description?: string) =>
    playlistService.rename(id, name, description)
  );
  ipcMain.handle('playlists:delete', (_e, id: string) => playlistService.delete(id));
  ipcMain.handle('playlists:add-tracks', (_e, playlistId: string, trackIds: string[]) =>
    playlistService.addTracks(playlistId, trackIds)
  );
  ipcMain.handle('playlists:remove-track', (_e, playlistId: string, trackId: string) =>
    playlistService.removeTrack(playlistId, trackId)
  );
  ipcMain.handle(
    'playlists:reorder-track',
    (_e, playlistId: string, fromIndex: number, toIndex: number) =>
      playlistService.reorderTrack(playlistId, fromIndex, toIndex)
  );
  ipcMain.handle('playlists:import-qq', async (_e, urlOrId: string, customName?: string) => {
    let tracks = libraryService.getLibrary().tracks;
    if (tracks.length === 0) {
      const settings = settingsStore.get();
      if (settings.folders.length > 0) {
        const scanned = await libraryService.scanFolders(settings.folders);
        tracks = scanned.tracks;
      }
    }
    return playlistService.importFromQQ(urlOrId, tracks, customName);
  });

  // Start watching configured folders & initial background scan
  const initialSettings = settingsStore.get();
  if (initialSettings.folders.length > 0) {
    libraryService.watchFolders(initialSettings.folders, initialSettings.watchFolders);
    void libraryService.scanFolders(initialSettings.folders);
  }

  createWindow();

  // Mark GPU surface recovery when display configuration or system power state changes
  const markSurfaceDirty = () => {
    needsGpuSurfaceRecovery = true;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      setTimeout(() => kickMainWindowRepaint(true), 220);
    }
    desktopLyricsManager?.recoverSurface();
  };
  powerMonitor.on('resume', markSurfaceDirty);
  powerMonitor.on('unlock-screen', markSurfaceDirty);
  screen.on('display-metrics-changed', markSurfaceDirty);

  if (initialSettings.desktopLyrics?.enabled) {
    desktopLyricsManager.applyConfig(initialSettings.desktopLyrics);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  desktopLyricsManager?.destroy();
  enrichmentService?.stop(true);
  libraryService?.stopWatchers();
  trayManager?.destroy();
});

app.on('will-quit', () => {
  shortcutManager?.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});
