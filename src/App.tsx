import { useEffect } from 'react';
import { AudioFxPopover } from './components/AudioFxPopover';
import { BackgroundLayer } from './components/BackgroundLayer';
import { DesktopLyricsSyncBridge } from './components/DesktopLyricsSyncBridge';
import { FlowingLightCanvas } from './components/FlowingLightCanvas';
import { LyricsControlsPopover } from './components/LyricsControlsPopover';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistModal } from './components/PlaylistModal';
import { QueueDrawer } from './components/QueueDrawer';
import { Sidebar } from './components/Sidebar';
import { StarfieldCanvas } from './components/StarfieldCanvas';
import { TitleBar } from './components/TitleBar';
import { AppProvider, useApp } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';
import { LyricsProvider } from './context/LyricsContext';
import { applyThemeVariables } from './utils/themePresets';
import { AlbumsView } from './views/AlbumsView';
import { ArtistsView } from './views/ArtistsView';
import { LibraryView } from './views/LibraryView';
import { LyricsStageView } from './views/LyricsStageView';
import { PlaylistView } from './views/PlaylistView';
import { SettingsView } from './views/SettingsView';

function PlayerShell() {
  const { settings, palette, activeTab, effectsSleeping, displayState, toggleFullscreen, queueOpen } =
    useApp();

  useEffect(() => {
    if (settings) {
      applyThemeVariables(settings, palette);
    }
  }, [settings, palette]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.effectsSleeping = effectsSleeping ? 'true' : 'false';
    root.dataset.gameMode = settings?.performance?.gameMode ? 'true' : 'false';
    root.dataset.fullscreen = displayState.isFullscreen ? 'true' : 'false';
    root.dataset.maximized = displayState.isMaximized ? 'true' : 'false';
  }, [
    effectsSleeping,
    settings?.performance?.gameMode,
    displayState.isFullscreen,
    displayState.isMaximized,
  ]);

  // Allow Escape to exit fullscreen cleanly when no input/recorder/popover is active
  useEffect(() => {
    if (!displayState.isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.dataset.shortcutRecorder === 'true')
      ) {
        return;
      }
      if (
        queueOpen ||
        document.querySelector(
          '.lyrics-popover, .audiofx-popover, .playlist-modal, .candidate-modal'
        )
      ) {
        return;
      }
      void toggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [displayState.isFullscreen, queueOpen, toggleFullscreen]);

  const isLyricsStage = activeTab === 'lyrics';

  return (
    <div className="app-shell">
      <BackgroundLayer />
      <FlowingLightCanvas />
      <StarfieldCanvas />

      <div className="app-chrome">
        <TitleBar />

        <div className="app-body">
          <Sidebar />

          <main
            className={`main-stage surface-module surface-content ${
              isLyricsStage ? 'main-stage--transparent' : ''
            }`}
          >
            {activeTab === 'songs' && <LibraryView />}
            {activeTab === 'albums' && <AlbumsView />}
            {activeTab === 'artists' && <ArtistsView />}
            {activeTab === 'playlists' && <PlaylistView />}
            {activeTab === 'lyrics' && <LyricsStageView />}
            {activeTab === 'settings' && <SettingsView />}
          </main>

          <QueueDrawer />
        </div>

        <PlayerBar />
      </div>

      <LyricsControlsPopover />
      <AudioFxPopover />
      <PlaylistModal />
      <DesktopLyricsSyncBridge />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AudioProvider>
        <LyricsProvider>
          <PlayerShell />
        </LyricsProvider>
      </AudioProvider>
    </AppProvider>
  );
}
