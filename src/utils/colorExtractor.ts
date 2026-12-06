import type { ColorPalette } from '../types/music';

export const DEFAULT_PALETTE: ColorPalette = {
  primary: [195, 42, 88],
  secondary: [68, 52, 168],
  tertiary: [24, 118, 165],
  accent: [250, 45, 72],
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    case b:
      h = (r - g) / d + 4;
      break;
  }
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function enhanceForAura(rgb: [number, number, number]): [number, number, number] {
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const boostedS = Math.min(0.92, Math.max(0.45, s * 1.25));
  const clampedL = Math.min(0.62, Math.max(0.28, l));
  return hslToRgb(h, boostedS, clampedL);
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export async function extractPaletteFromImage(imageUrl: string | null): Promise<ColorPalette> {
  if (!imageUrl) return DEFAULT_PALETTE;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(DEFAULT_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize into 24-step buckets and score by vibrancy + frequency
        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number; score: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [, s, l] = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.94) continue;

          const kr = Math.floor(r / 24);
          const kg = Math.floor(g / 24);
          const kb = Math.floor(b / 24);
          const key = `${kr},${kg},${kb}`;
          const weight = 0.35 + s * 2.1 + (1 - Math.abs(l - 0.5) * 1.4);

          const entry = buckets.get(key);
          if (entry) {
            entry.r += r;
            entry.g += g;
            entry.b += b;
            entry.count++;
            entry.score += weight;
          } else {
            buckets.set(key, { r, g, b, count: 1, score: weight });
          }
        }

        const sorted = Array.from(buckets.values())
          .sort((a, b) => b.score - a.score)
          .map(
            (e) =>
              [
                Math.round(e.r / e.count),
                Math.round(e.g / e.count),
                Math.round(e.b / e.count),
              ] as [number, number, number]
          );

        if (sorted.length === 0) {
          resolve(DEFAULT_PALETTE);
          return;
        }

        const picked: Array<[number, number, number]> = [enhanceForAura(sorted[0])];
        for (const candidate of sorted.slice(1)) {
          const enhanced = enhanceForAura(candidate);
          if (picked.every((p) => colorDist(p, enhanced) > 68)) {
            picked.push(enhanced);
          }
          if (picked.length >= 4) break;
        }

        // Fill remaining slots with harmonious hue rotations if artwork is monochromatic
        while (picked.length < 4) {
          const [h, s, l] = rgbToHsl(picked[0][0], picked[0][1], picked[0][2]);
          const shift = picked.length === 1 ? 0.12 : picked.length === 2 ? -0.14 : 0.45;
          const nextH = (h + shift + 1) % 1;
          picked.push(hslToRgb(nextH, Math.min(0.88, s + 0.1), Math.max(0.32, l)));
        }

        resolve({
          primary: picked[0],
          secondary: picked[1],
          tertiary: picked[2],
          accent: picked[3],
        });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = imageUrl;
  });
}
