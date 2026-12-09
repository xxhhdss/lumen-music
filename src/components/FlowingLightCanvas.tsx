import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';
import type { ColorPalette } from '../types/music';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  cur: [number, number, number],
  target: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(cur[0], target[0], t), lerp(cur[1], target[1], t), lerp(cur[2], target[2], t)];
}

export function FlowingLightCanvas() {
  const { settings, palette, effectsSleeping, documentHidden } = useApp();
  const { getAudioEnergy, isPlaying } = useAudio();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetPaletteRef = useRef<ColorPalette>(palette);
  const smoothPaletteRef = useRef<ColorPalette>({
    primary: [...palette.primary],
    secondary: [...palette.secondary],
    tertiary: [...palette.tertiary],
    accent: [...palette.accent],
  });
  const settingsRef = useRef(settings?.flowingLight);
  const isPlayingRef = useRef(isPlaying);
  const energySmoothRef = useRef({ bass: 0, mid: 0, overall: 0 });
  const timeRef = useRef(0);

  const enabled = Boolean(settings?.flowingLight.enabled && settings.flowingLight.style !== 'off');
  const fpsLimit = settings?.performance?.canvasFpsLimit ?? 30;
  const gameMode = settings?.performance?.gameMode ?? false;
  const targetFps = gameMode ? Math.min(24, fpsLimit) : fpsLimit;

  useEffect(() => {
    targetPaletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    settingsRef.current = settings?.flowingLight;
  }, [settings?.flowingLight]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Compact internal buffer upscaled smoothly by GPU bilinear filtering (2.25x fewer pixels than 480x300)
    const W = 320;
    const H = 200;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }

    const drawAppleMesh = (
      pal: ColorPalette,
      t: number,
      intensity: number,
      bassBoost: number,
      midBoost: number
    ) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);

      const [pr, pg, pb] = pal.primary;
      const [sr, sg, sb] = pal.secondary;
      const [tr, tg, tb] = pal.tertiary;
      const [ar, ag, ab] = pal.accent;

      const blobs: Array<{
        x: number;
        y: number;
        r: number;
        rgb: [number, number, number];
        alpha: number;
      }> = [
        {
          x: W * (0.28 + 0.24 * Math.sin(t * 0.42)),
          y: H * (0.34 + 0.22 * Math.cos(t * 0.36)),
          r: W * (0.52 + bassBoost * 0.14),
          rgb: [pr, pg, pb],
          alpha: 0.72 * intensity,
        },
        {
          x: W * (0.74 + 0.22 * Math.cos(t * 0.34 + 1.1)),
          y: H * (0.64 + 0.24 * Math.sin(t * 0.41 + 0.6)),
          r: W * (0.5 + midBoost * 0.12),
          rgb: [sr, sg, sb],
          alpha: 0.68 * intensity,
        },
        {
          x: W * (0.55 + 0.28 * Math.sin(t * 0.29 + 2.4)),
          y: H * (0.26 + 0.26 * Math.sin(t * 0.38 + 1.8)),
          r: W * (0.44 + bassBoost * 0.1),
          rgb: [tr, tg, tb],
          alpha: 0.58 * intensity,
        },
        {
          x: W * (0.22 + 0.32 * Math.cos(t * 0.31 + 4.1)),
          y: H * (0.76 + 0.18 * Math.sin(t * 0.47 + 2.9)),
          r: W * (0.42 + midBoost * 0.14),
          rgb: [ar, ag, ab],
          alpha: 0.52 * intensity,
        },
        {
          x: W * (0.5 + 0.18 * Math.cos(t * 0.53)),
          y: H * (0.5 + 0.16 * Math.sin(t * 0.49)),
          r: W * (0.36 + bassBoost * 0.16),
          rgb: [Math.min(255, pr + 36), Math.min(255, pg + 24), Math.min(255, pb + 36)],
          alpha: (0.26 + bassBoost * 0.2) * intensity,
        },
      ];

      ctx.globalCompositeOperation = 'screen';
      for (const b of blobs) {
        const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        const r = Math.round(b.rgb[0]);
        const g = Math.round(b.rgb[1]);
        const bl = Math.round(b.rgb[2]);
        grad.addColorStop(0, `rgba(${r},${g},${bl},${b.alpha.toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(${r},${g},${bl},${(b.alpha * 0.42).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${bl},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }
    };

    const drawAurora = (
      pal: ColorPalette,
      t: number,
      intensity: number,
      bassBoost: number,
      midBoost: number
    ) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen';

      const ribbons = [
        { rgb: pal.primary, yBase: 0.3, amp: 29, freq: 0.016, phase: 0, width: 76 },
        { rgb: pal.tertiary, yBase: 0.52, amp: 34, freq: 0.013, phase: 1.9, width: 84 },
        { rgb: pal.secondary, yBase: 0.72, amp: 25, freq: 0.019, phase: 3.4, width: 70 },
        { rgb: pal.accent, yBase: 0.42, amp: 31, freq: 0.012, phase: 4.8, width: 64 },
      ];

      // Layered translucent strokes avoid expensive per-frame 2D ctx.filter Gaussian blur
      for (const rib of ribbons) {
        ctx.beginPath();
        const r = Math.round(rib.rgb[0]);
        const g = Math.round(rib.rgb[1]);
        const b = Math.round(rib.rgb[2]);

        for (let x = -28; x <= W + 28; x += 20) {
          const y =
            H * rib.yBase +
            Math.sin(x * rib.freq + t * 0.75 + rib.phase) * (rib.amp + bassBoost * 16) +
            Math.cos(x * rib.freq * 0.55 - t * 0.45 + rib.phase) * (16 + midBoost * 11);
          if (x === -28) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const baseWidth = rib.width + bassBoost * 22;
        const baseAlpha = Math.min(0.65, (0.34 + bassBoost * 0.18) * intensity);

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const outerGrad = ctx.createLinearGradient(0, 0, W, H);
        outerGrad.addColorStop(0, `rgba(${r},${g},${b},0)`);
        outerGrad.addColorStop(0.25, `rgba(${r},${g},${b},${(baseAlpha * 0.36).toFixed(3)})`);
        outerGrad.addColorStop(0.75, `rgba(${r},${g},${b},${(baseAlpha * 0.3).toFixed(3)})`);
        outerGrad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.strokeStyle = outerGrad;
        ctx.lineWidth = baseWidth * 1.45;
        ctx.stroke();

        const innerGrad = ctx.createLinearGradient(0, 0, W, H);
        innerGrad.addColorStop(0, `rgba(${r},${g},${b},0)`);
        innerGrad.addColorStop(0.3, `rgba(${r},${g},${b},${(baseAlpha * 0.75).toFixed(3)})`);
        innerGrad.addColorStop(0.7, `rgba(${r},${g},${b},${(baseAlpha * 0.65).toFixed(3)})`);
        innerGrad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.strokeStyle = innerGrad;
        ctx.lineWidth = baseWidth * 0.68;
        ctx.stroke();
      }
    };

    const drawPrismHalo = (
      pal: ColorPalette,
      t: number,
      intensity: number,
      bassBoost: number,
      midBoost: number
    ) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen';

      const cx = W * 0.5;
      const cy = H * 0.48;
      const colors = [pal.primary, pal.secondary, pal.tertiary, pal.accent];

      for (let i = 0; i < 4; i++) {
        const angle = t * (0.38 + i * 0.07) + (i * Math.PI) / 2;
        const dist = 42 + i * 11 + bassBoost * 18;
        const x = cx + Math.cos(angle) * dist * 1.45;
        const y = cy + Math.sin(angle) * dist * 0.85;
        const radius = 94 + midBoost * 34 + (i % 2) * 24;

        const [r, g, b] = colors[i].map(Math.round);
        const a = Math.min(0.8, (0.5 + bassBoost * 0.24) * intensity);
        const grad = ctx.createRadialGradient(x, y, 5, x, y, radius);
        grad.addColorStop(0, `rgba(${r},${g},${b},${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${r},${g},${b},${(a * 0.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      // Soft multi-pass luminous ring orbit (no expensive ctx.filter blur)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.25);
      ctx.scale(1.35, 0.85);
      const ringGrad = ctx.createLinearGradient(-88, -88, 88, 88);
      const [p1r, p1g, p1b] = pal.primary.map(Math.round);
      const [p3r, p3g, p3b] = pal.tertiary.map(Math.round);
      ringGrad.addColorStop(0, `rgba(${p1r},${p1g},${p1b},${(0.32 * intensity).toFixed(3)})`);
      ringGrad.addColorStop(0.5, `rgba(255,255,255,${(0.14 * intensity).toFixed(3)})`);
      ringGrad.addColorStop(1, `rgba(${p3r},${p3g},${p3b},${(0.32 * intensity).toFixed(3)})`);
      const ringR = 72 + bassBoost * 12;
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 26 + bassBoost * 14;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 10 + bassBoost * 6;
      ctx.stroke();
      ctx.restore();
    };

    const drawFrame = (dt: number) => {
      const cfg = settingsRef.current;
      if (!cfg || !cfg.enabled || cfg.style === 'off') {
        ctx.clearRect(0, 0, W, H);
        return;
      }

      const target = targetPaletteRef.current;
      const cur = smoothPaletteRef.current;
      const colorStep = Math.min(1, dt * 1.8);
      cur.primary = lerpRgb(cur.primary, target.primary, colorStep);
      cur.secondary = lerpRgb(cur.secondary, target.secondary, colorStep);
      cur.tertiary = lerpRgb(cur.tertiary, target.tertiary, colorStep);
      cur.accent = lerpRgb(cur.accent, target.accent, colorStep);

      const rawEnergy =
        cfg.audioReactive && !effectsSleeping ? getAudioEnergy() : { bass: 0, mid: 0, overall: 0 };
      const smooth = energySmoothRef.current;
      const energyLerp = Math.min(1, dt * 8);
      smooth.bass = lerp(smooth.bass, rawEnergy.bass, energyLerp);
      smooth.mid = lerp(smooth.mid, rawEnergy.mid, energyLerp);
      smooth.overall = lerp(smooth.overall, rawEnergy.overall, energyLerp);

      const motionFactor = isPlayingRef.current ? 1.0 : 0.35;
      timeRef.current += dt * cfg.speed * motionFactor * (1 + smooth.bass * 0.55);

      const intensity = Math.max(0, Math.min(1, cfg.intensity));
      if (cfg.style === 'apple-mesh') {
        drawAppleMesh(cur, timeRef.current, intensity, smooth.bass, smooth.mid);
      } else if (cfg.style === 'aurora') {
        drawAurora(cur, timeRef.current, intensity, smooth.bass, smooth.mid);
      } else if (cfg.style === 'prism-halo') {
        drawPrismHalo(cur, timeRef.current, intensity, smooth.bass, smooth.mid);
      }
    };

    // When sleeping (unfocused or hidden in tray): draw 0 rAF frames so GPU/DWM usage drops to zero!
    // If visible on a second monitor or restored from tray, keep the frozen ambient frame cleanly in place.
    if (effectsSleeping) {
      if (!documentHidden && timeRef.current === 0) {
        drawFrame(0.016);
      }
      const onForceRepaint = () => {
        if (!document.hidden) drawFrame(0.016);
      };
      window.addEventListener('lumen-force-repaint', onForceRepaint);
      return () => {
        window.removeEventListener('lumen-force-repaint', onForceRepaint);
      };
    }

    const minFrameMs = 1000 / Math.max(12, targetFps);
    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = lastTs - minFrameMs; // draw immediately on wakeup

    const render = (now: number) => {
      if (now - lastDrawTs >= minFrameMs) {
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        lastDrawTs = now;
        drawFrame(dt);
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, effectsSleeping, documentHidden, targetFps, getAudioEnergy]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="flowing-light-canvas"
      aria-hidden="true"
    />
  );
}
