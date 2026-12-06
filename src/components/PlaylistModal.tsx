import {
  Check,
  Link2,
  ListMusic,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { PlaylistImportResult } from '../types/music';

export function PlaylistModal() {
  const {
    playlists,
    playlistModal,
    setPlaylistModal,
    createPlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    importQQPlaylist,
    openPlaylist,
  } = useApp();

  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [qqUrl, setQqUrl] = useState('');
  const [qqCustomName, setQqCustomName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<PlaylistImportResult | null>(null);
  const [quickNewName, setQuickNewName] = useState('');

  useEffect(() => {
    if (!playlistModal) return;
    setNameInput('');
    setDescInput('');
    setQqUrl('');
    setQqCustomName('');
    setImporting(false);
    setImportResult(null);
    setQuickNewName('');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) {
        setPlaylistModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playlistModal, importing, setPlaylistModal]);

  if (!playlistModal) return null;

  const close = () => {
    if (!importing) setPlaylistModal(null);
  };

  if (playlistModal.mode === 'create') {
    const handleCreate = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!nameInput.trim()) return;
      const created = await createPlaylist(nameInput.trim(), descInput.trim());
      setPlaylistModal(null);
      openPlaylist(created.id);
    };

    return (
      <div className="playlist-modal-backdrop" onMouseDown={close}>
        <div
          className="playlist-modal surface-module surface-overlay"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="lyrics-popover__header">
            <div>
              <h4>新建歌单</h4>
              <p>自由整理不同风格的本地收藏曲目</p>
            </div>
            <button className="icon-btn" onClick={close} title="关闭">
              <X size={15} />
            </button>
          </div>

          <form className="playlist-modal__form" onSubmit={(e) => void handleCreate(e)}>
            <label className="playlist-field">
              <span>歌单名称</span>
              <input
                type="text"
                autoFocus
                placeholder="例如：深夜 ACG / 驾车歌单 / 英语热歌…"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
              />
            </label>
            <label className="playlist-field">
              <span>简介（可选）</span>
              <input
                type="text"
                placeholder="写一句关于这个歌单的心情或说明…"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
              />
            </label>
            <div className="playlist-modal__footer">
              <button type="button" className="btn-glass" onClick={close}>
                取消
              </button>
              <button type="submit" className="btn-primary" disabled={!nameInput.trim()}>
                <Plus size={14} />
                创建歌单
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (playlistModal.mode === 'import-qq') {
    const handleImport = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!qqUrl.trim() || importing) return;
      setImporting(true);
      setImportResult(null);
      try {
        const res = await importQQPlaylist(qqUrl.trim(), qqCustomName.trim() || undefined);
        setImportResult(res);
      } finally {
        setImporting(false);
      }
    };

    return (
      <div className="playlist-modal-backdrop" onMouseDown={close}>
        <div
          className="playlist-modal playlist-modal--wide surface-module surface-overlay"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="lyrics-popover__header">
            <div>
              <h4>导入 QQ 音乐歌单</h4>
              <p>严格保留原歌单曲目顺序，自动匹配本地曲库歌曲（支持短链接或歌单 ID）</p>
            </div>
            <button className="icon-btn" onClick={close} title="关闭" disabled={importing}>
              <X size={15} />
            </button>
          </div>

          <form className="playlist-modal__form" onSubmit={(e) => void handleImport(e)}>
            <label className="playlist-field">
              <span>QQ 音乐歌单分享链接 / 歌单 ID</span>
              <input
                type="text"
                autoFocus
                placeholder="例如：https://c6.y.qq.com/base/fcgi-bin/u?__=... 或 1234567890"
                value={qqUrl}
                onChange={(e) => setQqUrl(e.target.value)}
                disabled={importing}
              />
            </label>

            <label className="playlist-field">
              <span>自定义歌单名称（留空则自动使用 QQ 音乐原歌单名）</span>
              <input
                type="text"
                placeholder="留空自动读取原名"
                value={qqCustomName}
                onChange={(e) => setQqCustomName(e.target.value)}
                disabled={importing}
              />
            </label>

            {importResult && (
              <div
                className={`playlist-import-feedback ${
                  importResult.ok ? 'playlist-import-feedback--ok' : 'playlist-import-feedback--err'
                }`}
              >
                {importResult.ok ? (
                  <>
                    <Sparkles size={15} />
                    <span>
                      已导入「{importResult.playlist?.name}」：按原顺序成功匹配{' '}
                      <strong>
                        {importResult.matchedCount} / {importResult.totalCount}
                      </strong>{' '}
                      首本地歌曲
                      {importResult.unmatched.length > 0
                        ? `（另有 ${importResult.unmatched.length} 首本地未找到，可在歌单顶部查看清单）`
                        : '（100% 全部命中！）'}
                    </span>
                  </>
                ) : (
                  <span>{importResult.error || '导入失败，请检查链接或网络'}</span>
                )}
              </div>
            )}

            <div className="playlist-modal__footer">
              <button type="button" className="btn-glass" onClick={close} disabled={importing}>
                {importResult?.ok ? '完成' : '取消'}
              </button>
              {!importResult?.ok && (
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!qqUrl.trim() || importing}
                >
                  {importing ? (
                    <>
                      <Loader2 size={14} className="spin" />
                      正在解析并按顺序匹配…
                    </>
                  ) : (
                    <>
                      <Link2 size={14} />
                      开始导入
                    </>
                  )}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // mode === 'add-tracks'
  const tracks = playlistModal.tracks;
  const trackIds = tracks.map((t) => t.id);
  const singleTrack = tracks.length === 1 ? tracks[0] : null;

  const handleTogglePlaylist = async (playlistId: string, alreadyAllIn: boolean) => {
    if (alreadyAllIn && singleTrack) {
      await removeTrackFromPlaylist(playlistId, singleTrack.id);
    } else {
      await addTracksToPlaylist(playlistId, trackIds);
    }
  };

  const handleQuickCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNewName.trim()) return;
    await createPlaylist(quickNewName.trim(), undefined, trackIds);
    setQuickNewName('');
  };

  return (
    <div className="playlist-modal-backdrop" onMouseDown={close}>
      <div
        className="playlist-modal surface-module surface-overlay"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="lyrics-popover__header">
          <div>
            <h4>添加到歌单</h4>
            <p>
              {singleTrack
                ? `${singleTrack.title} - ${singleTrack.artist}`
                : `已选择 ${tracks.length} 首歌曲`}
            </p>
          </div>
          <button className="icon-btn" onClick={close} title="关闭">
            <X size={15} />
          </button>
        </div>

        <div className="playlist-picker-list">
          {playlists.length === 0 ? (
            <div className="playlist-picker-empty">
              还没有歌单，直接在下方输入名称创建一个吧
            </div>
          ) : (
            playlists.map((pl) => {
              const idSet = new Set(pl.trackIds);
              const allIn = trackIds.every((id) => idSet.has(id));
              return (
                <button
                  key={pl.id}
                  className={`playlist-picker-row ${allIn ? 'playlist-picker-row--active' : ''}`}
                  onClick={() => void handleTogglePlaylist(pl.id, allIn)}
                >
                  <div className="playlist-picker-row__left">
                    <ListMusic size={15} />
                    <span className="playlist-picker-row__name">{pl.name}</span>
                  </div>
                  <div className="playlist-picker-row__right">
                    <span className="playlist-picker-row__count">{pl.trackIds.length} 首</span>
                    <span className={`playlist-check ${allIn ? 'playlist-check--on' : ''}`}>
                      {allIn && <Check size={12} />}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <form className="playlist-quick-create" onSubmit={(e) => void handleQuickCreateAndAdd(e)}>
          <input
            type="text"
            placeholder="新建歌单并直接加入…"
            value={quickNewName}
            onChange={(e) => setQuickNewName(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={!quickNewName.trim()}>
            <Plus size={14} />
            新建并加入
          </button>
        </form>
      </div>
    </div>
  );
}
