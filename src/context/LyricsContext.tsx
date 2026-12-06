import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { LyricCandidate, TrackLyrics } from '../types/music';
import { useApp } from './AppContext';
import { useAudio } from './AudioContext';

interface LyricsContextValue {
  lyrics: TrackLyrics | null;
  loading: boolean;
  translating: boolean;
  pickerOpen: boolean;
  setPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  popoverOpen: boolean;
  setPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  searchingCands: boolean;
  candidates: LyricCandidate[];
  customQuery: string;
  setCustomQuery: (q: string) => void;
  applyingUid: string | null;
  toastMsg: string | null;
  showToast: (msg: string) => void;
  openCandidatePicker: () => Promise<void>;
  searchCustomCandidates: (query?: string) => Promise<void>;
  applyCandidate: (cand: LyricCandidate) => Promise<void>;
  refetchOnline: () => Promise<void>;
  translateNow: () => Promise<void>;
  importLrc: () => Promise<void>;
  exportLrc: () => Promise<void>;
  adjustOffset: (deltaMs: number) => Promise<void>;
  resetOffset: () => Promise<void>;
}

const LyricsContext = createContext<LyricsContextValue | null>(null);

export function LyricsProvider({ children }: { children: React.ReactNode }) {
  const { settings, updateSettings, setActiveTab } = useApp();
  const { currentTrack } = useAudio();

  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searchingCands, setSearchingCands] = useState(false);
  const [candidates, setCandidates] = useState<LyricCandidate[]>([]);
  const [customQuery, setCustomQuery] = useState('');
  const [applyingUid, setApplyingUid] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  // Load lyrics whenever current track changes
  useEffect(() => {
    let cancelled = false;
    setPickerOpen(false);
    setCandidates([]);

    if (!currentTrack) {
      setLyrics(null);
      setCustomQuery('');
      return;
    }

    setCustomQuery(`${currentTrack.title} ${currentTrack.artists[0] || currentTrack.artist}`);
    setLoading(true);
    setLyrics(null);
    window.lumen
      .getLyrics(currentTrack.id, false)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const openCandidatePicker = useCallback(async () => {
    if (!currentTrack) return;
    setPopoverOpen(false);
    setActiveTab('lyrics');
    setPickerOpen(true);
    setSearchingCands(true);
    try {
      const list = await window.lumen.searchLyricCandidates(currentTrack.id);
      setCandidates(list);
    } finally {
      setSearchingCands(false);
    }
  }, [currentTrack, setActiveTab]);

  const searchCustomCandidates = useCallback(
    async (overrideQuery?: string) => {
      if (!currentTrack) return;
      const q = (overrideQuery ?? customQuery).trim();
      if (!q) return;
      setSearchingCands(true);
      try {
        const list = await window.lumen.searchLyricCandidates(currentTrack.id, q);
        setCandidates(list);
      } finally {
        setSearchingCands(false);
      }
    },
    [currentTrack, customQuery]
  );

  const applyCandidate = useCallback(
    async (cand: LyricCandidate) => {
      if (!currentTrack) return;
      setApplyingUid(cand.uid);
      try {
        const res = await window.lumen.applyLyricCandidate(currentTrack.id, cand);
        setLyrics(res);
        setPickerOpen(false);
        showToast(`已切换歌词：${cand.title}`);
      } finally {
        setApplyingUid(null);
      }
    },
    [currentTrack, showToast]
  );

  const refetchOnline = useCallback(async () => {
    if (!currentTrack) return;
    setLoading(true);
    try {
      const res = await window.lumen.getLyrics(currentTrack.id, true);
      setLyrics(res);
      if (res.lines.length > 0) {
        showToast('已重新匹配同步歌词');
      } else {
        showToast('未自动命中合适歌词，可点「换歌词」手动搜索');
      }
    } finally {
      setLoading(false);
    }
  }, [currentTrack, showToast]);

  const translateNow = useCallback(async () => {
    if (!currentTrack) return;
    setTranslating(true);
    try {
      const res = await window.lumen.translateLyrics(currentTrack.id);
      setLyrics(res);
      if (settings && !settings.lyrics.showTranslation) {
        await updateSettings({
          lyrics: { ...settings.lyrics, showTranslation: true },
        });
      }
      showToast('歌词翻译已更新并缓存');
    } finally {
      setTranslating(false);
    }
  }, [currentTrack, settings, updateSettings, showToast]);

  const importLrc = useCallback(async () => {
    if (!currentTrack) return;
    const file = await window.lumen.pickLrcFile();
    if (!file) return;
    setLoading(true);
    try {
      const res = await window.lumen.importLrcForTrack(currentTrack.id, file);
      setLyrics(res);
      setPopoverOpen(false);
      showToast('已导入本地 LRC 歌词');
    } finally {
      setLoading(false);
    }
  }, [currentTrack, showToast]);

  const exportLrc = useCallback(async () => {
    if (!currentTrack) return;
    const res = await window.lumen.exportLyricsToLocalLrc(currentTrack.id);
    if (res.ok && res.filePath) {
      const name = res.filePath.split(/[\\/]/).pop();
      showToast(`已保存至同目录：${name}`);
    } else {
      showToast(res.error || '保存 LRC 失败');
    }
  }, [currentTrack, showToast]);

  const adjustOffset = useCallback(
    async (deltaMs: number) => {
      if (!currentTrack || !lyrics) return;
      const nextOffset = (lyrics.offsetMs || 0) + deltaMs;
      const updated = await window.lumen.saveLyricsOffset(currentTrack.id, nextOffset);
      setLyrics(updated);
    },
    [currentTrack, lyrics]
  );

  const resetOffset = useCallback(async () => {
    if (!currentTrack || !lyrics) return;
    const updated = await window.lumen.saveLyricsOffset(currentTrack.id, 0);
    setLyrics(updated);
  }, [currentTrack, lyrics]);

  return (
    <LyricsContext.Provider
      value={{
        lyrics,
        loading,
        translating,
        pickerOpen,
        setPickerOpen,
        popoverOpen,
        setPopoverOpen,
        searchingCands,
        candidates,
        customQuery,
        setCustomQuery,
        applyingUid,
        toastMsg,
        showToast,
        openCandidatePicker,
        searchCustomCandidates,
        applyCandidate,
        refetchOnline,
        translateNow,
        importLrc,
        exportLrc,
        adjustOffset,
        resetOffset,
      }}
    >
      {children}
    </LyricsContext.Provider>
  );
}

export function useLyrics(): LyricsContextValue {
  const ctx = useContext(LyricsContext);
  if (!ctx) throw new Error('useLyrics must be used inside LyricsProvider');
  return ctx;
}
