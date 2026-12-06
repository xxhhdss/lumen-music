import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderOpen,
  Link2,
  ListMusic,
  ListPlus,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CoverArt } from '../components/CoverArt';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { Track } from '../types/music';
import { formatAudioSpec, formatTime, formatTotalDuration } from '../utils/format';

export function PlaylistView() {
  const {
    library,
    playlists,
    activePlaylistId,
    setPlaylistModal,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTrack,
  } = useApp();
  const {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    shuffle,
    toggleShuffle,
    playQueue,
    playNextInQueue,
    togglePlay,
  } = useAudio();

  const [filterQuery, setFilterQuery] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? playlists[0] ?? null,
    [playlists, activePlaylistId]
  );

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of library.tracks) map.set(t.id, t);
    return map;
  }, [library.tracks]);

  // Resolve tracks STRICTLY in playlist.trackIds order (index 0 .. N-1)
  const orderedEntries = useMemo(() => {
    if (!activePlaylist) {
      return [] as Array<{ track: Track; originalIndex: number; orderedIndex: number }>;
    }
    const list: Array<{ track: Track; originalIndex: number; orderedIndex: number }> = [];
    activePlaylist.trackIds.forEach((id, idx) => {
      const t = trackMap.get(id);
      if (t) list.push({ track: t, originalIndex: idx, orderedIndex: list.length });
    });
    return list;
  }, [activePlaylist, trackMap]);

  const orderedTracks = useMemo(() => orderedEntries.map((e) => e.track), [orderedEntries]);

  const filteredEntries = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return orderedEntries;
    return orderedEntries.filter(
      ({ track }) =>
        track.title.toLowerCase().includes(q) ||
        track.artist.toLowerCase().includes(q) ||
        track.album.toLowerCase().includes(q)
    );
  }, [orderedEntries, filterQuery]);

  const mosaicCovers = useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    for (const t of orderedTracks) {
      if (t.coverUrl && !seen.has(t.coverUrl)) {
        seen.add(t.coverUrl);
        urls.push(t.coverUrl);
        if (urls.length >= 4) break;
      }
    }
    return urls;
  }, [orderedTracks]);

  const isQueueSyncedToPlaylist = useMemo(() => {
    if (queue.length !== orderedTracks.length || orderedTracks.length === 0) return false;
    if (queue[0]?.id !== orderedTracks[0]?.id) return false;
    if (queue[queue.length - 1]?.id !== orderedTracks[orderedTracks.length - 1]?.id) return false;
    if (queueIndex >= 0 && queueIndex < orderedTracks.length) {
      return queue[queueIndex]?.id === orderedTracks[queueIndex]?.id;
    }
    return true;
  }, [queue, queueIndex, orderedTracks]);

  if (!activePlaylist) {
    return (
      <div className="view-empty">
        <div className="empty-card surface-module surface-overlay">
          <div className="empty-card__icon">
            <ListMusic size={28} />
          </div>
          <h2>创建你的专属歌单</h2>
          <p>
            可以把本地歌曲自由分类到不同歌单里，也可以一键导入 QQ 音乐公开歌单链接并严格保留原曲目顺序。
          </p>
          <div className="empty-card__actions">
            <button
              className="btn-primary"
              onClick={() => setPlaylistModal({ mode: 'create' })}
            >
              <Plus size={15} />
              新建歌单
            </button>
            <button
              className="btn-glass"
              onClick={() => setPlaylistModal({ mode: 'import-qq' })}
            >
              <Link2 size={15} />
              导入 QQ 音乐歌单
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canReorder = filterQuery.trim().length === 0;

  const handlePlayAllSequential = () => {
    if (orderedTracks.length === 0) return;
    if (shuffle) toggleShuffle();
    playQueue(orderedTracks, 0);
  };

  const handlePlayShuffled = () => {
    if (orderedTracks.length === 0) return;
    const copy = [...orderedTracks];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    playQueue(copy, 0);
  };

  const handleRowPlay = (track: Track, orderedIndex: number) => {
    if (currentTrack?.id === track.id && isQueueSyncedToPlaylist && queueIndex === orderedIndex) {
      togglePlay();
    } else {
      playQueue(orderedTracks, orderedIndex);
    }
  };

  const startRename = () => {
    setNameDraft(activePlaylist.name);
    setEditingName(true);
    setConfirmDelete(false);
  };

  const commitRename = async () => {
    const clean = nameDraft.trim();
    setEditingName(false);
    if (clean && clean !== activePlaylist.name) {
      await renamePlaylist(activePlaylist.id, clean);
    }
  };

  return (
    <div className="view-container">
      {/* Playlist Hero Header */}
      <div className="playlist-hero">
        <div className="playlist-cover">
          {mosaicCovers.length >= 4 ? (
            <div className="playlist-cover__mosaic">
              {mosaicCovers.map((url, idx) => (
                <img key={idx} src={url} alt="" loading="lazy" />
              ))}
            </div>
          ) : mosaicCovers.length >= 1 ? (
            <CoverArt src={mosaicCovers[0]} alt={activePlaylist.name} size={172} radius={16} elevated />
          ) : (
            <div className="playlist-cover__placeholder">
              <ListMusic size={48} />
            </div>
          )}
        </div>

        <div className="playlist-hero__info">
          {editingName ? (
            <form
              className="playlist-rename-form"
              onSubmit={(e) => {
                e.preventDefault();
                void commitRename();
              }}
            >
              <input
                type="text"
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingName(false);
                }}
              />
              <button type="submit" className="btn-primary" style={{ padding: '6px 12px' }}>
                <Check size={14} />
                保存
              </button>
              <button
                type="button"
                className="btn-glass"
                style={{ padding: '6px 10px' }}
                onClick={() => setEditingName(false)}
              >
                <X size={14} />
              </button>
            </form>
          ) : (
            <div className="playlist-hero__title-row">
              <h1 className="view-title">{activePlaylist.name}</h1>
              <button
                className="row-act-btn"
                onClick={startRename}
                title="重命名歌单"
                style={{ opacity: 0.72 }}
              >
                <Pencil size={14} />
              </button>
            </div>
          )}

          {activePlaylist.description && (
            <p className="playlist-hero__desc">{activePlaylist.description}</p>
          )}

          <p className="view-subtitle">
            {orderedTracks.length} 首歌曲 · {formatTotalDuration(orderedTracks)}
          </p>

          <div className="view-actions" style={{ marginTop: 14, flexWrap: 'wrap' }}>
            <button
              className="btn-primary"
              onClick={handlePlayAllSequential}
              disabled={orderedTracks.length === 0}
            >
              <Play size={15} fill="currentColor" />
              按顺序播放
            </button>
            <button
              className="btn-glass"
              onClick={handlePlayShuffled}
              disabled={orderedTracks.length === 0}
            >
              <Shuffle size={15} />
              随机播放
            </button>
            {confirmDelete ? (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn-primary"
                  onClick={() => {
                    setConfirmDelete(false);
                    void deletePlaylist(activePlaylist.id);
                  }}
                >
                  确认删除歌单
                </button>
                <button className="btn-glass" onClick={() => setConfirmDelete(false)}>
                  取消
                </button>
              </div>
            ) : (
              <button
                className="btn-glass"
                onClick={() => setConfirmDelete(true)}
                title="仅删除歌单记录，不会删除本地音频文件"
              >
                <Trash2 size={14} />
                删除歌单
              </button>
            )}
          </div>
        </div>
      </div>

      {/* In-playlist search bar */}
      <div className="filter-bar" style={{ marginTop: 6 }}>
        <div className="playlist-search">
          <Search size={13} className="titlebar__search-icon" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="在当前歌单内搜索歌曲、歌手或专辑…"
          />
          {filterQuery && (
            <button
              className="titlebar__search-clear"
              onClick={() => setFilterQuery('')}
              aria-label="清空"
            >
              <X size={12} />
            </button>
          )}
        </div>
        {!canReorder && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            匹配 {filteredEntries.length} 首
          </span>
        )}
      </div>

      {/* Track List */}
      <div className="track-table">
        <div className="track-table__head track-table__head--playlist">
          <span className="col-idx">#</span>
          <span className="col-title">歌曲</span>
          <span className="col-album">专辑</span>
          <span className="col-format">音质</span>
          <span className="col-dur">时长</span>
          <span className="col-act" />
        </div>

        <div className="track-table__body">
          {filteredEntries.length === 0 ? (
            <div className="track-table__empty">
              {orderedTracks.length === 0
                ? '这个歌单里还没有歌曲。你可以在「全部歌曲」中点击任意歌曲右侧的 + 按钮加入此歌单。'
                : '当前歌单里没有匹配搜索条件的歌曲。'}
            </div>
          ) : (
            filteredEntries.map(({ track, originalIndex, orderedIndex }) => {
              const isCurrent = currentTrack?.id === track.id;
              const isDragging = dragIndex === originalIndex;
              const isDragOver = dragOverIndex === originalIndex && dragIndex !== originalIndex;
              return (
                <div
                  key={`${track.id}-${originalIndex}`}
                  draggable={canReorder}
                  onDragStart={() => {
                    if (canReorder) setDragIndex(originalIndex);
                  }}
                  onDragOver={(e) => {
                    if (!canReorder || dragIndex === null) return;
                    e.preventDefault();
                    if (dragOverIndex !== originalIndex) setDragOverIndex(originalIndex);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canReorder && dragIndex !== null && dragIndex !== originalIndex) {
                      void reorderPlaylistTrack(activePlaylist.id, dragIndex, originalIndex);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`track-row track-row--playlist ${
                    isCurrent ? 'track-row--active' : ''
                  } ${isDragging ? 'track-row--dragging' : ''} ${
                    isDragOver ? 'track-row--dragover' : ''
                  }`}
                  onDoubleClick={() => handleRowPlay(track, orderedIndex)}
                >
                  <div className="col-idx">
                    {isCurrent && isPlaying ? (
                      <div className="eq-bars" aria-label="正在播放">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <span className="track-idx-num">{originalIndex + 1}</span>
                    )}
                    <button
                      className="track-row__play-btn"
                      onClick={() => handleRowPlay(track, orderedIndex)}
                      title="按歌单顺序从此处播放"
                    >
                      <Play size={13} fill="currentColor" />
                    </button>
                  </div>

                  <div className="col-title">
                    <CoverArt src={track.coverUrl} alt={track.title} size={40} radius={7} />
                    <div className="track-row__text">
                      <div className="track-row__name" title={track.title}>
                        {track.title}
                      </div>
                      <div className="track-row__artist" title={track.artist}>
                        {track.artist}
                      </div>
                    </div>
                  </div>

                  <div className="col-album" title={track.album}>
                    {track.album}
                  </div>

                  <div className="col-format">
                    <span
                      className={`quality-badge ${track.lossless ? 'quality-badge--lossless' : ''}`}
                      title={formatAudioSpec(track)}
                    >
                      {track.format}
                      {track.sampleRate ? ` ${(track.sampleRate / 1000).toFixed(1)}k` : ''}
                    </span>
                  </div>

                  <div className="col-dur">{formatTime(track.duration)}</div>

                  <div className="col-act">
                    {canReorder && (
                      <>
                        <button
                          className="row-act-btn"
                          disabled={originalIndex === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            void reorderPlaylistTrack(
                              activePlaylist.id,
                              originalIndex,
                              originalIndex - 1
                            );
                          }}
                          title="上移一位"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          className="row-act-btn"
                          disabled={originalIndex >= orderedEntries.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            void reorderPlaylistTrack(
                              activePlaylist.id,
                              originalIndex,
                              originalIndex + 1
                            );
                          }}
                          title="下移一位"
                        >
                          <ArrowDown size={13} />
                        </button>
                      </>
                    )}
                    <button
                      className="row-act-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlaylistModal({ mode: 'add-tracks', tracks: [track] });
                      }}
                      title="添加到其他歌单"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      className="row-act-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        playNextInQueue(track);
                      }}
                      title="下一首播放"
                    >
                      <ListPlus size={14} />
                    </button>
                    <button
                      className="row-act-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeTrackFromPlaylist(activePlaylist.id, track.id);
                      }}
                      title="从当前歌单移出（不删本地文件）"
                    >
                      <Trash2 size={13} />
                    </button>
                    <button
                      className="row-act-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        void window.lumen.openInExplorer(track.filePath);
                      }}
                      title="在资源管理器中显示"
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
