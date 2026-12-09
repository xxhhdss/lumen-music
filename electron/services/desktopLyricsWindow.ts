import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import type {
  DesktopLyricsBounds,
  DesktopLyricsClockPayload,
  DesktopLyricsConfig,
  DesktopLyricsResizeEdge,
  DesktopLyricsSyncPayload,
} from '../../src/types/music';

const MIN_WIDTH = 360;
const MAX_WIDTH = 1600;
const MIN_HEIGHT = 88;
const MAX_HEIGHT = 340;

interface DragSession {
  edge: DesktopLyricsResizeEdge | null;
  startCursor: { x: number; y: number };
  startBounds: DesktopLyricsBounds;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeRecommendedMinHeight(config: DesktopLyricsConfig): number {
  const fs = clamp(config.fontSize || 30, 18, 52);
  if (config.layout === 'single-line') {
    const extraTrans = config.showTranslation ? Math.round(fs * 0.72) : 0;
    const extraRomaji = config.showRomaji ? Math.round(fs * 0.5) : 0;
    return clamp(Math.round(fs * 1.9 + 46 + extraTrans + extraRomaji), MIN_HEIGHT, MAX_HEIGHT);
  }
  const extraRomaji = config.showRomaji ? Math.round(fs * 0.55) : 0;
  return clamp(Math.round(fs * 3.15 + 52 + extraRomaji), 124, MAX_HEIGHT);
}

export class DesktopLyricsWindowManager {
  private win: BrowserWindow | null = null;
  private config: DesktopLyricsConfig;
  private latestSync: DesktopLyricsSyncPayload | null = null;
  private dragSession: DragSession | null = null;
  private hoverWatchTimer: NodeJS.Timeout | null = null;
  private isHoverInteractive = false;
  private isDestroying = false;

  constructor(
    initialConfig: DesktopLyricsConfig,
    private readonly callbacks: {
      onBoundsCommit: (bounds: DesktopLyricsBounds) => void;
      onRequestMainSync: () => void;
      onWindowClosedExternally: () => void;
    }
  ) {
    this.config = { ...initialConfig };

    screen.on('display-removed', this.handleDisplayChange);
    screen.on('display-metrics-changed', this.handleDisplayChange);
  }

  private handleDisplayChange = (): void => {
    if (!this.win || this.win.isDestroyed()) return;
    const current = this.win.getBounds();
    if (!this.isBoundsVisibleOnAnyDisplay(current)) {
      const safe = this.getDefaultBounds();
      this.win.setBounds(safe);
      this.config = { ...this.config, bounds: safe };
      this.callbacks.onBoundsCommit(safe);
    }
  };

  private isBoundsVisibleOnAnyDisplay(bounds: DesktopLyricsBounds): boolean {
    const displays = screen.getAllDisplays();
    for (const d of displays) {
      const wa = d.workArea;
      const overlapX = Math.min(bounds.x + bounds.width, wa.x + wa.width) - Math.max(bounds.x, wa.x);
      const overlapY =
        Math.min(bounds.y + bounds.height, wa.y + wa.height) - Math.max(bounds.y, wa.y);
      if (overlapX >= 80 && overlapY >= 40) {
        return true;
      }
    }
    return false;
  }

  getDefaultBounds(): DesktopLyricsBounds {
    const primary = screen.getPrimaryDisplay();
    const wa = primary.workArea;
    const width = clamp(Math.round(wa.width * 0.56), 540, 860);
    const height = Math.max(148, computeRecommendedMinHeight(this.config));
    const x = wa.x + Math.round((wa.width - width) / 2);
    const y = wa.y + wa.height - height - 38;
    return { x, y, width, height };
  }

  private resolveInitialBounds(): DesktopLyricsBounds {
    const saved = this.config.bounds;
    const minH = computeRecommendedMinHeight(this.config);
    if (saved) {
      const normalized: DesktopLyricsBounds = {
        x: Math.round(saved.x),
        y: Math.round(saved.y),
        width: clamp(Math.round(saved.width), MIN_WIDTH, MAX_WIDTH),
        height: clamp(Math.round(Math.max(saved.height, minH)), MIN_HEIGHT, MAX_HEIGHT),
      };
      if (this.isBoundsVisibleOnAnyDisplay(normalized)) {
        return normalized;
      }
    }
    return this.getDefaultBounds();
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      return this.win;
    }

    const bounds = this.resolveInitialBounds();
    const win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      frame: false,
      transparent: true,
      hasShadow: false,
      roundedCorners: false,
      thickFrame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      autoHideMenuBar: true,
      alwaysOnTop: this.config.alwaysOnTop,
      show: false,
      title: '',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        backgroundThrottling: false,
      },
    });

    win.setMenu(null);
    win.on('page-title-updated', (e) => e.preventDefault());
    this.win = win;
    this.applyTopmost(win, this.config.alwaysOnTop);

    win.once('ready-to-show', () => {
      if (!this.win || this.win.isDestroyed()) return;
      this.revealWindowIfEnabled();
      this.pushConfigToWindow();
      if (this.latestSync) {
        this.pushSyncToWindow(this.latestSync);
      } else {
        this.callbacks.onRequestMainSync();
      }
    });

    win.webContents.on('did-finish-load', () => {
      if (!this.win || this.win.isDestroyed()) return;
      try {
        void this.win.webContents.setVisualZoomLevelLimits(1, 1);
        this.win.webContents.setZoomFactor(1);
      } catch {
        // ignore
      }
      this.pushConfigToWindow();
      if (this.latestSync) {
        this.pushSyncToWindow(this.latestSync);
      }
      this.callbacks.onRequestMainSync();
      // On Windows, transparent BrowserWindows with show:false may skip 'ready-to-show';
      // reveal cleanly right after first paint on did-finish-load as a reliable guarantee.
      setTimeout(() => {
        this.revealWindowIfEnabled();
      }, 40);
    });

    win.webContents.on('render-process-gone', (_e, details) => {
      if (this.isDestroying || details.reason === 'clean-exit') return;
      console.warn('[DesktopLyrics] render-process-gone:', details.reason);
      if (this.win && !this.win.isDestroyed()) {
        try {
          this.win.webContents.reloadIgnoringCache();
        } catch {
          // ignore
        }
      }
    });

    win.on('closed', () => {
      this.stopHoverWatch();
      this.dragSession = null;
      this.win = null;
      if (!this.isDestroying && this.config.enabled) {
        this.callbacks.onWindowClosedExternally();
      }
    });

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      const sep = devUrl.includes('?') ? '&' : '?';
      void win.loadURL(`${devUrl}${sep}window=desktop-lyrics`);
    } else {
      void win.loadFile(path.join(__dirname, '../dist/index.html'), {
        search: '?window=desktop-lyrics',
      });
    }

    return win;
  }

  private revealWindowIfEnabled(): void {
    if (!this.win || this.win.isDestroyed() || !this.config.enabled) return;
    this.applyTopmost(this.win, this.config.alwaysOnTop);
    this.applyIgnoreMouse(this.config.locked);
    if (!this.win.isVisible()) {
      this.win.showInactive();
    }
  }

  private applyTopmost(win: BrowserWindow, alwaysOnTop: boolean): void {
    try {
      if (alwaysOnTop) {
        win.setAlwaysOnTop(true, 'screen-saver');
      } else {
        win.setAlwaysOnTop(false);
      }
      if (process.platform !== 'win32') {
        win.setVisibleOnAllWorkspaces(alwaysOnTop, { visibleOnFullScreen: true });
      }
    } catch {
      try {
        win.setAlwaysOnTop(alwaysOnTop);
      } catch {
        // ignore
      }
    }
  }

  private stopHoverWatch(): void {
    if (this.hoverWatchTimer) {
      clearInterval(this.hoverWatchTimer);
      this.hoverWatchTimer = null;
    }
    this.isHoverInteractive = false;
  }

  private applyIgnoreMouse(locked: boolean): void {
    this.stopHoverWatch();
    if (!this.win || this.win.isDestroyed()) return;
    if (locked) {
      this.win.setIgnoreMouseEvents(true, { forward: true });
    } else {
      this.win.setIgnoreMouseEvents(false);
    }
  }

  setHoverInteractive(interactive: boolean): void {
    if (!this.win || this.win.isDestroyed()) return;
    if (!this.config.locked) {
      this.stopHoverWatch();
      this.win.setIgnoreMouseEvents(false);
      return;
    }

    if (interactive) {
      if (!this.isHoverInteractive) {
        this.isHoverInteractive = true;
        this.win.setIgnoreMouseEvents(false);
      }
      if (!this.hoverWatchTimer) {
        // Watchdog ensures click-through immediately restores if cursor leaves window bounds
        this.hoverWatchTimer = setInterval(() => {
          if (!this.win || this.win.isDestroyed() || !this.config.locked) {
            this.stopHoverWatch();
            return;
          }
          const pt = screen.getCursorScreenPoint();
          const b = this.win.getBounds();
          const inside =
            pt.x >= b.x - 4 &&
            pt.x <= b.x + b.width + 4 &&
            pt.y >= b.y - 4 &&
            pt.y <= b.y + b.height + 4;
          if (!inside) {
            this.stopHoverWatch();
            this.win.setIgnoreMouseEvents(true, { forward: true });
          }
        }, 220);
      }
    } else {
      this.stopHoverWatch();
      this.win.setIgnoreMouseEvents(true, { forward: true });
    }
  }

  applyConfig(nextConfig: DesktopLyricsConfig): void {
    const prev = this.config;
    this.config = { ...nextConfig };

    if (!nextConfig.enabled) {
      this.stopHoverWatch();
      this.dragSession = null;
      if (this.win && !this.win.isDestroyed()) {
        this.win.hide();
      }
      return;
    }

    const win = this.ensureWindow();

    if (prev.alwaysOnTop !== nextConfig.alwaysOnTop) {
      this.applyTopmost(win, nextConfig.alwaysOnTop);
    }

    if (prev.locked !== nextConfig.locked) {
      this.applyIgnoreMouse(nextConfig.locked);
    }

    // Ensure window height automatically grows if user bumped font size or switched to two-line
    if (
      prev.fontSize !== nextConfig.fontSize ||
      prev.layout !== nextConfig.layout ||
      prev.showTranslation !== nextConfig.showTranslation ||
      prev.showRomaji !== nextConfig.showRomaji
    ) {
      const minH = computeRecommendedMinHeight(nextConfig);
      const cur = win.getBounds();
      if (cur.height < minH) {
        const diff = minH - cur.height;
        const nextBounds: DesktopLyricsBounds = {
          x: cur.x,
          y: Math.max(0, cur.y - Math.round(diff / 2)),
          width: cur.width,
          height: minH,
        };
        win.setBounds(nextBounds);
        this.config = { ...this.config, bounds: nextBounds };
        this.callbacks.onBoundsCommit(nextBounds);
      }
    }

    if (!win.isVisible() && !win.webContents.isLoading()) {
      this.applyIgnoreMouse(nextConfig.locked);
      win.showInactive();
      this.callbacks.onRequestMainSync();
    }

    this.pushConfigToWindow();
  }

  resetPosition(): DesktopLyricsBounds {
    const defaults = this.getDefaultBounds();
    this.config = { ...this.config, bounds: defaults };
    if (this.win && !this.win.isDestroyed()) {
      this.win.setBounds(defaults);
    }
    this.pushConfigToWindow();
    return defaults;
  }

  updateSyncState(payload: DesktopLyricsSyncPayload): void {
    this.latestSync = payload;
    this.pushSyncToWindow(payload);
  }

  updateClock(payload: DesktopLyricsClockPayload): void {
    if (this.latestSync) {
      this.latestSync = {
        ...this.latestSync,
        isPlaying: payload.isPlaying,
        anchorTimeSec: payload.anchorTimeSec,
        anchorWallMs: payload.anchorWallMs,
      };
    }
    if (this.win && !this.win.isDestroyed() && this.win.isVisible() && !this.win.webContents.isDestroyed()) {
      this.win.webContents.send('desktop-lyrics:clock', payload);
    }
  }

  getInitialPayload(): {
    config: DesktopLyricsConfig;
    syncState: DesktopLyricsSyncPayload | null;
  } {
    return {
      config: { ...this.config },
      syncState: this.latestSync,
    };
  }

  isOpenAndVisible(): boolean {
    return Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible());
  }

  recoverSurface(): void {
    if (!this.win || this.win.isDestroyed() || this.win.webContents.isDestroyed()) return;
    if (!this.config.enabled) return;
    try {
      if (this.win.webContents.isCrashed()) {
        this.win.webContents.reloadIgnoringCache();
      } else {
        this.win.webContents.invalidate();
        this.applyTopmost(this.win, this.config.alwaysOnTop);
      }
    } catch {
      // ignore
    }
  }

  startDrag(edge: DesktopLyricsResizeEdge | null): void {
    if (!this.win || this.win.isDestroyed() || this.config.locked) return;
    const b = this.win.getBounds();
    this.dragSession = {
      edge,
      startCursor: screen.getCursorScreenPoint(),
      startBounds: { x: b.x, y: b.y, width: b.width, height: b.height },
    };
  }

  moveDrag(): void {
    if (!this.win || this.win.isDestroyed() || !this.dragSession || this.config.locked) return;
    const cur = screen.getCursorScreenPoint();
    const { edge, startCursor, startBounds } = this.dragSession;
    const dx = cur.x - startCursor.x;
    const dy = cur.y - startCursor.y;

    let { x, y, width, height } = startBounds;
    if (!edge) {
      x = Math.round(startBounds.x + dx);
      y = Math.round(startBounds.y + dy);
    } else {
      const minH = Math.max(MIN_HEIGHT, Math.min(130, computeRecommendedMinHeight(this.config)));
      if (edge === 'right' || edge === 'bottom-right') {
        width = clamp(Math.round(startBounds.width + dx), MIN_WIDTH, MAX_WIDTH);
      }
      if (edge === 'left' || edge === 'bottom-left') {
        const nextW = clamp(Math.round(startBounds.width - dx), MIN_WIDTH, MAX_WIDTH);
        x = startBounds.x + (startBounds.width - nextW);
        width = nextW;
      }
      if (edge === 'bottom' || edge === 'bottom-right' || edge === 'bottom-left') {
        height = clamp(Math.round(startBounds.height + dy), minH, MAX_HEIGHT);
      }
      if (edge === 'top') {
        const nextH = clamp(Math.round(startBounds.height - dy), minH, MAX_HEIGHT);
        y = startBounds.y + (startBounds.height - nextH);
        height = nextH;
      }
    }

    this.win.setBounds({ x, y, width, height });
  }

  endDrag(): void {
    if (!this.dragSession) return;
    this.dragSession = null;
    if (!this.win || this.win.isDestroyed()) return;
    const b = this.win.getBounds();
    const committed: DesktopLyricsBounds = {
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
    };
    this.config = { ...this.config, bounds: committed };
    this.callbacks.onBoundsCommit(committed);
  }

  private pushConfigToWindow(): void {
    if (this.win && !this.win.isDestroyed() && !this.win.webContents.isDestroyed()) {
      this.win.webContents.send('desktop-lyrics:config', this.config);
    }
  }

  private pushSyncToWindow(payload: DesktopLyricsSyncPayload): void {
    if (this.win && !this.win.isDestroyed() && !this.win.webContents.isDestroyed()) {
      this.win.webContents.send('desktop-lyrics:state', payload);
    }
  }

  destroy(): void {
    this.isDestroying = true;
    this.stopHoverWatch();
    this.dragSession = null;
    screen.removeListener('display-removed', this.handleDisplayChange);
    screen.removeListener('display-metrics-changed', this.handleDisplayChange);
    if (this.win && !this.win.isDestroyed()) {
      try {
        this.win.destroy();
      } catch {
        // ignore
      }
    }
    this.win = null;
  }
}
