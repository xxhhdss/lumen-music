import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import { GRADIENT_PRESETS } from '../utils/themePresets';

export function BackgroundLayer() {
  const { settings } = useApp();
  const { currentTrack } = useAudio();

  if (!settings) return null;
  const bg = settings.background;

  if (bg.mode === 'none') {
    return <div className="bg-layer bg-layer--solid" />;
  }

  if (bg.mode === 'gradient-preset') {
    const preset =
      GRADIENT_PRESETS.find((g) => g.id === bg.gradientPresetId) ?? GRADIENT_PRESETS[0];
    return (
      <div
        className="bg-layer"
        style={{
          background: preset.css,
          opacity: bg.opacity,
          filter: `brightness(${bg.brightness})`,
        }}
      />
    );
  }

  let imageUrl: string | null = null;
  if (bg.mode === 'custom-image' && bg.customImagePath) {
    imageUrl = window.lumen.getFileImageUrl(bg.customImagePath);
  } else if (bg.mode === 'album-art' && currentTrack?.coverUrl) {
    imageUrl = currentTrack.coverUrl;
  }

  if (!imageUrl) {
    const fallback = GRADIENT_PRESETS[0];
    return (
      <div
        className="bg-layer"
        style={{
          background: fallback.css,
          opacity: Math.max(0.45, bg.opacity),
          filter: `brightness(${bg.brightness})`,
        }}
      />
    );
  }

  return (
    <div className="bg-layer" aria-hidden="true">
      <img
        key={imageUrl}
        src={imageUrl}
        alt=""
        className="bg-layer__img"
        style={{
          objectFit: bg.fit,
          opacity: bg.opacity,
          filter: `blur(${bg.blur}px) brightness(${bg.brightness}) saturate(1.25)`,
          transform: bg.blur > 0 ? 'scale(1.12)' : 'scale(1)',
        }}
      />
      <div className="bg-layer__vignette" />
    </div>
  );
}
