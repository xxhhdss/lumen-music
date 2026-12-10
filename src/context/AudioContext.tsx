import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RepeatMode, Track } from '../types/music';
import { AudioDspEngine } from '../utils/audioDsp';
import { DEFAULT_PALETTE, extractPaletteFromImage } from '../utils/colorExtractor';
import { useApp } from './AppContext';

export interface AudioEnergy {
  bass: number; // 0..1
  mid: number; // 0..1
  overall: number; // 0..1
}

interface AudioContextValue {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playTrack: (track: Track, list?: Track[]) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  playNextInQueue: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  getAudioEnergy: () => AudioEnergy;
  getCurrentTime: () => number;
  getAudibleTime: () => number;
  subscribeAudioClock: (
    cb: (isPlaying: boolean, audibleTimeSec: number) => void
  ) => () => void;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);
const AudioTimeContext = createContext<number>(0);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const {
    settings,
    library,
    activeTab,
    documentHidden,
    effectsSleeping,
    updateSettings,
    setPalette,
    setActiveTab,
  } = useApp();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const dspRef = useRef<AudioDspEngine | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const latestAudioFxRef = useRef(settings?.audioFx);
  latestAudioFxRef.current = settings?.audioFx;

  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [playTriggerSeq, setPlayTriggerSeq] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const hydratedSettingsRef = useRef(false);
  const hydratedQueueRef = useRef(false);
  const lastPersistedQueueSigRef = useRef<string>('');
  const lastPersistedTrackIdRef = useRef<string | null>(null);
  const lastPersistedIndexRef = useRef<number>(-1);
  const playHistoryRef = useRef<number[]>([]);
  const clockSubscribersRef = useRef<Set<(isPlaying: boolean, audibleTimeSec: number) => void>>(
    new Set()
  );
  const lastClockHeartbeatRef = useRef<number>(0);

  const currentTrack = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;

  // Initialize audio element once
  if (!audioRef.current) {
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'metadata';
    audioRef.current = el;
  }

  const ensureAnalyser = useCallback(() => {
    const el = audioRef.current;
    if (!el || analyserRef.current) return;
    try {
      const ctx = new window.AudioContext();
      const source = ctx.createMediaElementSource(el);
      const dsp = new AudioDspEngine(ctx);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(dsp.input);
      dsp.output.connect(analyser);
      analyser.connect(ctx.destination);
      dsp.applyConfig(latestAudioFxRef.current);
      webAudioCtxRef.current = ctx;
      dspRef.current = dsp;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch (err) {
      console.warn('[AudioProvider] Web Audio DSP / analyser unavailable:', err);
    }
  }, []);

  // Apply AudioFx DSP updates in real time with smooth click-free parameter ramping
  useEffect(() => {
    if (dspRef.current) {
      dspRef.current.applyConfig(settings?.audioFx);
    }
  }, [settings?.audioFx]);

  // Dispose DSP oscillator cleanly on unmount
  useEffect(() => {
    return () => {
      dspRef.current?.dispose();
      dspRef.current = null;
    };
  }, []);

  // Hydrate volume/shuffle/repeat from settings once
  useEffect(() => {
    if (!settings || hydratedSettingsRef.current) return;
    hydratedSettingsRef.current = true;
    setVolumeState(settings.volume);
    setShuffle(settings.shuffle);
    setRepeat(settings.repeat);
    if (audioRef.current) {
      audioRef.current.volume = settings.volume;
    }
  }, [settings]);

  // Restore persisted playback queue (preserving exact playlist/album/custom order) on startup,
  // and keep queue track metadata synchronized when library covers/tags update.
  useEffect(() => {
    if (library.tracks.length === 0) return;
    const byId = new Map(library.tracks.map((t) => [t.id, t]));

    if (!hydratedQueueRef.current) {
      if (!settings) return;
      hydratedQueueRef.current = true;

      const savedIds = Array.isArray(settings.lastQueueTrackIds) ? settings.lastQueueTrackIds : [];
      const restored: Track[] = [];
      for (const id of savedIds) {
        const t = byId.get(id);
        if (t) restored.push(t);
      }

      if (restored.length > 0) {
        let idx = -1;
        const savedIdx = settings.lastQueueIndex;
        if (
          typeof savedIdx === 'number' &&
          savedIdx >= 0 &&
          savedIdx < restored.length &&
          (!settings.lastPlayedTrackId || restored[savedIdx].id === settings.lastPlayedTrackId)
        ) {
          idx = savedIdx;
        } else if (settings.lastPlayedTrackId) {
          idx = restored.findIndex((t) => t.id === settings.lastPlayedTrackId);
        }
        if (idx < 0) {
          idx = Math.max(0, Math.min(savedIdx >= 0 ? savedIdx : 0, restored.length - 1));
        }

        const restoredTrack = restored[idx];
        lastPersistedQueueSigRef.current = restored.map((t) => t.id).join(',');
        lastPersistedTrackIdRef.current = restoredTrack?.id ?? null;
        lastPersistedIndexRef.current = idx;
        setQueue(restored);
        setQueueIndex(idx);
        return;
      }

      if (settings.lastPlayedTrackId) {
        const idx = library.tracks.findIndex((t) => t.id === settings.lastPlayedTrackId);
        if (idx >= 0) {
          lastPersistedQueueSigRef.current = library.tracks.map((t) => t.id).join(',');
          lastPersistedTrackIdRef.current = library.tracks[idx].id;
          lastPersistedIndexRef.current = idx;
          setQueue(library.tracks);
          setQueueIndex(idx);
        }
      }
      return;
    }

    setQueue((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((t) => byId.get(t.id) ?? t);
    });
  }, [library.tracks, settings]);

  // Persist playback queue order & current track index so restarting resumes in exact playlist/queue order
  useEffect(() => {
    if (!hydratedQueueRef.current || !settings) return;

    const ids = queue.map((t) => t.id);
    const sig = ids.join(',');
    const activeId = currentTrack?.id ?? null;
    const activeIdx = queueIndex;

    const queueChanged = sig !== lastPersistedQueueSigRef.current;
    const posChanged =
      activeId !== lastPersistedTrackIdRef.current || activeIdx !== lastPersistedIndexRef.current;

    if (!queueChanged && !posChanged) return;

    lastPersistedQueueSigRef.current = sig;
    lastPersistedTrackIdRef.current = activeId;
    lastPersistedIndexRef.current = activeIdx;

    if (queueChanged) {
      void updateSettings({
        lastPlayedTrackId: activeId,
        lastQueueTrackIds: ids,
        lastQueueIndex: activeIdx,
      });
    } else {
      void updateSettings({
        lastPlayedTrackId: activeId,
        lastQueueIndex: activeIdx,
      });
    }
  }, [queue, queueIndex, currentTrack?.id, settings, updateSettings]);

  // Extract palette & optionally auto-fetch cover whenever current track changes
  useEffect(() => {
    let cancelled = false;
    if (!currentTrack) {
      setPalette(DEFAULT_PALETTE);
      return;
    }

    (async () => {
      let coverUrl = currentTrack.coverUrl;
      if (!coverUrl && settings?.autoFetchCovers) {
        coverUrl = await window.lumen.fetchMissingCover(currentTrack.id);
      }
      if (cancelled) return;
      const pal = await extractPaletteFromImage(coverUrl);
      if (!cancelled) setPalette(pal);
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.coverUrl, settings?.autoFetchCovers, setPalette]);

  // Load audio source when currentTrack or explicit playTriggerSeq changes
  const lastLoadedIdRef = useRef<string | null>(null);
  const lastLoadedSeqRef = useRef<number>(-1);
  const shouldAutoplayRef = useRef(false);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !currentTrack) return;
    if (
      lastLoadedIdRef.current === currentTrack.id &&
      lastLoadedSeqRef.current === playTriggerSeq
    ) {
      return;
    }

    lastLoadedIdRef.current = currentTrack.id;
    lastLoadedSeqRef.current = playTriggerSeq;
    el.src = window.lumen.getAudioUrl(currentTrack.filePath);
    el.load();
    setCurrentTime(0);
    setDuration(currentTrack.duration || 0);

    if (shouldAutoplayRef.current) {
      ensureAnalyser();
      if (webAudioCtxRef.current?.state === 'suspended') {
        void webAudioCtxRef.current.resume();
      }
      el.play().catch((err) => console.warn('[AudioProvider] Play rejected:', err));
    }

    // Update Windows Media Session metadata
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: currentTrack.coverUrl ? [{ src: currentTrack.coverUrl }] : [],
      });
    }
  }, [currentTrack, playTriggerSeq, ensureAnalyser]);

  const advanceTrack = useCallback(
    (fromTrackEnded: boolean) => {
      if (queue.length === 0) return;
      shouldAutoplayRef.current = true;

      if (fromTrackEnded && repeat === 'one' && audioRef.current) {
        ensureAnalyser();
        if (webAudioCtxRef.current?.state === 'suspended') {
          void webAudioCtxRef.current.resume();
        }
        audioRef.current.currentTime = 0;
        setCurrentTime(0);
        void audioRef.current.play();
        return;
      }

      if (queue.length === 1) {
        if (repeat === 'off' && fromTrackEnded) {
          setIsPlaying(false);
          return;
        }
        if (audioRef.current) {
          ensureAnalyser();
          if (webAudioCtxRef.current?.state === 'suspended') {
            void webAudioCtxRef.current.resume();
          }
          audioRef.current.currentTime = 0;
          setCurrentTime(0);
          void audioRef.current.play();
        }
        return;
      }

      if (queueIndex >= 0 && queueIndex < queue.length) {
        const hist = playHistoryRef.current;
        if (hist[hist.length - 1] !== queueIndex) {
          hist.push(queueIndex);
          if (hist.length > 200) hist.shift();
        }
      }

      if (shuffle) {
        let nextIdx = queueIndex;
        while (nextIdx === queueIndex) {
          nextIdx = Math.floor(Math.random() * queue.length);
        }
        lastLoadedIdRef.current = null;
        setQueueIndex(nextIdx);
        setPlayTriggerSeq((s) => s + 1);
        return;
      }

      if (queueIndex + 1 < queue.length) {
        lastLoadedIdRef.current = null;
        setQueueIndex(queueIndex + 1);
        setPlayTriggerSeq((s) => s + 1);
      } else if (repeat !== 'off' || !fromTrackEnded) {
        lastLoadedIdRef.current = null;
        setQueueIndex(0);
        setPlayTriggerSeq((s) => s + 1);
      } else {
        setIsPlaying(false);
      }
    },
    [queue.length, queueIndex, repeat, shuffle, ensureAnalyser]
  );

  const next = useCallback(() => {
    advanceTrack(false);
  }, [advanceTrack]);

  const prev = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;

    if (queue.length === 0) {
      if (library.tracks.length > 0) {
        hydratedQueueRef.current = true;
        shouldAutoplayRef.current = true;
        lastLoadedIdRef.current = null;
        playHistoryRef.current = [];
        setQueue(library.tracks);
        setQueueIndex(0);
        setPlayTriggerSeq((s) => s + 1);
      }
      return;
    }

    shouldAutoplayRef.current = true;

    if (queue.length === 1) {
      ensureAnalyser();
      if (webAudioCtxRef.current?.state === 'suspended') {
        void webAudioCtxRef.current.resume();
      }
      el.currentTime = 0;
      setCurrentTime(0);
      el.play().catch((err) => console.warn('[AudioProvider] Prev replay failed:', err));
      return;
    }

    // In shuffle mode, pop the real previously played track from history when available
    if (shuffle) {
      while (playHistoryRef.current.length > 0) {
        const histIdx = playHistoryRef.current.pop()!;
        if (histIdx >= 0 && histIdx < queue.length && histIdx !== queueIndex) {
          lastLoadedIdRef.current = null;
          setQueueIndex(histIdx);
          setPlayTriggerSeq((s) => s + 1);
          return;
        }
      }
    }

    // Always switch directly to the previous track (no >3.5s seek trap)
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    lastLoadedIdRef.current = null;
    setQueueIndex(prevIdx);
    setPlayTriggerSeq((s) => s + 1);
  }, [queue.length, queueIndex, shuffle, library.tracks, ensureAnalyser]);

  // Wire audio element events
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onLoadedMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    const onEnded = () => advanceTrack(true);

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('loadedmetadata', onLoadedMeta);
    el.addEventListener('ended', onEnded);

    return () => {
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('loadedmetadata', onLoadedMeta);
      el.removeEventListener('ended', onEnded);
    };
  }, [advanceTrack]);

  // Adaptive currentTime polling isolated into AudioTimeContext:
  // - 0 updates when paused, hidden in tray, or unfocused (unless second-monitor keepLyricsOnBlur is enabled)
  // - 5fps interval on non-lyrics views (scrubber only)
  // - 8fps interval on lyrics view without word-by-word; 30-45fps throttled rAF when word-by-word is active
  const wordByWordMode = settings?.lyrics?.wordByWordMode ?? 'sweep';
  const keepLyricsOnBlur = settings?.performance?.keepLyricsOnBlur ?? false;
  const gameMode = settings?.performance?.gameMode ?? false;

  const getAudibleTime = useCallback((): number => {
    const el = audioRef.current;
    if (!el) return 0;
    const raw = el.currentTime;
    if (el.paused) return raw;
    const ctx = webAudioCtxRef.current;
    if (!ctx) return raw;
    // Compensate for Web Audio DSP + OS audio output buffer latency so lyrics align with audible sound
    const baseLat = typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency) ? ctx.baseLatency : 0;
    const outLat = typeof ctx.outputLatency === 'number' && Number.isFinite(ctx.outputLatency) ? ctx.outputLatency : 0;
    const totalLatency = Math.max(0, Math.min(0.35, baseLat + outLat));
    return Math.max(0, raw - totalLatency);
  }, []);

  const emitClockNow = useCallback(
    (forcePlaying?: boolean, overrideTime?: number) => {
      if (clockSubscribersRef.current.size === 0) return;
      const el = audioRef.current;
      const playing = forcePlaying ?? Boolean(el && !el.paused);
      const timeSec = overrideTime ?? getAudibleTime();
      lastClockHeartbeatRef.current = performance.now();
      for (const cb of clockSubscribersRef.current) {
        cb(playing, timeSec);
      }
    },
    [getAudibleTime]
  );

  const subscribeAudioClock = useCallback(
    (cb: (isPlaying: boolean, audibleTimeSec: number) => void) => {
      clockSubscribersRef.current.add(cb);
      return () => {
        clockSubscribersRef.current.delete(cb);
      };
    },
    []
  );

  // Wire lightweight clock heartbeats for external consumers (e.g. desktop floating lyrics)
  // Uses native <audio> events so sync continues accurately even when main window is hidden in tray.
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onPlay = () => emitClockNow(true);
    const onPause = () => emitClockNow(false);
    const onSeeked = () => emitClockNow();
    const onTimeUpdate = () => {
      if (clockSubscribersRef.current.size === 0) return;
      const now = performance.now();
      if (now - lastClockHeartbeatRef.current >= 1000) {
        emitClockNow();
      }
    };

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('timeupdate', onTimeUpdate);
    return () => {
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [emitClockNow]);

  useEffect(() => {
    const syncNow = () => {
      if (audioRef.current) {
        setCurrentTime(getAudibleTime());
      }
    };

    if (!isPlaying) return;
    if (documentHidden) return;

    const isLyricsView = activeTab === 'lyrics';

    // When unfocused & sleeping: either stop completely (0 GPU/CPU/DWM frames) or keep lightweight lyrics
    if (effectsSleeping) {
      if (!keepLyricsOnBlur || !isLyricsView) {
        return;
      }
      syncNow();
      const intervalMs = wordByWordMode !== 'off' ? 100 : 250;
      const timerId = window.setInterval(syncNow, intervalMs);
      return () => window.clearInterval(timerId);
    }

    // Active & focused: immediately snap to exact playback position on wakeup / tab change
    syncNow();

    if (!isLyricsView) {
      // Only PlayerBar scrubber subscribes; 5fps is plenty smooth and uses ~0% CPU
      const timerId = window.setInterval(syncNow, 200);
      return () => window.clearInterval(timerId);
    }

    if (wordByWordMode === 'off') {
      const timerId = window.setInterval(syncNow, 120);
      return () => window.clearInterval(timerId);
    }

    // Smooth word-by-word lyrics capped to 30fps (gameMode) or 45fps (normal) instead of 144-240fps
    const minIntervalMs = gameMode ? 1000 / 30 : 1000 / 45;
    let rafId = 0;
    let lastEmit = performance.now();
    const tick = (now: number) => {
      if (now - lastEmit >= minIntervalMs) {
        lastEmit = now;
        if (audioRef.current) {
          setCurrentTime(getAudibleTime());
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, documentHidden, effectsSleeping, keepLyricsOnBlur, activeTab, wordByWordMode, gameMode, getAudibleTime]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (!currentTrack) {
      if (library.tracks.length > 0) {
        hydratedQueueRef.current = true;
        shouldAutoplayRef.current = true;
        lastLoadedIdRef.current = null;
        setQueue(library.tracks);
        setQueueIndex(0);
      }
      return;
    }
    ensureAnalyser();
    if (webAudioCtxRef.current?.state === 'suspended') {
      void webAudioCtxRef.current.resume();
    }
    if (el.paused) {
      shouldAutoplayRef.current = true;
      el.play().catch((err) => console.warn('[AudioProvider] Play failed:', err));
    } else {
      shouldAutoplayRef.current = false;
      el.pause();
    }
  }, [currentTrack, library.tracks, ensureAnalyser]);

  const seek = useCallback(
    (seconds: number) => {
      const el = audioRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(seconds, el.duration || duration || 0));
      el.currentTime = clamped;
      setCurrentTime(clamped);
      emitClockNow(!el.paused, clamped);
    },
    [duration, emitClockNow]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      setIsMuted(clamped === 0);
      if (audioRef.current) {
        audioRef.current.volume = clamped;
        audioRef.current.muted = clamped === 0;
      }
      void updateSettings({ volume: clamped });
    },
    [updateSettings]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prevMuted) => {
      const nextMuted = !prevMuted;
      if (audioRef.current) {
        audioRef.current.muted = nextMuted;
      }
      return nextMuted;
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prevVal) => {
      const nextVal = !prevVal;
      void updateSettings({ shuffle: nextVal });
      return nextVal;
    });
  }, [updateSettings]);

  const cycleRepeat = useCallback(() => {
    setRepeat((prevVal) => {
      const nextVal: RepeatMode =
        prevVal === 'all' ? 'one' : prevVal === 'one' ? 'off' : 'all';
      void updateSettings({ repeat: nextVal });
      return nextVal;
    });
  }, [updateSettings]);

  const playTrack = useCallback((track: Track, list?: Track[]) => {
    hydratedQueueRef.current = true;
    shouldAutoplayRef.current = true;
    lastLoadedIdRef.current = null;
    playHistoryRef.current = [];
    if (list && list.length > 0) {
      const idx = list.findIndex((t) => t.id === track.id);
      setQueue(list);
      setQueueIndex(idx >= 0 ? idx : 0);
    } else {
      setQueue([track]);
      setQueueIndex(0);
    }
    setPlayTriggerSeq((s) => s + 1);
  }, []);

  const playQueue = useCallback((tracks: Track[], startIndex = 0) => {
    if (tracks.length === 0) return;
    hydratedQueueRef.current = true;
    shouldAutoplayRef.current = true;
    lastLoadedIdRef.current = null;
    playHistoryRef.current = [];
    setQueue(tracks);
    setQueueIndex(Math.max(0, Math.min(startIndex, tracks.length - 1)));
    setPlayTriggerSeq((s) => s + 1);
  }, []);

  const playNextInQueue = useCallback((track: Track) => {
    hydratedQueueRef.current = true;
    setQueue((prevQueue) => {
      if (prevQueue.length === 0) {
        shouldAutoplayRef.current = true;
        setQueueIndex(0);
        return [track];
      }
      const copy = [...prevQueue];
      copy.splice(queueIndex + 1, 0, track);
      return copy;
    });
  }, [queueIndex]);

  const addToQueue = useCallback((track: Track) => {
    hydratedQueueRef.current = true;
    setQueue((prevQueue) => {
      if (prevQueue.length === 0) {
        shouldAutoplayRef.current = true;
        setQueueIndex(0);
        return [track];
      }
      return [...prevQueue, track];
    });
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      hydratedQueueRef.current = true;
      setQueue((prevQueue) => {
        if (index < 0 || index >= prevQueue.length) return prevQueue;
        const nextQueue = prevQueue.filter((_, i) => i !== index);
        if (index < queueIndex) {
          setQueueIndex((i) => Math.max(0, i - 1));
        } else if (index === queueIndex) {
          lastLoadedIdRef.current = null;
          if (nextQueue.length === 0) {
            setQueueIndex(-1);
            audioRef.current?.pause();
          } else {
            setQueueIndex(Math.min(index, nextQueue.length - 1));
          }
        }
        return nextQueue;
      });
    },
    [queueIndex]
  );

  // Keep latest playback actions in a ref so IPC & MediaSession listeners stay permanently attached
  // without teardown/re-subscribe gaps during rapid track skipping
  const actionsRef = useRef({
    togglePlay,
    prev,
    next,
    setVolume,
    volume,
    toggleMute,
  });
  actionsRef.current = {
    togglePlay,
    prev,
    next,
    setVolume,
    volume,
    toggleMute,
  };

  // Media Session handlers (registered once)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => actionsRef.current.togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => actionsRef.current.togglePlay());
    navigator.mediaSession.setActionHandler('previoustrack', () => actionsRef.current.prev());
    navigator.mediaSession.setActionHandler('nexttrack', () => actionsRef.current.next());
  }, []);

  // Sync live playback state to Electron System Tray tooltip & menu
  useEffect(() => {
    window.lumen.syncPlaybackState({
      title: currentTrack?.title,
      artist: currentTrack?.artist,
      isPlaying,
      isMuted,
      volume,
    });
  }, [currentTrack?.title, currentTrack?.artist, isPlaying, isMuted, volume]);

  // Handle Electron global shortcuts & System Tray menu commands (registered once)
  useEffect(() => {
    return window.lumen.onGlobalAction((action) => {
      const a = actionsRef.current;
      switch (action) {
        case 'playPause':
          a.togglePlay();
          break;
        case 'prevTrack':
          a.prev();
          break;
        case 'nextTrack':
          a.next();
          break;
        case 'volumeUp':
          a.setVolume(a.volume + 0.1);
          break;
        case 'volumeDown':
          a.setVolume(a.volume - 0.1);
          break;
        case 'toggleMute':
          a.toggleMute();
          break;
      }
    });
  }, []);

  // Global in-app keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.dataset?.shortcutRecorder === 'true')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight' && e.ctrlKey && !e.altKey) {
        e.preventDefault();
        next();
      } else if (e.code === 'ArrowLeft' && e.ctrlKey && !e.altKey) {
        e.preventDefault();
        prev();
      } else if (e.code === 'ArrowRight' && !e.altKey && !e.ctrlKey) {
        e.preventDefault();
        seek((audioRef.current?.currentTime ?? 0) + 5);
      } else if (e.code === 'ArrowLeft' && !e.altKey && !e.ctrlKey) {
        e.preventDefault();
        seek((audioRef.current?.currentTime ?? 0) - 5);
      } else if (e.code === 'ArrowUp' && !e.altKey) {
        e.preventDefault();
        setVolume(volume + 0.05);
      } else if (e.code === 'ArrowDown' && !e.altKey) {
        e.preventDefault();
        setVolume(volume - 0.05);
      } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.altKey) {
        toggleMute();
      } else if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.altKey) {
        setActiveTab('lyrics');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, next, prev, seek, setVolume, volume, toggleMute, setActiveTab]);

  const getAudioEnergy = useCallback((): AudioEnergy => {
    const analyser = analyserRef.current;
    const data = freqDataRef.current;
    if (!analyser || !data || !audioRef.current || audioRef.current.paused) {
      return { bass: 0, mid: 0, overall: 0 };
    }
    analyser.getByteFrequencyData(data);
    let bassSum = 0;
    for (let i = 0; i < 10; i++) bassSum += data[i];
    let midSum = 0;
    for (let i = 10; i < 42; i++) midSum += data[i];
    let totalSum = 0;
    for (let i = 0; i < 64; i++) totalSum += data[i];
    return {
      bass: bassSum / (10 * 255),
      mid: midSum / (32 * 255),
      overall: totalSum / (64 * 255),
    };
  }, []);

  const getCurrentTime = useCallback(() => audioRef.current?.currentTime ?? 0, []);

  const contextValue = useMemo<AudioContextValue>(
    () => ({
      currentTrack,
      queue,
      queueIndex,
      isPlaying,
      duration,
      volume,
      isMuted,
      shuffle,
      repeat,
      playTrack,
      playQueue,
      playNextInQueue,
      addToQueue,
      removeFromQueue,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      getAudioEnergy,
      getCurrentTime,
      getAudibleTime,
      subscribeAudioClock,
    }),
    [
      currentTrack,
      queue,
      queueIndex,
      isPlaying,
      duration,
      volume,
      isMuted,
      shuffle,
      repeat,
      playTrack,
      playQueue,
      playNextInQueue,
      addToQueue,
      removeFromQueue,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      getAudioEnergy,
      getCurrentTime,
      getAudibleTime,
      subscribeAudioClock,
    ]
  );

  return (
    <AudioPlayerContext.Provider value={contextValue}>
      <AudioTimeContext.Provider value={currentTime}>{children}</AudioTimeContext.Provider>
    </AudioPlayerContext.Provider>
  );
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudio must be used inside AudioProvider');
  return ctx;
}

export function useAudioTime(): number {
  return useContext(AudioTimeContext);
}
