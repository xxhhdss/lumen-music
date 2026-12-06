import { Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import { formatTime } from '../utils/format';
import { CoverArt } from './CoverArt';

export function QueueDrawer() {
  const { queueOpen, setQueueOpen } = useApp();
  const { queue, queueIndex, currentTrack, isPlaying, playQueue, removeFromQueue } = useAudio();

  if (!queueOpen) return null;

  return (
    <aside className="queue-drawer surface-module surface-overlay">
      <div className="queue-drawer__header">
        <div>
          <h3>待播清单</h3>
          <span>{queue.length} 首曲目</span>
        </div>
        <button className="icon-btn" onClick={() => setQueueOpen(false)} title="关闭">
          <X size={16} />
        </button>
      </div>

      <div className="queue-drawer__list">
        {queue.length === 0 ? (
          <div className="track-table__empty">播放队列为空</div>
        ) : (
          queue.map((track, idx) => {
            const isCurrent = idx === queueIndex && currentTrack?.id === track.id;
            return (
              <div
                key={`${track.id}-${idx}`}
                className={`queue-item ${isCurrent ? 'queue-item--active' : ''}`}
                onClick={() => playQueue(queue, idx)}
              >
                <CoverArt src={track.coverUrl} alt={track.title} size={38} radius={7} />
                <div className="queue-item__meta">
                  <div className="queue-item__title">{track.title}</div>
                  <div className="queue-item__artist">{track.artist}</div>
                </div>
                {isCurrent && isPlaying ? (
                  <div className="eq-bars" style={{ marginRight: 6 }}>
                    <span />
                    <span />
                    <span />
                  </div>
                ) : (
                  <span className="queue-item__dur">{formatTime(track.duration)}</span>
                )}
                <button
                  className="row-act-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFromQueue(idx);
                  }}
                  title="从队列移除"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
