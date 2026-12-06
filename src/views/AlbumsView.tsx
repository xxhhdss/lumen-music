import { ArrowLeft, Play, Plus, Shuffle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CoverArt } from '../components/CoverArt';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { Track } from '../types/music';
import { formatAudioSpec, formatTime, formatTotalDuration } from '../utils/format';

interface AlbumGroup {
  key: string;
  name: string;
  artist: string;
  year?: number;
  coverUrl: string | null;
  tracks: Track[];
  hasLossless: boolean;
}

export function AlbumsView() {
  const { library, searchQuery, setPlaylistModal } = useApp();
  const { currentTrack, isPlaying, playTrack, playQueue } = useAudio();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const albums = useMemo<AlbumGroup[]>(() => {
    const map = new Map<string, AlbumGroup>();
    const q = searchQuery.trim().toLowerCase();

    for (const track of library.tracks) {
      if (
        q &&
        !track.album.toLowerCase().includes(q) &&
        !track.artist.toLowerCase().includes(q) &&
        !track.title.toLowerCase().includes(q)
      ) {
        continue;
      }
      const key = `${track.album.toLowerCase()}::${track.albumArtist.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(track);
        if (!existing.coverUrl && track.coverUrl) existing.coverUrl = track.coverUrl;
        if (track.lossless) existing.hasLossless = true;
      } else {
        map.set(key, {
          key,
          name: track.album,
          artist: track.albumArtist || track.artist,
          year: track.year,
          coverUrl: track.coverUrl,
          tracks: [track],
          hasLossless: track.lossless,
        });
      }
    }

    const list = Array.from(map.values());
    for (const alb of list) {
      alb.tracks.sort(
        (a, b) => (a.trackNo ?? 9999) - (b.trackNo ?? 9999) || a.title.localeCompare(b.title)
      );
    }
    list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    return list;
  }, [library.tracks, searchQuery]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.key === selectedKey) ?? null,
    [albums, selectedKey]
  );

  if (activeAlbum) {
    return (
      <div className="view-container">
        <button className="back-pill" onClick={() => setSelectedKey(null)}>
          <ArrowLeft size={15} />
          返回全部专辑
        </button>

        <div className="album-hero">
          <CoverArt
            src={activeAlbum.coverUrl}
            alt={activeAlbum.name}
            size={210}
            radius={16}
            elevated
          />
          <div className="album-hero__info">
            {activeAlbum.hasLossless && (
              <span className="quality-badge quality-badge--lossless">无损音频</span>
            )}
            <h1 className="album-hero__title">{activeAlbum.name}</h1>
            <div className="album-hero__artist">{activeAlbum.artist}</div>
            <div className="album-hero__meta">
              {activeAlbum.year ? `${activeAlbum.year} 年 · ` : ''}
              {activeAlbum.tracks.length} 首歌曲 · {formatTotalDuration(activeAlbum.tracks)}
            </div>
            <div className="view-actions" style={{ marginTop: 18 }}>
              <button className="btn-primary" onClick={() => playQueue(activeAlbum.tracks, 0)}>
                <Play size={15} fill="currentColor" />
                播放专辑
              </button>
              <button
                className="btn-glass"
                onClick={() => {
                  const copy = [...activeAlbum.tracks].sort(() => Math.random() - 0.5);
                  playQueue(copy, 0);
                }}
              >
                <Shuffle size={15} />
                随机播放
              </button>
              <button
                className="btn-glass"
                onClick={() =>
                  setPlaylistModal({ mode: 'add-tracks', tracks: activeAlbum.tracks })
                }
              >
                <Plus size={15} />
                整张加入歌单
              </button>
            </div>
          </div>
        </div>

        <div className="track-table" style={{ marginTop: 24 }}>
          <div className="track-table__body">
            {activeAlbum.tracks.map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  className={`track-row track-row--compact ${isCurrent ? 'track-row--active' : ''}`}
                  onDoubleClick={() => playTrack(track, activeAlbum.tracks)}
                >
                  <div className="col-idx">
                    {isCurrent && isPlaying ? (
                      <div className="eq-bars">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <span className="track-idx-num">{track.trackNo ?? idx + 1}</span>
                    )}
                    <button
                      className="track-row__play-btn"
                      onClick={() => playTrack(track, activeAlbum.tracks)}
                    >
                      <Play size={13} fill="currentColor" />
                    </button>
                  </div>
                  <div className="col-title">
                    <div className="track-row__text">
                      <div className="track-row__name">{track.title}</div>
                      <div className="track-row__artist">{track.artist}</div>
                    </div>
                  </div>
                  <div className="col-format">
                    <span className="quality-badge" title={formatAudioSpec(track)}>
                      {track.format}
                    </span>
                  </div>
                  <div className="col-dur">{formatTime(track.duration)}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1 className="view-title">专辑</h1>
          <p className="view-subtitle">{albums.length} 张专辑</p>
        </div>
      </div>

      {albums.length === 0 ? (
        <div className="track-table__empty">暂无专辑，请先在设置中添加音乐文件夹。</div>
      ) : (
        <div className="album-grid">
          {albums.map((alb) => (
            <div
              key={alb.key}
              className="album-card"
              onClick={() => setSelectedKey(alb.key)}
            >
              <div className="album-card__art">
                <CoverArt src={alb.coverUrl} alt={alb.name} size="100%" radius={12} elevated />
                <button
                  className="album-card__play"
                  onClick={(e) => {
                    e.stopPropagation();
                    playQueue(alb.tracks, 0);
                  }}
                  title={`播放 ${alb.name}`}
                >
                  <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
                </button>
              </div>
              <div className="album-card__name" title={alb.name}>
                {alb.name}
              </div>
              <div className="album-card__artist" title={alb.artist}>
                {alb.artist}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
