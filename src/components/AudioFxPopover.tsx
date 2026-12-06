import {
  AudioLines,
  ChevronRight,
  Disc3,
  Orbit,
  Sliders,
  Sparkles,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import type { AudioFxConfig } from '../types/music';
import {
  AUDIO_FX_PRESETS,
  buildPresetConfig,
  getAudioFxPresetLabel,
} from '../utils/audioDsp';

export function AudioFxPopover() {
  const { settings, updateSettings, audioFxOpen, setAudioFxOpen, openSettingsTab } = useApp();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!audioFxOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-audiofx-popover-trigger="true"]')) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setAudioFxOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAudioFxOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [audioFxOpen, setAudioFxOpen]);

  if (!audioFxOpen || !settings) return null;

  const fx: AudioFxConfig = settings.audioFx ?? buildPresetConfig('off');
  const isActive = fx.enabled && fx.preset !== 'off';

  const patchFx = (patch: Partial<AudioFxConfig>, markCustom = true) => {
    void updateSettings({
      audioFx: {
        ...fx,
        ...patch,
        enabled: patch.enabled ?? true,
        preset: markCustom ? 'custom' : (patch.preset ?? fx.preset),
      },
    });
  };

  const applyPreset = (id: Exclude<AudioFxConfig['preset'], 'custom'>) => {
    void updateSettings({
      audioFx: buildPresetConfig(id),
    });
  };

  return (
    <div ref={panelRef} className="audiofx-popover surface-module surface-overlay">
      <div className="lyrics-popover__header">
        <div>
          <h4>声效与空间音频</h4>
          <p>
            当前：{getAudioFxPresetLabel(fx)}
            {isActive ? ' · Web Audio 实时 DSP' : ' · 无损零染色'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            role="switch"
            aria-checked={isActive}
            className={`ios-switch ${isActive ? 'ios-switch--on' : ''}`}
            title={isActive ? '关闭音效（恢复原声直通）' : '开启上次使用的声效'}
            onClick={() => {
              if (isActive) {
                void updateSettings({
                  audioFx: { ...fx, enabled: false },
                });
              } else {
                if (fx.preset === 'off') {
                  applyPreset('dolby');
                } else {
                  void updateSettings({
                    audioFx: { ...fx, enabled: true },
                  });
                }
              }
            }}
          >
            <span className="ios-switch__knob" />
          </button>
          <button className="icon-btn" onClick={() => setAudioFxOpen(false)} title="关闭">
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Sound Effect Presets Grid */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__label">
          <Sparkles size={13} />
          <span>声场预设</span>
        </div>
        <div className="audiofx-preset-grid">
          {AUDIO_FX_PRESETS.map((p) => {
            const selected =
              p.id === 'off' ? !isActive : isActive && fx.preset === p.id;
            return (
              <button
                key={p.id}
                className={`audiofx-card ${selected ? 'audiofx-card--active' : ''}`}
                onClick={() => applyPreset(p.id)}
                title={p.desc}
              >
                <div className="audiofx-card__top">
                  <span className="audiofx-card__name">{p.name}</span>
                  <span className="audiofx-card__badge">{p.badge}</span>
                </div>
                <span className="audiofx-card__desc">{p.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Spatial & Tone Sliders */}
      <div className="lyrics-popover__section">
        <div className="lyrics-popover__label">
          <Sliders size={13} />
          <span>空间与音色微调</span>
          {fx.preset === 'custom' && (
            <span className="lyrics-meta-pill lyrics-meta-pill--accent" style={{ marginLeft: 'auto' }}>
              已自定义
            </span>
          )}
        </div>

        <div className="audiofx-sliders">
          <div className="audiofx-slider-row">
            <span className="audiofx-slider-row__label">
              <Waves size={12} /> 声场宽度
            </span>
            <input
              type="range"
              className="apple-slider audiofx-slider"
              min={0}
              max={1.85}
              step={0.05}
              value={isActive ? fx.spatialWidth : 1.0}
              onChange={(e) => patchFx({ spatialWidth: parseFloat(e.target.value) })}
            />
            <span className="audiofx-slider-row__val">
              {Math.round((isActive ? fx.spatialWidth : 1.0) * 100)}%
            </span>
          </div>

          <div className="audiofx-slider-row">
            <span className="audiofx-slider-row__label">
              <Disc3 size={12} /> 空间混响
            </span>
            <input
              type="range"
              className="apple-slider audiofx-slider"
              min={0}
              max={0.65}
              step={0.02}
              value={isActive ? fx.reverbMix : 0}
              onChange={(e) => patchFx({ reverbMix: parseFloat(e.target.value) })}
            />
            <span className="audiofx-slider-row__val">
              {Math.round((isActive ? fx.reverbMix : 0) * 100)}%
            </span>
          </div>

          <div className="audiofx-slider-row">
            <span className="audiofx-slider-row__label">
              <Volume2 size={12} /> 低音增强
            </span>
            <input
              type="range"
              className="apple-slider audiofx-slider"
              min={-6}
              max={10}
              step={0.5}
              value={isActive ? fx.bassBoost : 0}
              onChange={(e) => patchFx({ bassBoost: parseFloat(e.target.value) })}
            />
            <span className="audiofx-slider-row__val">
              {(isActive ? fx.bassBoost : 0) > 0 ? '+' : ''}
              {(isActive ? fx.bassBoost : 0).toFixed(1)}dB
            </span>
          </div>

          <div className="audiofx-slider-row">
            <span className="audiofx-slider-row__label">
              <AudioLines size={12} /> 人声清晰
            </span>
            <input
              type="range"
              className="apple-slider audiofx-slider"
              min={-4}
              max={8}
              step={0.5}
              value={isActive ? fx.vocalClarity : 0}
              onChange={(e) => patchFx({ vocalClarity: parseFloat(e.target.value) })}
            />
            <span className="audiofx-slider-row__val">
              {(isActive ? fx.vocalClarity : 0) > 0 ? '+' : ''}
              {(isActive ? fx.vocalClarity : 0).toFixed(1)}dB
            </span>
          </div>

          <div className="audiofx-orbit-row">
            <button
              className={`popover-toggle-btn ${isActive && fx.orbit3d ? 'popover-toggle-btn--active' : ''}`}
              style={{ flex: 1, padding: '6px 10px' }}
              onClick={() => patchFx({ orbit3d: !(isActive && fx.orbit3d) })}
            >
              <Orbit size={13} />
              <span>3D 环耳流动</span>
            </button>
            {isActive && fx.orbit3d && (
              <div className="audiofx-orbit-speed">
                <input
                  type="range"
                  className="apple-slider audiofx-slider"
                  min={0.06}
                  max={0.4}
                  step={0.02}
                  value={fx.orbitSpeed}
                  onChange={(e) => patchFx({ orbitSpeed: parseFloat(e.target.value) })}
                  title="3D 环绕旋转速度"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <button
        className="audiofx-footer-btn"
        onClick={() => {
          setAudioFxOpen(false);
          openSettingsTab('audio');
        }}
      >
        <span>打开 10 段专业均衡器与声学空间设置</span>
        <ChevronRight size={14} />
      </button>
    </div>
  );
}
