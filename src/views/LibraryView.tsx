import {
  FolderOpen,
  FolderPlus,
  ImagePlus,
  ListPlus,
  Play,
  Plus,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CoverArt } from '../components/CoverArt';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { Track } from '../types/music';
import { formatAudioSpec, formatTime, formatTotalDuration } from '../utils/format';

type SortKey = 'title' | 'artist' | 'album' | 'format' | 'recent';

export function LibraryView() {
  const { settings, library, searchQuery, addFolder, setActiveTab, setPlaylistModal } = useApp();
  const { currentTrack, isPlaying, playTrack, playQueue, playNextInQueue, togglePlay } =
    useAudio();

  const [sortBy, setSortBy] = useState<SortKey>('title');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [suggestedFolders, setSuggestedFolders] = useState<
    Array<{ path: string; label: string; exists: boolean }>
  >([]);
  const [fetchingCoverId, setFetchingCoverId] = useState<string | null>(null);

  useEffect(() => {
    window.lumen.getSuggestedFolders().then(setSuggestedFolders);
  }, []);

  const enabledFolders = settings?.folders.filter((f) => f.enabled) ?? [];

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = library.tracks;
    if (selectedFolder !== 'all') {
      list = list.filter((t) => t.folderPath === selectedFolder);
    }
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.fileName.toLowerCase().includes(q)
      );
    }

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'artist':
          return a.artist.localeCompare(b.artist, 'zh-Hans-CN') || a.title.localeCompare(b.title);
        case 'album':
          return a.album.localeCompare(b.album, 'zh-Hans-CN') || (a.trackNo ?? 0) - (b.trackNo ?? 0);
        case 'format':
          return Number(b.lossless) - Number(a.lossless) || a.format.localeCompare(b.format);
        case 'recent':
          return b.mtimeMs - a.mtimeMs;
        case 'title':
        default:
          return a.title.localeCompare(b.title, 'zh-Hans-CN');
      }
    });
    return sorted;
  }, [library.tracks, searchQuery, selectedFolder, sortBy]);

  const losslessCount = useMemo(
    () => filteredTracks.filter((t) => t.lossless).length,
    [filteredTracks]
  );

  const handlePlayShuffled = () => {
    if (filteredTracks.length === 0) return;
    const shuffled = [...filteredTracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    playQueue(shuffled, 0);
  };

  const handleRowClick = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      playTrack(track, filteredTracks);
    }
  };

  const handleFetchCover = async (e: React.MouseEvent, trackId: string) => {
    e.stopPropagation();
    setFetchingCoverId(trackId);
    try {
      await window.lumen.fetchMissingCover(trackId);
    } finally {
      setFetchingCoverId(null);
    }
  };

  // Empty state onboarding when no music folder has been configured yet
  if (library.tracks.length === 0 && !searchQuery) {
    return (
      <div className="view-empty">
        <div className="empty-card surface-module surface-overlay">
          <div className="empty-card__icon">
            <Sparkles size={30} />
          </div>
          <h2>欢迎使用 Lumen Music</h2>
          <p>
            选择你的本地音乐文件夹，播放器将自动扫描 FLAC / MP3 / WAV / M4A 等音频，
            读取内嵌封面与标签，并支持滚动歌词翻译、亚克力材质与动态流光特效。
          </p>
          <div className="empty-card__actions">
            <button className="btn-primary" onClick={() => void addFolder()}>
              <FolderPlus size={17} />
              选择本地音乐文件夹
            </button>
            <button className="btn-glass" onClick={() => setActiveTab('settings')}>
              前往设置中心
            </button>
          </div>
          {suggestedFolders.filter((f) => f.exists).length > 0 && (
            <div className="empty-card__suggestions">
              <span>快速添加常用目录：</span>
              <div className="empty-card__chips">
                {suggestedFolders
                  .filter((f) => f.exists)
                  .map((s) => (
                    <button
                      key={s.path}
                      className="chip-btn"
                      onClick={() => void addFolder(s.path)}
                      title={s.path}
                    >
                      + {s.label} ({s.path})
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1 className="view-title">全部歌曲</h1>
          <p className="view-subtitle">
            {filteredTracks.length} 首歌曲 · {formatTotalDuration(filteredTracks)}
            {losslessCount > 0 ? ` · ${losslessCount} 首无损音频` : ''}
          </p>
        </div>

        <div className="view-actions">
          <button
            className="btn-primary"
            onClick={() => playQueue(filteredTracks, 0)}
            disabled={filteredTracks.length === 0}
          >
            <Play size={15} fill="currentColor" />
            播放全部
          </button>
          <button
            className="btn-glass"
            onClick={handlePlayShuffled}
            disabled={filteredTracks.length === 0}
          >
            <Shuffle size={15} />
            随机播放
          </button>
        </div>
      </div>

      {/* Filter & Sort toolbar */}
      <div className="toolbar-row">
        <div className="folder-pills">
          <button
            className={`pill-tab ${selectedFolder === 'all' ? 'pill-tab--active' : ''}`}
            onClick={() => setSelectedFolder('all')}
          >
            全部目录 ({library.tracks.length})
          </button>
          {enabledFolders.map((f) => {
            const folderName = f.path.split(/[\\/]/).filter(Boolean).pop() || f.path;
            return (
              <button
                key={f.path}
                className={`pill-tab ${selectedFolder === f.path ? 'pill-tab--active' : ''}`}
                onClick={() => setSelectedFolder(f.path)}
                title={f.path}
              >
                {folderName} ({library.folderCounts[f.path] ?? 0})
              </button>
            );
          })}
        </div>

        <div className="sort-group">
          <label htmlFor="sort-select">排序</label>
          <select
            id="sort-select"
            className="apple-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="title">按歌名</option>
            <option value="artist">按歌手</option>
            <option value="album">按专辑</option>
            <option value="format">无损优先</option>
            <option value="recent">最近添加</option>
          </select>
        </div>
      </div>

      {/* Track Table */}
      <div className="track-table">
        <div className="track-table__head">
          <span className="col-idx">#</span>
          <span className="col-title">歌曲</span>
          <span className="col-album">专辑</span>
          <span className="col-format">音质</span>
          <span className="col-dur">时长</span>
          <span className="col-act" />
        </div>

        <div className="track-table__body">
          {filteredTracks.length === 0 ? (
            <div className="track-table__empty">没有找到匹配 “{searchQuery}” 的歌曲</div>
          ) : (
            filteredTracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  className={`track-row ${isCurrent ? 'track-row--active' : ''}`}
                  onDoubleClick={() => handleRowClick(track)}
                >
                  <div className="col-idx">
                    {isCurrent && isPlaying ? (
                      <div className="eq-bars" aria-label="正在播放">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <span className="track-idx-num">{idx + 1}</span>
                    )}
                    <button
                      className="track-row__play-btn"
                      onClick={() => handleRowClick(track)}
                      title="播放"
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
                    {!track.coverUrl && (
                      <button
                        className="row-act-btn"
                        onClick={(e) => void handleFetchCover(e, track.id)}
                        title="在线自动匹配封面"
                        disabled={fetchingCoverId === track.id}
                      >
                        <ImagePlus size={14} />
                      </button>
                    )}
                    <button
                      className="row-act-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlaylistModal({ mode: 'add-tracks', tracks: [track] });
                      }}
                      title="添加到歌单"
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
                        void window.lumen.openInExplorer(track.filePath);
                      }}
                      title="在资源管理器中显示"
                    >
                      <FolderOpen size={14} />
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
