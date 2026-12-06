import {
  Disc,
  FolderPlus,
  Link2,
  ListMusic,
  MessageSquareQuote,
  Mic2,
  Music,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { NavTab } from '../types/music';

export function Sidebar() {
  const {
    settings,
    library,
    isScanning,
    activeTab,
    setActiveTab,
    playlists,
    activePlaylistId,
    openPlaylist,
    setPlaylistModal,
    addFolder,
    rescanLibrary,
  } = useApp();
  const { currentTrack, isPlaying } = useAudio();
  const [hideEncryptedNote, setHideEncryptedNote] = useState(false);

  const enabledFolderCount = settings?.folders.filter((f) => f.enabled).length ?? 0;

  const navItem = (tab: NavTab, label: string, icon: React.ReactNode, badge?: string | number) => (
    <button
      key={tab}
      className={`sidebar__item ${activeTab === tab ? 'sidebar__item--active' : ''}`}
      onClick={() => setActiveTab(tab)}
    >
      <span className="sidebar__item-icon">{icon}</span>
      <span className="sidebar__item-label">{label}</span>
      {badge !== undefined && <span className="sidebar__badge">{badge}</span>}
    </button>
  );

  return (
    <aside className="sidebar surface-module surface-sidebar">
      <div className="sidebar__section">
        <div className="sidebar__section-title">资料库</div>
        {navItem('songs', '全部歌曲', <Music size={17} />, library.tracks.length || undefined)}
        {navItem('albums', '专辑', <Disc size={17} />)}
        {navItem('artists', '歌手', <Mic2 size={17} />)}
      </div>

      <div className="sidebar__section">
        <div className="sidebar__section-title">沉浸体验</div>
        <button
          className={`sidebar__item ${activeTab === 'lyrics' ? 'sidebar__item--active' : ''}`}
          onClick={() => setActiveTab('lyrics')}
        >
          <span className="sidebar__item-icon">
            <MessageSquareQuote size={17} />
          </span>
          <span className="sidebar__item-label">歌词舞台</span>
          {currentTrack && isPlaying && <span className="sidebar__live-dot" />}
        </button>
      </div>

      <div className="sidebar__section">
        <div className="sidebar__section-title">个性化与曲库</div>
        {navItem('settings', '外观与设置', <Settings size={17} />)}
      </div>

      <div className="sidebar__section sidebar__playlists">
        <div className="sidebar__section-head">
          <div className="sidebar__section-title">我的歌单</div>
          <div className="sidebar__section-actions">
            <button
              className="sidebar__mini-btn"
              onClick={() => setPlaylistModal({ mode: 'import-qq' })}
              title="导入 QQ 音乐歌单"
            >
              <Link2 size={13} />
            </button>
            <button
              className="sidebar__mini-btn"
              onClick={() => setPlaylistModal({ mode: 'create' })}
              title="新建歌单"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="sidebar__playlist-list">
          {playlists.length === 0 ? (
            <button
              className="sidebar__item sidebar__item--muted"
              onClick={() => setPlaylistModal({ mode: 'create' })}
            >
              <span className="sidebar__item-icon">
                <Plus size={15} />
              </span>
              <span className="sidebar__item-label">新建或导入歌单…</span>
            </button>
          ) : (
            playlists.map((pl) => {
              const isActive = activeTab === 'playlists' && activePlaylistId === pl.id;
              return (
                <button
                  key={pl.id}
                  className={`sidebar__item ${isActive ? 'sidebar__item--active' : ''}`}
                  onClick={() => openPlaylist(pl.id)}
                  title={`${pl.name}（${pl.trackIds.length} 首）`}
                >
                  <span className="sidebar__item-icon">
                    <ListMusic size={16} />
                  </span>
                  <span className="sidebar__item-label">{pl.name}</span>
                  <span className="sidebar__badge">{pl.trackIds.length}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="sidebar__spacer" />

      <div className="sidebar__footer">
        <div className="sidebar__folder-summary">
          <div className="sidebar__folder-meta">
            <span className="sidebar__folder-count">
              {enabledFolderCount > 0 ? `已监听 ${enabledFolderCount} 个目录` : '未添加曲库目录'}
            </span>
            <span className="sidebar__folder-sub">
              {library.tracks.length} 首可播曲目
            </span>
          </div>
          <div className="sidebar__folder-actions">
            <button
              className="sidebar__mini-btn"
              onClick={() => void addFolder()}
              title="添加本地音乐文件夹"
            >
              <FolderPlus size={14} />
            </button>
            <button
              className="sidebar__mini-btn"
              onClick={() => void rescanLibrary()}
              title="重新扫描曲库"
              disabled={isScanning}
            >
              <RefreshCw size={14} className={isScanning ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {library.skippedEncryptedCount > 0 && !hideEncryptedNote && (
          <div
            className="sidebar__encrypted-note"
            title={`跳过示例: ${library.skippedEncryptedSample.join(', ')}（点击前往目录设置）`}
          >
            <button
              className="sidebar__encrypted-main"
              onClick={() => setActiveTab('settings')}
            >
              <ShieldAlert size={13} style={{ flexShrink: 0 }} />
              <span>已自动跳过 {library.skippedEncryptedCount} 个加密文件</span>
            </button>
            <button
              className="sidebar__encrypted-close"
              onClick={() => setHideEncryptedNote(true)}
              title="隐藏提示"
            >
              <X size={12} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
