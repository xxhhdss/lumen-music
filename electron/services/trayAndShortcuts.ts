import { globalShortcut, Menu, nativeImage, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DesktopLyricsConfig,
  NavTab,
  PlaybackTrayState,
  ShortcutAction,
  ShortcutsConfig,
} from '../../src/types/music';

const ALL_ACTIONS: ShortcutAction[] = [
  'playPause',
  'prevTrack',
  'nextTrack',
  'volumeUp',
  'volumeDown',
  'toggleMute',
  'toggleWindow',
  'toggleDesktopLyrics',
  'toggleDesktopLyricsLock',
];

function formatAcceleratorLabel(acc: string): string {
  if (!acc) return '';
  return acc
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/\bControl\b/g, 'Ctrl')
    .replace(/Plus/g, '+');
}

export class ShortcutManager {
  private status: Record<ShortcutAction, boolean> = {
    playPause: false,
    prevTrack: false,
    nextTrack: false,
    volumeUp: false,
    volumeDown: false,
    toggleMute: false,
    toggleWindow: false,
    toggleDesktopLyrics: false,
    toggleDesktopLyricsLock: false,
  };

  constructor(private readonly onAction: (action: ShortcutAction) => void) {}

  apply(config: ShortcutsConfig): Record<ShortcutAction, boolean> {
    globalShortcut.unregisterAll();

    for (const action of ALL_ACTIONS) {
      this.status[action] = false;
    }

    if (!config.globalEnabled) {
      return { ...this.status };
    }

    for (const action of ALL_ACTIONS) {
      const acc = config.keys[action]?.trim();
      if (!acc) {
        this.status[action] = true; // intentionally unbound
        continue;
      }
      try {
        const ok = globalShortcut.register(acc, () => {
          this.onAction(action);
        });
        this.status[action] = ok;
      } catch {
        this.status[action] = false;
      }
    }

    // Best-effort hardware media key bindings so keyboard media keys work even when hidden in tray
    const mediaBindings: Array<[string, ShortcutAction]> = [
      ['MediaPlayPause', 'playPause'],
      ['MediaPreviousTrack', 'prevTrack'],
      ['MediaNextTrack', 'nextTrack'],
    ];
    for (const [key, action] of mediaBindings) {
      try {
        if (!globalShortcut.isRegistered(key)) {
          globalShortcut.register(key, () => this.onAction(action));
        }
      } catch {
        // ignore if OS/another app already owns hardware media key
      }
    }

    return { ...this.status };
  }

  getStatus(): Record<ShortcutAction, boolean> {
    return { ...this.status };
  }

  unregisterAll(): void {
    try {
      globalShortcut.unregisterAll();
    } catch {
      // ignore
    }
  }
}

export class TrayManager {
  private tray: Tray | null = null;
  private playback: PlaybackTrayState = {
    isPlaying: false,
    isMuted: false,
    volume: 0.8,
  };
  private shortcuts: ShortcutsConfig | null = null;
  private desktopLyrics: Pick<DesktopLyricsConfig, 'enabled' | 'locked'> = {
    enabled: false,
    locked: false,
  };

  constructor(
    private readonly callbacks: {
      onShowWindow: () => void;
      onRefreshWindow?: () => void;
      onOpenTab: (tab: NavTab) => void;
      onAction: (action: ShortcutAction) => void;
      onQuit: () => void;
    }
  ) {}

  init(
    iconPath: string,
    shortcuts: ShortcutsConfig,
    desktopLyrics?: Pick<DesktopLyricsConfig, 'enabled' | 'locked'>
  ): void {
    if (this.tray) return;
    this.shortcuts = shortcuts;
    if (desktopLyrics) {
      this.desktopLyrics = { enabled: desktopLyrics.enabled, locked: desktopLyrics.locked };
    }

    let icon = nativeImage.createEmpty();
    if (fs.existsSync(iconPath)) {
      icon = nativeImage.createFromPath(iconPath);
    } else {
      const fallbackPng = path.join(path.dirname(iconPath), 'icon.png');
      if (fs.existsSync(fallbackPng)) {
        icon = nativeImage.createFromPath(fallbackPng).resize({ width: 32, height: 32 });
      }
    }

    this.tray = new Tray(icon);
    this.tray.setToolTip('Lumen Music');
    this.tray.on('click', () => this.callbacks.onShowWindow());
    this.tray.on('double-click', () => this.callbacks.onShowWindow());
    this.rebuildMenu();
  }

  updatePlayback(state: PlaybackTrayState): void {
    this.playback = state;
    if (!this.tray) return;
    const trackDesc = state.title
      ? `${state.title}${state.artist ? ` - ${state.artist}` : ''}`
      : '未在播放';
    const statusText = state.title ? (state.isPlaying ? '正在播放' : '已暂停') : '待机中';
    this.tray.setToolTip(`Lumen Music · ${statusText}\n${trackDesc}`);
    this.rebuildMenu();
  }

  updateShortcuts(shortcuts: ShortcutsConfig): void {
    this.shortcuts = shortcuts;
    this.rebuildMenu();
  }

  updateDesktopLyrics(state: Pick<DesktopLyricsConfig, 'enabled' | 'locked'>): void {
    this.desktopLyrics = { enabled: state.enabled, locked: state.locked };
    this.rebuildMenu();
  }

  private hint(action: ShortcutAction): string {
    if (!this.shortcuts?.globalEnabled) return '';
    const acc = this.shortcuts.keys[action];
    return acc ? `  (${formatAcceleratorLabel(acc)})` : '';
  }

  private rebuildMenu(): void {
    if (!this.tray) return;

    const nowPlayingLabel = this.playback.title
      ? `♪ ${this.playback.title}${this.playback.artist ? ` - ${this.playback.artist}` : ''}`
      : '♪ 暂未播放歌曲';
    const truncatedLabel =
      nowPlayingLabel.length > 34 ? nowPlayingLabel.slice(0, 33) + '…' : nowPlayingLabel;

    const volPct = this.playback.isMuted ? 0 : Math.round(this.playback.volume * 100);

    const menu = Menu.buildFromTemplate([
      {
        label: truncatedLabel,
        click: () => this.callbacks.onShowWindow(),
      },
      { type: 'separator' },
      {
        label: `${this.playback.isPlaying ? '暂停播放' : '开始播放'}${this.hint('playPause')}`,
        click: () => this.callbacks.onAction('playPause'),
      },
      {
        label: `上一首${this.hint('prevTrack')}`,
        click: () => this.callbacks.onAction('prevTrack'),
      },
      {
        label: `下一首${this.hint('nextTrack')}`,
        click: () => this.callbacks.onAction('nextTrack'),
      },
      { type: 'separator' },
      {
        label: `音量 (${this.playback.isMuted ? '静音' : `${volPct}%`})`,
        submenu: [
          {
            label: `增大音量 +10%${this.hint('volumeUp')}`,
            click: () => this.callbacks.onAction('volumeUp'),
          },
          {
            label: `减小音量 -10%${this.hint('volumeDown')}`,
            click: () => this.callbacks.onAction('volumeDown'),
          },
          {
            label: `${this.playback.isMuted ? '取消静音' : '静音'}${this.hint('toggleMute')}`,
            type: 'checkbox',
            checked: this.playback.isMuted,
            click: () => this.callbacks.onAction('toggleMute'),
          },
        ],
      },
      { type: 'separator' },
      {
        label: `显示主窗口${this.hint('toggleWindow')}`,
        click: () => this.callbacks.onShowWindow(),
      },
      {
        label: '刷新主窗口画面',
        click: () =>
          this.callbacks.onRefreshWindow
            ? this.callbacks.onRefreshWindow()
            : this.callbacks.onShowWindow(),
      },
      {
        label: `桌面悬浮歌词${this.hint('toggleDesktopLyrics')}`,
        type: 'checkbox',
        checked: this.desktopLyrics.enabled,
        click: () => this.callbacks.onAction('toggleDesktopLyrics'),
      },
      {
        label: `锁定悬浮歌词（鼠标穿透）${this.hint('toggleDesktopLyricsLock')}`,
        type: 'checkbox',
        checked: this.desktopLyrics.locked,
        enabled: this.desktopLyrics.enabled,
        click: () => this.callbacks.onAction('toggleDesktopLyricsLock'),
      },
      {
        label: '沉浸歌词舞台',
        click: () => {
          this.callbacks.onShowWindow();
          this.callbacks.onOpenTab('lyrics');
        },
      },
      {
        label: '外观与设置',
        click: () => {
          this.callbacks.onShowWindow();
          this.callbacks.onOpenTab('settings');
        },
      },
      { type: 'separator' },
      {
        label: '退出 Lumen Music',
        click: () => this.callbacks.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    if (this.tray) {
      try {
        this.tray.destroy();
      } catch {
        // ignore
      }
      this.tray = null;
    }
  }
}
