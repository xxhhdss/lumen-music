import type { DesktopLyricsColorPreset } from '../types/music';

export interface DesktopLyricsColorSpec {
  id: DesktopLyricsColorPreset;
  name: string;
  swatch: string;
  activeColor: string;
  activeGradient: string;
  glowColor: string;
}

export const DESKTOP_LYRICS_COLORS: DesktopLyricsColorSpec[] = [
  {
    id: 'album',
    name: '随专辑配色',
    swatch: 'linear-gradient(135deg, #fa2d48, #38bdf8)',
    activeColor: '#ff708d',
    activeGradient: 'linear-gradient(180deg, #ffffff 0%, #ff8da3 100%)',
    glowColor: 'rgba(250, 45, 72, 0.58)',
  },
  {
    id: 'white',
    name: '纯净皓白',
    swatch: 'linear-gradient(135deg, #ffffff, #cbd5e1)',
    activeColor: '#ffffff',
    activeGradient: 'linear-gradient(180deg, #ffffff 0%, #e8eef7 100%)',
    glowColor: 'rgba(255, 255, 255, 0.55)',
  },
  {
    id: 'rose',
    name: 'Apple 绯红',
    swatch: 'linear-gradient(135deg, #ff4d6d, #ff9eb5)',
    activeColor: '#ff6b86',
    activeGradient: 'linear-gradient(180deg, #ffd1dc 0%, #ff4d6d 100%)',
    glowColor: 'rgba(255, 77, 109, 0.62)',
  },
  {
    id: 'cyan',
    name: '冰川青蓝',
    swatch: 'linear-gradient(135deg, #38bdf8, #a5f3fc)',
    activeColor: '#56ccf2',
    activeGradient: 'linear-gradient(180deg, #e0f7ff 0%, #38bdf8 100%)',
    glowColor: 'rgba(56, 189, 248, 0.62)',
  },
  {
    id: 'gold',
    name: '琥珀暖金',
    swatch: 'linear-gradient(135deg, #fbbf24, #fef08a)',
    activeColor: '#fcd34d',
    activeGradient: 'linear-gradient(180deg, #fef9c3 0%, #f59e0b 100%)',
    glowColor: 'rgba(251, 191, 36, 0.58)',
  },
  {
    id: 'emerald',
    name: '翡翠薄荷',
    swatch: 'linear-gradient(135deg, #34d399, #a7f3d0)',
    activeColor: '#4ade80',
    activeGradient: 'linear-gradient(180deg, #d1fae5 0%, #10b981 100%)',
    glowColor: 'rgba(52, 211, 153, 0.58)',
  },
];

export const DESKTOP_LYRICS_COLOR_ORDER: DesktopLyricsColorPreset[] = DESKTOP_LYRICS_COLORS.map(
  (c) => c.id
);

function brightenRgb(rgb: [number, number, number], mixWhite: number): string {
  const r = Math.round(rgb[0] + (255 - rgb[0]) * mixWhite);
  const g = Math.round(rgb[1] + (255 - rgb[1]) * mixWhite);
  const b = Math.round(rgb[2] + (255 - rgb[2]) * mixWhite);
  return `rgb(${r}, ${g}, ${b})`;
}

export function resolveDesktopLyricsColors(
  preset: DesktopLyricsColorPreset,
  palettePrimary?: [number, number, number]
): { activeColor: string; glowColor: string; swatchColor: string } {
  if (preset === 'album' && palettePrimary) {
    const [r, g, b] = palettePrimary;
    // Keep high legibility against both light & dark wallpapers by ensuring luminous saturation
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const mix = luma < 110 ? 0.54 : luma < 170 ? 0.42 : 0.28;
    const bright = brightenRgb(palettePrimary, mix);
    return {
      activeColor: bright,
      glowColor: `rgba(${r}, ${g}, ${b}, 0.65)`,
      swatchColor: bright,
    };
  }
  const spec = DESKTOP_LYRICS_COLORS.find((c) => c.id === preset) ?? DESKTOP_LYRICS_COLORS[1];
  return {
    activeColor: spec.activeColor,
    glowColor: spec.glowColor,
    swatchColor: spec.activeColor,
  };
}
