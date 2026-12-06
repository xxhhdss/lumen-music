import { Play, Plus, Shuffle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CoverArt } from '../components/CoverArt';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { Track } from '../types/music';
import { formatTime, formatTotalDuration } from '../utils/format';

interface ArtistGroup {
  name: string;
  coverUrl: string | null;
  tracks: Track[];
}

export function ArtistsView() {
  const { library, searchQuery, setPlaylistModal } = useApp();
  const { currentTrack, isPlaying, playTrack, playQueue } = useAudio();
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const artists = useMemo<ArtistGroup[]>(() => {
    const map = new Map<string, ArtistGroup>();
    const q = searchQuery.trim().toLowerCase();

    for (const track of library.tracks) {
      const names = track.artists.length ? track.artists : [track.artist];
      for (const name of names) {
        if (q && !name.toLowerCase().includes(q) && !track.title.toLowerCase().includes(q)) {
          continue;
        }
        const existing = map.get(name);
        if (existing) {
          existing.tracks.push(track);
          if (!existing.coverUrl && track.coverUrl) existing.coverUrl = track.coverUrl;
        } else {
          map.set(name, { name, coverUrl: track.coverUrl, tracks: [track] });
        }
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name, 'zh-Hans-CN')
    );
  }, [library.tracks, searchQuery]);

  const activeArtist = useMemo(() => {
    if (artists.length === 0) return null;
    return artists.find((a) => a.name === selectedName) ?? artists[0];
  }, [artists, selectedName]);

  if (artists.length === 0) {
    return (
      <div className="view-container">
        <div className="view-header">
          <h1 className="view-title">歌手</h1>
        </div>
        <div className="track-table__empty">暂无歌手信息，请先在设置中添加音乐文件夹。</div>
      </div>
    );
  }

  return (
    <div className="artists-split">
      <div className="artists-list">
        <div className="artists-list__header">歌手 ({artists.length})</div>
        <div className="artists-list__scroll">
          {artists.map((artist) => (
            <button
              key={artist.name}
              className={`artist-row ${activeArtist?.name === artist.name ? 'artist-row--active' : ''}`}
              onClick={() => setSelectedName(artist.name)}
            >
              <CoverArt src={artist.coverUrl} alt={artist.name} size={38} radius={999} />
              <div className="artist-row__meta">
                <div className="artist-row__name">{artist.name}</div>
                <div className="artist-row__count">{artist.tracks.length} 首歌曲</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {activeArtist && (
        <div className="artists-detail">
          <div className="artist-hero">
            <CoverArt
              src={activeArtist.coverUrl}
              alt={activeArtist.name}
              size={120}
              radius={999}
              elevated
            />
            <div>
              <h1 className="view-title">{activeArtist.name}</h1>
              <p className="view-subtitle">
                {activeArtist.tracks.length} 首歌曲 · {formatTotalDuration(activeArtist.tracks)}
              </p>
              <div className="view-actions" style={{ marginTop: 14 }}>
                <button className="btn-primary" onClick={() => playQueue(activeArtist.tracks, 0)}>
                  <Play size={15} fill="currentColor" />
                  播放全部
                </button>
                <button
                  className="btn-glass"
                  onClick={() => {
                    const shuffled = [...activeArtist.tracks].sort(() => Math.random() - 0.5);
                    playQueue(shuffled, 0);
                  }}
                >
                  <Shuffle size={15} />
                  随机播放
                </button>
                <button
                  className="btn-glass"
                  onClick={() =>
                    setPlaylistModal({ mode: 'add-tracks', tracks: activeArtist.tracks })
                  }
                >
                  <Plus size={15} />
                  全部加入歌单
                </button>
              </div>
            </div>
          </div>

          <div className="track-table" style={{ marginTop: 22 }}>
            <div className="track-table__body">
              {activeArtist.tracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`track-row track-row--compact ${isCurrent ? 'track-row--active' : ''}`}
                    onDoubleClick={() => playTrack(track, activeArtist.tracks)}
                  >
                    <div className="col-idx">
                      {isCurrent && isPlaying ? (
                        <div className="eq-bars">
                          <span />
                          <span />
                          <span />
                        </div>
                      ) : (
                        <span className="track-idx-num">{idx + 1}</span>
                      )}
                      <button
                        className="track-row__play-btn"
                        onClick={() => playTrack(track, activeArtist.tracks)}
                      >
                        <Play size={13} fill="currentColor" />
                      </button>
                    </div>
                    <div className="col-title">
                      <CoverArt src={track.coverUrl} alt={track.title} size={38} radius={7} />
                      <div className="track-row__text">
                        <div className="track-row__name">{track.title}</div>
                        <div className="track-row__artist">{track.album}</div>
                      </div>
                    </div>
                    <div className="col-format">
                      <span
                        className={`quality-badge ${track.lossless ? 'quality-badge--lossless' : ''}`}
                      >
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
      )}
    </div>
  );
}
