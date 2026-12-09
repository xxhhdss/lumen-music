import { useCallback, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import { useLyrics } from '../context/LyricsContext';
import type { DesktopLyricsSyncPayload } from '../types/music';

/**
 * Keeps the independent floating desktop lyrics window synchronized with
 * the main renderer's playback clock, lyrics, offsets, and album color palette.
 * Uses anchor-based clock heartbeats (~1Hz while playing) so the floating lyrics
 * run smoothly at 30-45fps even when the main window is minimized or hidden in tray.
 */
export function DesktopLyricsSyncBridge() {
  const { settings, palette } = useApp();
  const { currentTrack, isPlaying, duration, getAudibleTime, subscribeAudioClock } = useAudio();
  const { lyrics } = useLyrics();

  const desktopEnabled = Boolean(settings?.desktopLyrics?.enabled);
  const wordByWordMode = settings?.lyrics?.wordByWordMode ?? 'sweep';
  const globalOffsetMs = settings?.lyrics?.globalOffsetMs ?? 0;
  const accentColor = settings?.accentColor ?? '#fa2d48';
  const pal0 = palette.primary[0];
  const pal1 = palette.primary[1];
  const pal2 = palette.primary[2];

  const pushFullState = useCallback(() => {
    const payload: DesktopLyricsSyncPayload = {
      track: currentTrack
        ? {
            id: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            duration: duration || currentTrack.duration || 0,
          }
        : null,
      lyrics,
      isPlaying,
      anchorTimeSec: getAudibleTime(),
      anchorWallMs: Date.now(),
      wordByWordMode,
      globalOffsetMs,
      accentColor,
      palettePrimary: [pal0, pal1, pal2],
    };
    window.lumen.syncDesktopLyricsState(payload);
  }, [
    currentTrack,
    duration,
    lyrics,
    isPlaying,
    getAudibleTime,
    wordByWordMode,
    globalOffsetMs,
    accentColor,
    pal0,
    pal1,
    pal2,
  ]);

  // Keep main-process cached snapshot warm & push whenever track/lyrics/play/offset/palette changes
  useEffect(() => {
    pushFullState();
  }, [pushFullState, desktopEnabled]);

  // Respond immediately if the floating window opens and requests an initial snapshot
  useEffect(() => {
    return window.lumen.onDesktopLyricsRequestSync(() => {
      pushFullState();
    });
  }, [pushFullState]);

  // Stream lightweight clock anchor updates only while floating lyrics are open
  useEffect(() => {
    if (!desktopEnabled) return;
    return subscribeAudioClock((playing, audibleTimeSec) => {
      window.lumen.syncDesktopLyricsClock({
        isPlaying: playing,
        anchorTimeSec: audibleTimeSec,
        anchorWallMs: Date.now(),
      });
    });
  }, [desktopEnabled, subscribeAudioClock]);

  return null;
}
