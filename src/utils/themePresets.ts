import type {
  AppSettings,
  ColorPalette,
  MaterialType,
  ModuleKey,
  ModuleMaterialConfig,
} from '../types/music';

export const MODULE_LABELS: Record<ModuleKey, { name: string; desc: string }> = {
  sidebar: { name: '左侧导航栏', desc: '资料库菜单与目录状态栏' },
  content: { name: '主内容面板', desc: '歌曲列表、专辑与歌手区域' },
  playerBar: { name: '底部播放栏', desc: '悬浮播控条、进度条与音量区' },
  lyricsPanel: { name: '歌词舞台面板', desc: '沉浸滚动歌词与译文容器' },
  overlay: { name: '浮层与卡片', desc: '设置卡片、待播清单与欢迎页' },
};

export const MATERIAL_LABELS: Record<MaterialType, { name: string; desc: string }> = {
  acrylic: { name: '亚克力 (Acrylic)', desc: '高饱和磨砂 + 精细噪点纹理 + 内高光边' },
  mica: { name: '云母 (Mica)', desc: '柔暖低对比漫射玻璃，通透耐看' },
  'liquid-glass': { name: '液态玻璃 (Liquid Glass)', desc: '苹果风格高通透折射与晶莹高光轮廓' },
  frosted: { name: '柔雾磨砂 (Frosted)', desc: '纯净柔雾虚化，无额外噪点' },
  solid: { name: '纯色质感 (Solid)', desc: '无背景模糊，纯粹干练的暗色表面' },
};

export interface GradientPreset {
  id: string;
  name: string;
  css: string;
}

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'midnight-rose',
    name: '午夜绯红',
    css: 'radial-gradient(circle at 18% 22%, #6d1837 0%, #1c122d 46%, #090910 100%)',
  },
  {
    id: 'aurora-cyan',
    name: '极光青岚',
    css: 'radial-gradient(circle at 80% 18%, #0f4c5c 0%, #162447 45%, #070a12 100%)',
  },
  {
    id: 'kyoto-dusk',
    name: '京都暮紫',
    css: 'radial-gradient(circle at 26% 78%, #5b247a 0%, #1b1d3c 50%, #090a13 100%)',
  },
  {
    id: 'deep-ocean',
    name: '深海星云',
    css: 'radial-gradient(circle at 70% 75%, #0e3a5d 0%, #121830 50%, #06080f 100%)',
  },
  {
    id: 'obsidian-gold',
    name: '黑曜琥珀',
    css: 'radial-gradient(circle at 30% 25%, #4a3016 0%, #191418 52%, #08080b 100%)',
  },
];

export interface AppearancePreset {
  id: string;
  name: string;
  desc: string;
  patch: Pick<AppSettings, 'materials' | 'flowingLight' | 'background' | 'accentColor'>;
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    id: 'apple-liquid',
    name: 'Apple 液态玻璃',
    desc: '经典 Apple Music 流体光晕 + 高通透折射玻璃',
    patch: {
      accentColor: '#fa2d48',
      materials: {
        sidebar: { material: 'acrylic', opacity: 0.42, blur: 32, saturation: 185, borderOpacity: 0.14, tintMode: 'dark' },
        content: { material: 'mica', opacity: 0.28, blur: 24, saturation: 155, borderOpacity: 0.1, tintMode: 'dark' },
        playerBar: { material: 'liquid-glass', opacity: 0.56, blur: 38, saturation: 210, borderOpacity: 0.24, tintMode: 'album' },
        lyricsPanel: { material: 'frosted', opacity: 0.22, blur: 18, saturation: 160, borderOpacity: 0.1, tintMode: 'album' },
        overlay: { material: 'acrylic', opacity: 0.72, blur: 40, saturation: 190, borderOpacity: 0.18, tintMode: 'dark' },
      },
      flowingLight: { enabled: true, style: 'apple-mesh', intensity: 0.82, speed: 1.0, audioReactive: true, edgeShimmer: true },
      background: { mode: 'album-art', customImagePath: null, gradientPresetId: 'midnight-rose', opacity: 0.42, blur: 44, brightness: 0.58, fit: 'cover' },
    },
  },
  {
    id: 'acrylic-frost',
    name: 'Windows 亚克力',
    desc: '全模块细腻亚克力噪点质感，通透有层次',
    patch: {
      accentColor: '#ff375f',
      materials: {
        sidebar: { material: 'acrylic', opacity: 0.54, blur: 38, saturation: 195, borderOpacity: 0.18, tintMode: 'dark' },
        content: { material: 'acrylic', opacity: 0.44, blur: 32, saturation: 180, borderOpacity: 0.14, tintMode: 'dark' },
        playerBar: { material: 'acrylic', opacity: 0.64, blur: 42, saturation: 205, borderOpacity: 0.22, tintMode: 'album' },
        lyricsPanel: { material: 'acrylic', opacity: 0.34, blur: 28, saturation: 175, borderOpacity: 0.14, tintMode: 'album' },
        overlay: { material: 'acrylic', opacity: 0.78, blur: 44, saturation: 200, borderOpacity: 0.2, tintMode: 'dark' },
      },
      flowingLight: { enabled: true, style: 'apple-mesh', intensity: 0.76, speed: 0.9, audioReactive: true, edgeShimmer: true },
      background: { mode: 'album-art', customImagePath: null, gradientPresetId: 'kyoto-dusk', opacity: 0.48, blur: 36, brightness: 0.62, fit: 'cover' },
    },
  },
  {
    id: 'aurora-dream',
    name: '沉浸极光流光',
    desc: '轻盈高透明玻璃面板 + 极光流动光带',
    patch: {
      accentColor: '#38bdf8',
      materials: {
        sidebar: { material: 'liquid-glass', opacity: 0.3, blur: 28, saturation: 210, borderOpacity: 0.2, tintMode: 'album' },
        content: { material: 'frosted', opacity: 0.2, blur: 20, saturation: 170, borderOpacity: 0.12, tintMode: 'dark' },
        playerBar: { material: 'liquid-glass', opacity: 0.46, blur: 36, saturation: 220, borderOpacity: 0.28, tintMode: 'album' },
        lyricsPanel: { material: 'frosted', opacity: 0.14, blur: 12, saturation: 165, borderOpacity: 0.1, tintMode: 'album' },
        overlay: { material: 'liquid-glass', opacity: 0.64, blur: 36, saturation: 210, borderOpacity: 0.22, tintMode: 'dark' },
      },
      flowingLight: { enabled: true, style: 'aurora', intensity: 0.95, speed: 1.25, audioReactive: true, edgeShimmer: true },
      background: { mode: 'gradient-preset', customImagePath: null, gradientPresetId: 'aurora-cyan', opacity: 0.55, blur: 20, brightness: 0.72, fit: 'cover' },
    },
  },
  {
    id: 'soft-mica',
    name: '云母柔和护眼',
    desc: '柔和云母漫射材质，适合长时间安静听歌',
    patch: {
      accentColor: '#fb7185',
      materials: {
        sidebar: { material: 'mica', opacity: 0.62, blur: 26, saturation: 135, borderOpacity: 0.1, tintMode: 'dark' },
        content: { material: 'mica', opacity: 0.55, blur: 22, saturation: 130, borderOpacity: 0.08, tintMode: 'dark' },
        playerBar: { material: 'mica', opacity: 0.72, blur: 30, saturation: 145, borderOpacity: 0.14, tintMode: 'dark' },
        lyricsPanel: { material: 'mica', opacity: 0.38, blur: 24, saturation: 140, borderOpacity: 0.08, tintMode: 'album' },
        overlay: { material: 'mica', opacity: 0.84, blur: 32, saturation: 140, borderOpacity: 0.14, tintMode: 'dark' },
      },
      flowingLight: { enabled: true, style: 'prism-halo', intensity: 0.55, speed: 0.65, audioReactive: false, edgeShimmer: false },
      background: { mode: 'album-art', customImagePath: null, gradientPresetId: 'deep-ocean', opacity: 0.32, blur: 52, brightness: 0.48, fit: 'cover' },
    },
  },
  {
    id: 'obsidian-studio',
    name: '黑曜极简纯色',
    desc: '高对比暗黑纯色质感，极致聚焦歌词与音质',
    patch: {
      accentColor: '#fa2d48',
      materials: {
        sidebar: { material: 'solid', opacity: 0.92, blur: 0, saturation: 100, borderOpacity: 0.1, tintMode: 'dark' },
        content: { material: 'solid', opacity: 0.88, blur: 0, saturation: 100, borderOpacity: 0.08, tintMode: 'dark' },
        playerBar: { material: 'solid', opacity: 0.94, blur: 0, saturation: 100, borderOpacity: 0.14, tintMode: 'dark' },
        lyricsPanel: { material: 'frosted', opacity: 0.45, blur: 16, saturation: 130, borderOpacity: 0.08, tintMode: 'dark' },
        overlay: { material: 'solid', opacity: 0.96, blur: 0, saturation: 100, borderOpacity: 0.14, tintMode: 'dark' },
      },
      flowingLight: { enabled: true, style: 'prism-halo', intensity: 0.38, speed: 0.7, audioReactive: true, edgeShimmer: true },
      background: { mode: 'none', customImagePath: null, gradientPresetId: 'obsidian-gold', opacity: 0.25, blur: 40, brightness: 0.45, fit: 'cover' },
    },
  },
];

function buildModuleBg(cfg: ModuleMaterialConfig, palette: ColorPalette): string {
  const a = Math.max(0, Math.min(1, cfg.opacity));
  const [r1, g1, b1] = palette.primary;
  const [r2, g2, b2] = palette.secondary;

  if (cfg.tintMode === 'light') {
    const baseA = a * 0.24;
    if (cfg.material === 'liquid-glass') {
      return `linear-gradient(155deg, rgba(255,255,255,${(baseA + 0.09).toFixed(3)}), rgba(235,238,248,${baseA.toFixed(3)}))`;
    }
    return `rgba(245, 246, 252, ${baseA.toFixed(3)})`;
  }

  if (cfg.tintMode === 'album') {
    const dr = Math.round(r1 * 0.24 + 12);
    const dg = Math.round(g1 * 0.24 + 12);
    const db = Math.round(b1 * 0.24 + 18);
    const dr2 = Math.round(r2 * 0.22 + 10);
    const dg2 = Math.round(g2 * 0.22 + 10);
    const db2 = Math.round(b2 * 0.22 + 16);
    if (cfg.material === 'liquid-glass') {
      return `linear-gradient(145deg, rgba(${dr},${dg},${db},${Math.min(0.95, a * 0.92).toFixed(3)}), rgba(${dr2},${dg2},${db2},${Math.min(0.98, a * 1.05).toFixed(3)}))`;
    }
    if (cfg.material === 'mica') {
      return `radial-gradient(circle at 12% 0%, rgba(${r1},${g1},${b1},${(a * 0.22).toFixed(3)}), rgba(${dr2},${dg2},${db2},${a.toFixed(3)}) 68%)`;
    }
    return `rgba(${dr}, ${dg}, ${db}, ${a.toFixed(3)})`;
  }

  // Dark tint
  if (cfg.material === 'liquid-glass') {
    return `linear-gradient(155deg, rgba(32,34,46,${Math.min(0.96, a * 0.9).toFixed(3)}), rgba(14,15,22,${Math.min(0.98, a * 1.06).toFixed(3)}))`;
  }
  if (cfg.material === 'mica') {
    return `linear-gradient(160deg, rgba(26,27,36,${a.toFixed(3)}), rgba(16,17,24,${Math.min(0.98, a * 1.08).toFixed(3)}))`;
  }
  if (cfg.material === 'solid') {
    return `rgba(17, 18, 24, ${a.toFixed(3)})`;
  }
  return `rgba(18, 19, 27, ${a.toFixed(3)})`;
}

export function applyThemeVariables(settings: AppSettings, palette: ColorPalette): void {
  const root = document.documentElement;
  root.style.setProperty('--accent', settings.accentColor || '#fa2d48');
  root.style.setProperty('--pal-1', palette.primary.join(', '));
  root.style.setProperty('--pal-2', palette.secondary.join(', '));
  root.style.setProperty('--pal-3', palette.tertiary.join(', '));
  root.style.setProperty('--pal-4', palette.accent.join(', '));

  const gameMode = settings.performance?.gameMode ?? false;

  for (const key of Object.keys(settings.materials) as ModuleKey[]) {
    const cfg = settings.materials[key];
    let blur = cfg.material === 'solid' ? 0 : cfg.blur;
    if (gameMode) {
      // In Game Mode, disable heavy backdrop blur on the large scrolling content area and cap other surfaces
      blur = key === 'content' ? 0 : Math.min(blur, 10);
    }
    const sat = cfg.material === 'solid' || blur === 0 ? 100 : cfg.saturation;
    const noiseOpacity =
      gameMode
        ? '0'
        : cfg.material === 'acrylic'
          ? '0.06'
          : cfg.material === 'mica'
            ? '0.025'
            : '0';
    const specularOpacity =
      cfg.material === 'liquid-glass'
        ? '0.32'
        : cfg.material === 'acrylic'
          ? '0.16'
          : cfg.material === 'frosted'
            ? '0.1'
            : '0.06';

    const backdropValue = blur <= 0 ? 'none' : `blur(${blur}px) saturate(${sat}%)`;

    root.style.setProperty(`--mod-${key}-bg`, buildModuleBg(cfg, palette));
    root.style.setProperty(`--mod-${key}-blur`, `${blur}px`);
    root.style.setProperty(`--mod-${key}-sat`, `${sat}%`);
    root.style.setProperty(`--mod-${key}-backdrop`, backdropValue);
    root.style.setProperty(
      `--mod-${key}-border`,
      `rgba(255, 255, 255, ${cfg.borderOpacity.toFixed(3)})`
    );
    root.style.setProperty(`--mod-${key}-noise`, noiseOpacity);
    root.style.setProperty(`--mod-${key}-specular`, specularOpacity);
  }
}
