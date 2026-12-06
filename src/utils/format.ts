import type { Track } from '../types/music';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatAudioSpec(track: Track): string {
  const parts: string[] = [track.format];
  if (track.bitsPerSample && track.sampleRate) {
    parts.push(`${track.bitsPerSample}-bit / ${(track.sampleRate / 1000).toFixed(1)} kHz`);
  } else if (track.sampleRate) {
    parts.push(`${(track.sampleRate / 1000).toFixed(1)} kHz`);
  } else if (track.bitrate) {
    parts.push(`${track.bitrate} kbps`);
  }
  return parts.join(' · ');
}

export function formatTotalDuration(tracks: Track[]): string {
  const totalSec = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${mins} 分钟`;
}
