import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { useAudio } from '../context/AudioContext';

type StarTint = 'white' | 'cool' | 'warm' | 'palette';

interface Star {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  depth: number; // 0.2..1 (controls parallax speed & size)
  radius: number; // px
  baseAlpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  tint: StarTint;
  isHero: boolean;
}

interface ShootingStar {
  x: number; // px
  y: number; // px
  vx: number; // px/s
  vy: number; // px/s
  length: number;
  life: number;
  maxLife: number;
  width: number;
}

function generateStars(count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    const isHero = r > 0.91;
    const isMid = !isHero && r > 0.58;
    const depth = isHero
      ? 0.8 + Math.random() * 0.2
      : isMid
        ? 0.48 + Math.random() * 0.3
        : 0.2 + Math.random() * 0.28;
    const radius = isHero
      ? 1.55 + Math.random() * 0.85
      : isMid
        ? 0.95 + Math.random() * 0.55
        : 0.45 + Math.random() * 0.55;

    const tintRoll = Math.random();
    const tint: StarTint =
      tintRoll < 0.56
        ? 'white'
        : tintRoll < 0.78
          ? 'cool'
          : tintRoll < 0.9
            ? 'warm'
            : 'palette';

    stars.push({
      x: Math.random(),
      y: Math.random(),
      depth,
      radius,
      baseAlpha: isHero
        ? 0.72 + Math.random() * 0.28
        : isMid
          ? 0.42 + Math.random() * 0.38
          : 0.18 + Math.random() * 0.34,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.7 + Math.random() * 2.1,
      tint,
      isHero,
    });
  }
  return stars;
}

function createHaloSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (octx) {
    const grad = octx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
    grad.addColorStop(0.42, `rgba(${r},${g},${b},0.18)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    octx.fillStyle = grad;
    octx.fillRect(0, 0, size, size);
  }
  return off;
}

export function StarfieldCanvas() {
  const { settings, palette, effectsSleeping, documentHidden } = useApp();
  const { getAudioEnergy, isPlaying } = useAudio();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cfgRef = useRef(settings?.starfield);
  const paletteRef = useRef(palette);
  const isPlayingRef = useRef(isPlaying);
  const starsRef = useRef<Star[]>(generateStars(165));
  const lastDensityRef = useRef<number>(1.0);
  const elapsedRef = useRef<number>(0);
  const hasPaintedRef = useRef<boolean>(false);

  // Cached offscreen halo sprites eliminate per-frame createRadialGradient allocations
  const spritesRef = useRef<{
    white: HTMLCanvasElement;
    cool: HTMLCanvasElement;
    warm: HTMLCanvasElement;
    palette: HTMLCanvasElement;
    paletteKey: string;
    paletteCss: string;
  } | null>(null);

  const enabled = Boolean(settings?.starfield?.enabled);
  const fpsLimit = settings?.performance?.canvasFpsLimit ?? 30;
  const gameMode = settings?.performance?.gameMode ?? false;
  const targetFps = gameMode ? Math.min(24, fpsLimit) : fpsLimit;

  useEffect(() => {
    cfgRef.current = settings?.starfield;
    const density = settings?.starfield?.density ?? 1.0;
    if (Math.abs(density - lastDensityRef.current) > 0.04) {
      lastDensityRef.current = density;
      const targetCount = Math.max(30, Math.min(360, Math.round(165 * density)));
      starsRef.current = generateStars(targetCount);
    }
  }, [settings?.starfield]);

  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    if (!spritesRef.current) {
      const [pr, pg, pb] = paletteRef.current.primary;
      const mr = Math.min(255, Math.round(pr * 0.42 + 165));
      const mg = Math.min(255, Math.round(pg * 0.42 + 165));
      const mb = Math.min(255, Math.round(pb * 0.42 + 165));
      spritesRef.current = {
        white: createHaloSprite(255, 255, 255),
        cool: createHaloSprite(204, 228, 255),
        warm: createHaloSprite(255, 238, 212),
        palette: createHaloSprite(mr, mg, mb),
        paletteKey: `${mr},${mg},${mb}`,
        paletteCss: `rgb(${mr},${mg},${mb})`,
      };
    }

    const ensurePaletteSprite = () => {
      const cache = spritesRef.current!;
      const [pr, pg, pb] = paletteRef.current.primary;
      const mr = Math.min(255, Math.round(pr * 0.42 + 165));
      const mg = Math.min(255, Math.round(pg * 0.42 + 165));
      const mb = Math.min(255, Math.round(pb * 0.42 + 165));
      const key = `${mr},${mg},${mb}`;
      if (cache.paletteKey !== key) {
        cache.paletteKey = key;
        cache.paletteCss = `rgb(${mr},${mg},${mb})`;
        cache.palette = createHaloSprite(mr, mg, mb);
      }
      return cache;
    };

    const maxDpr = gameMode ? 1 : 1.25;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const nextW = Math.max(1, Math.floor(width * dpr));
      const nextH = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const shootingStars: ShootingStar[] = [];
    let nextMeteorCooldown = 2.8 + Math.random() * 4.5;
    let smoothEnergy = 0;

    const spawnMeteor = () => {
      const fromRight = Math.random() > 0.3;
      const startX = fromRight
        ? width * (0.35 + Math.random() * 0.65)
        : width * (0.05 + Math.random() * 0.45);
      const startY = height * (0.03 + Math.random() * 0.34);
      const angle = fromRight
        ? (138 + Math.random() * 20) * (Math.PI / 180)
        : (24 + Math.random() * 20) * (Math.PI / 180);
      const spd = 620 + Math.random() * 420;
      shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        length: 95 + Math.random() * 110,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.55,
        width: 1.2 + Math.random() * 0.8,
      });
    };

    const drawFrame = (dt: number, animate: boolean) => {
      const cfg = cfgRef.current;
      if (!cfg || !cfg.enabled) {
        ctx.clearRect(0, 0, width, height);
        return;
      }

      const cache = ensurePaletteSprite();
      const rawEnergy = animate && cfg.audioReactive ? getAudioEnergy().overall : 0;
      smoothEnergy += (rawEnergy - smoothEnergy) * Math.min(1, dt * 7);

      const speedMul = Math.max(0.1, cfg.speed);
      const brightness = Math.max(0.1, Math.min(1.2, cfg.brightness));
      if (animate) {
        elapsedRef.current += dt * speedMul;
      }
      const elapsed = elapsedRef.current;

      ctx.clearRect(0, 0, width, height);

      const driftX = animate ? dt * 0.0028 * speedMul * (isPlayingRef.current ? 1 : 0.45) : 0;
      const driftY = animate ? dt * 0.0014 * speedMul * (isPlayingRef.current ? 1 : 0.45) : 0;

      const stars = starsRef.current;
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        if (animate) {
          st.x -= driftX * st.depth;
          st.y -= driftY * st.depth;
          if (st.x < -0.01) st.x += 1.02;
          if (st.y < -0.01) st.y += 1.02;
        }

        const px = st.x * width;
        const py = st.y * height;

        const wave = 0.62 + 0.38 * Math.sin(elapsed * st.twinkleSpeed + st.twinklePhase);
        const beatBoost = st.isHero ? 1 + smoothEnergy * 0.55 : 1 + smoothEnergy * 0.22;
        const alpha = Math.min(1, st.baseAlpha * wave * brightness * beatBoost);

        const colorCss =
          st.tint === 'cool'
            ? 'rgb(204,228,255)'
            : st.tint === 'warm'
              ? 'rgb(255,238,212)'
              : st.tint === 'palette'
                ? cache.paletteCss
                : 'rgb(255,255,255)';

        if (st.isHero) {
          const haloR = st.radius * (4.4 + smoothEnergy * 2.2);
          const sprite =
            st.tint === 'cool'
              ? cache.cool
              : st.tint === 'warm'
                ? cache.warm
                : st.tint === 'palette'
                  ? cache.palette
                  : cache.white;
          ctx.globalAlpha = Math.min(1, alpha * 0.9);
          ctx.drawImage(sprite, px - haloR, py - haloR, haloR * 2, haloR * 2);

          // Delicate 4-point optical star sparkle
          const arm = st.radius * (3.2 + wave * 1.8 + smoothEnergy * 2.4);
          ctx.globalAlpha = Math.min(1, alpha * 0.52);
          ctx.strokeStyle = colorCss;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(px - arm, py);
          ctx.lineTo(px + arm, py);
          ctx.moveTo(px, py - arm);
          ctx.lineTo(px, py + arm);
          ctx.stroke();
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorCss;
        if (st.radius < 0.95) {
          const d = st.radius * 2;
          ctx.fillRect(px - st.radius, py - st.radius, d, d);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, st.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (animate && cfg.shootingStars && !gameMode) {
        nextMeteorCooldown -= dt * Math.max(0.5, speedMul);
        if (nextMeteorCooldown <= 0 && shootingStars.length < 2) {
          spawnMeteor();
          nextMeteorCooldown = 3.8 + Math.random() * 6.5;
        }
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const m = shootingStars[i];
        m.life += dt;
        if (m.life >= m.maxLife) {
          shootingStars.splice(i, 1);
          continue;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;

        const progress = m.life / m.maxLife;
        const fade = Math.sin(progress * Math.PI);
        const speedLen = Math.hypot(m.vx, m.vy) || 1;
        const dx = (m.vx / speedLen) * m.length;
        const dy = (m.vy / speedLen) * m.length;
        const tailX = m.x - dx;
        const tailY = m.y - dy;

        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        const headAlpha = Math.min(1, fade * brightness * 0.95);
        grad.addColorStop(0, `rgba(255,255,255,${headAlpha.toFixed(3)})`);
        grad.addColorStop(0.25, `rgba(215,232,255,${(headAlpha * 0.6).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');

        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = m.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        ctx.globalAlpha = headAlpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.width * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      hasPaintedRef.current = true;
    };

    // True zero-rAF sleep when unfocused or hidden in tray (preserves crisp static starfield on screen)
    if (effectsSleeping) {
      if (!documentHidden && !hasPaintedRef.current) {
        drawFrame(0.016, false);
      }
      const onResizeWhileSleeping = () => {
        resize();
        if (!documentHidden) drawFrame(0.016, false);
      };
      const onForceRepaint = () => {
        if (!document.hidden) {
          resize();
          drawFrame(0.016, false);
        }
      };
      window.removeEventListener('resize', resize);
      window.addEventListener('resize', onResizeWhileSleeping);
      window.addEventListener('lumen-force-repaint', onForceRepaint);
      return () => {
        window.removeEventListener('resize', onResizeWhileSleeping);
        window.removeEventListener('lumen-force-repaint', onForceRepaint);
      };
    }

    const minFrameMs = 1000 / Math.max(12, targetFps);
    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = lastTs - minFrameMs;

    const render = (now: number) => {
      if (now - lastDrawTs >= minFrameMs) {
        const dt = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        lastDrawTs = now;
        drawFrame(dt, true);
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, effectsSleeping, documentHidden, targetFps, gameMode, getAudioEnergy]);

  if (!enabled) return null;

  return <canvas ref={canvasRef} className="starfield-canvas" aria-hidden="true" />;
}
