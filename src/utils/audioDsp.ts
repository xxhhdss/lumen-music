import type { AudioFxConfig, AudioFxPresetId, ReverbSpace } from '../types/music';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;

export interface AudioFxPresetDefinition {
  id: Exclude<AudioFxPresetId, 'custom'>;
  name: string;
  badge: string;
  desc: string;
  config: Omit<AudioFxConfig, 'enabled' | 'preset'>;
}

export const REVERB_SPACE_LABELS: Record<ReverbSpace, { name: string; desc: string }> = {
  studio: { name: '全景影院', desc: '通透短混响与清晰早期反射' },
  hall: { name: '金色音乐厅', desc: '宏大温暖的交响厅堂空间感' },
  club: { name: 'Livehouse', desc: '紧致有力的现场近场包围' },
  dome: { name: '星穹大厅', desc: '空灵深邃的宇宙级延展尾音' },
};

export const AUDIO_FX_PRESETS: AudioFxPresetDefinition[] = [
  {
    id: 'off',
    name: '原声直通',
    badge: '无损',
    desc: '零染色纯直通输出，还原原始母带',
    config: {
      spatialWidth: 1.0,
      reverbMix: 0,
      reverbSpace: 'studio',
      bassBoost: 0,
      vocalClarity: 0,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
  },
  {
    id: 'dolby',
    name: '杜比全景声效',
    badge: '空间音频',
    desc: '影院级宽阔包围感、饱满低频与通透高音',
    config: {
      spatialWidth: 1.52,
      reverbMix: 0.17,
      reverbSpace: 'studio',
      bassBoost: 2.5,
      vocalClarity: 2.0,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [3.2, 2.4, 1.0, -0.5, 0.2, 1.0, 2.2, 2.6, 3.4, 3.8],
    },
  },
  {
    id: 'surround',
    name: '360° 空间环绕',
    badge: '广角声场',
    desc: '大幅拓宽左右立体声场，乐器分离清晰立体',
    config: {
      spatialWidth: 1.72,
      reverbMix: 0.22,
      reverbSpace: 'studio',
      bassBoost: 1.5,
      vocalClarity: 1.2,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [1.8, 1.4, 0.4, -0.8, 0, 0.6, 1.5, 2.4, 3.0, 2.6],
    },
  },
  {
    id: 'orbit3d',
    name: '3D 流动环绕',
    badge: '8D 环耳',
    desc: '声源柔和 360° 环绕耳畔漫游，耳机党绝佳',
    config: {
      spatialWidth: 1.58,
      reverbMix: 0.24,
      reverbSpace: 'dome',
      bassBoost: 1.5,
      vocalClarity: 1.0,
      orbit3d: true,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [2.0, 1.5, 0.5, 0, 0.4, 0.8, 1.6, 2.0, 2.8, 3.0],
    },
  },
  {
    id: 'hall',
    name: 'Live 音乐厅',
    badge: '现场沉浸',
    desc: '还原大型音乐厅自然混响与温暖残响',
    config: {
      spatialWidth: 1.38,
      reverbMix: 0.34,
      reverbSpace: 'hall',
      bassBoost: 1.2,
      vocalClarity: 0.8,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [1.5, 2.0, 1.2, 0.4, -0.4, 0.2, 1.0, 1.6, 2.2, 1.8],
    },
  },
  {
    id: 'bass',
    name: '超重低音',
    badge: 'Bass+',
    desc: '澎湃深潜低频与鼓点冲击力，电音/摇滚利器',
    config: {
      spatialWidth: 1.18,
      reverbMix: 0.08,
      reverbSpace: 'club',
      bassBoost: 5.5,
      vocalClarity: 0.6,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [5.5, 4.8, 2.8, 0.5, -1.0, -0.4, 0.8, 1.4, 1.8, 1.5],
    },
  },
  {
    id: 'vocal',
    name: '清澈人声 (ACG)',
    badge: '人声凸显',
    desc: '凸显歌手咬字与甜美空气感，适合日系/流行',
    config: {
      spatialWidth: 1.16,
      reverbMix: 0.1,
      reverbSpace: 'studio',
      bassBoost: -0.5,
      vocalClarity: 3.6,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [-1.0, -0.5, 0, 0.6, 1.8, 2.8, 3.4, 2.2, 1.6, 2.0],
    },
  },
  {
    id: 'hifi',
    name: 'Hi-Fi 透明解析',
    badge: '高解析',
    desc: '轻度微调空气感与微动态，乐器细节丝滑通透',
    config: {
      spatialWidth: 1.22,
      reverbMix: 0.05,
      reverbSpace: 'studio',
      bassBoost: 0.8,
      vocalClarity: 1.0,
      orbit3d: false,
      orbitSpeed: 0.14,
      limiter: true,
      eqBands: [1.2, 0.8, 0, -0.4, 0, 0.4, 1.2, 2.0, 2.8, 3.4],
    },
  },
  {
    id: 'cosmos',
    name: '空灵星穹',
    badge: '宇宙声场',
    desc: '深邃缥缈的星际混响与宽广回荡，配星空绝配',
    config: {
      spatialWidth: 1.66,
      reverbMix: 0.42,
      reverbSpace: 'dome',
      bassBoost: 1.5,
      vocalClarity: 1.2,
      orbit3d: false,
      orbitSpeed: 0.1,
      limiter: true,
      eqBands: [2.2, 1.6, 0.4, -0.6, 0, 0.8, 1.4, 2.6, 3.8, 4.2],
    },
  },
];

export function getAudioFxPresetLabel(cfg?: AudioFxConfig | null): string {
  if (!cfg || !cfg.enabled || cfg.preset === 'off') return '原声直通';
  if (cfg.preset === 'custom') return '自定义声效';
  return AUDIO_FX_PRESETS.find((p) => p.id === cfg.preset)?.name ?? '自定义声效';
}

export function buildPresetConfig(id: Exclude<AudioFxPresetId, 'custom'>): AudioFxConfig {
  const found = AUDIO_FX_PRESETS.find((p) => p.id === id) ?? AUDIO_FX_PRESETS[0];
  return {
    enabled: id !== 'off',
    preset: id,
    ...found.config,
    eqBands: [...found.config.eqBands],
  };
}

/**
 * Generates a decorrelated stereo impulse response buffer tailored to the chosen acoustic space.
 * Pure procedural synthesis (zero external audio asset files, ~3ms generation time, cached per room).
 */
function createImpulseResponse(ctx: AudioContext, space: ReverbSpace): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const spec: Record<
    ReverbSpace,
    { duration: number; decay: number; earlyDensity: number; hfRoll: number }
  > = {
    studio: { duration: 0.72, decay: 3.4, earlyDensity: 0.55, hfRoll: 0.35 },
    hall: { duration: 1.95, decay: 2.6, earlyDensity: 0.42, hfRoll: 0.55 },
    club: { duration: 0.95, decay: 3.1, earlyDensity: 0.62, hfRoll: 0.48 },
    dome: { duration: 2.65, decay: 2.15, earlyDensity: 0.32, hfRoll: 0.28 },
  };

  const { duration, decay, earlyDensity, hfRoll } = spec[space];
  const length = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Deterministic pseudo-random generator for clean, repeatable stereo decorrelation
  let seedL = space.charCodeAt(0) * 9973 + 137;
  let seedR = space.charCodeAt(1) * 7919 + 521;
  const nextRand = (isRight: boolean) => {
    if (isRight) {
      seedR = (seedR * 1664525 + 1013904223) >>> 0;
      return (seedR / 0xffffffff) * 2 - 1;
    }
    seedL = (seedL * 1664525 + 1013904223) >>> 0;
    return (seedL / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const isRight = ch === 1;
    let lpState = 0;
    // Early reflections taps (distinct L/R arrival times for natural spaciousness)
    const earlyTapsMs = isRight
      ? [11, 19, 29, 43, 61, 83]
      : [13, 23, 34, 49, 67, 89];

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const white = nextRand(isRight);
      // Progressive one-pole lowpass damping simulates air absorption in real rooms
      const damp = Math.min(0.92, hfRoll + t * 0.45);
      lpState = lpState * damp + white * (1 - damp);
      // Soft initial attack fade-in (~8ms) prevents metallic transient slap
      const attack = Math.min(1, i / (sampleRate * 0.008));
      data[i] = lpState * env * attack * 0.65;
    }

    for (let k = 0; k < earlyTapsMs.length; k++) {
      const idx = Math.floor((earlyTapsMs[k] / 1000) * sampleRate);
      if (idx < length) {
        const amp = earlyDensity * Math.pow(0.76, k) * (k % 2 === 0 ? 1 : -1);
        data[idx] += amp * 0.55;
      }
    }
  }

  return buffer;
}

export class AudioDspEngine {
  readonly input: GainNode;
  readonly output: GainNode;

  private readonly ctx: AudioContext;
  private readonly eqFilters: BiquadFilterNode[];
  private readonly bassShelf: BiquadFilterNode;
  private readonly vocalPeak: BiquadFilterNode;

  // Phase-pure Mid/Side stereo spatializer + subtle surround Haas cross-delay
  private readonly dryPassGain: GainNode;
  private readonly midBlendGain: GainNode;
  private readonly sideExtraL: GainNode;
  private readonly sideExtraR: GainNode;
  private readonly haasSendGain: GainNode;
  private readonly spatialOut: GainNode;

  // 3D Audio-thread LFO Panner (0% JS main-thread overhead)
  private readonly panner: StereoPannerNode;
  private readonly orbitLfo: OscillatorNode;
  private readonly orbitDepth: GainNode;

  // Procedural Stereo Convolver Reverb
  private readonly reverbPreDelay: DelayNode;
  private readonly convolver: ConvolverNode;
  private readonly reverbDamp: BiquadFilterNode;
  private readonly reverbDryGain: GainNode;
  private readonly reverbWetGain: GainNode;
  private readonly irCache = new Map<ReverbSpace, AudioBuffer>();
  private currentSpace: ReverbSpace = 'studio';

  // Master Dynamics Soft Limiter + Makeup
  private readonly compressor: DynamicsCompressorNode;
  private readonly makeupGain: GainNode;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();

    // 1. 10-Band Parametric EQ
    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.frequency.value = freq;
      if (idx === 0) {
        f.type = 'lowshelf';
      } else if (idx === EQ_FREQUENCIES.length - 1) {
        f.type = 'highshelf';
      } else {
        f.type = 'peaking';
        f.Q.value = 1.4;
      }
      f.gain.value = 0;
      return f;
    });

    this.bassShelf = ctx.createBiquadFilter();
    this.bassShelf.type = 'lowshelf';
    this.bassShelf.frequency.value = 88;
    this.bassShelf.gain.value = 0;

    this.vocalPeak = ctx.createBiquadFilter();
    this.vocalPeak.type = 'peaking';
    this.vocalPeak.frequency.value = 2850;
    this.vocalPeak.Q.value = 1.05;
    this.vocalPeak.gain.value = 0;

    // Wire EQ chain
    let chainNode: AudioNode = this.input;
    for (const f of this.eqFilters) {
      chainNode.connect(f);
      chainNode = f;
    }
    chainNode.connect(this.bassShelf);
    this.bassShelf.connect(this.vocalPeak);

    // 2. Phase-pure Mid/Side Spatial Matrix
    // At width === 1.0: dryPassGain=1, midBlendGain=0, sideExtra=0, haas=0 => bit-clean pass-through!
    this.spatialOut = ctx.createGain();
    this.dryPassGain = ctx.createGain();
    this.dryPassGain.gain.value = 1;
    this.vocalPeak.connect(this.dryPassGain);
    this.dryPassGain.connect(this.spatialOut);

    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    this.vocalPeak.connect(splitter);

    // Mid bus = 0.5*(L + R) (used when narrowing width < 1.0)
    const midSum = ctx.createGain();
    midSum.gain.value = 0.5;
    splitter.connect(midSum, 0);
    splitter.connect(midSum, 1);

    this.midBlendGain = ctx.createGain();
    this.midBlendGain.gain.value = 0;
    midSum.connect(this.midBlendGain);
    this.midBlendGain.connect(merger, 0, 0);
    this.midBlendGain.connect(merger, 0, 1);

    // Side bus = 0.5*(L - R), high-passed at 135Hz so sub-bass stays tight & punchy in center
    const invR = ctx.createGain();
    invR.gain.value = -1;
    splitter.connect(invR, 1);

    const sideSum = ctx.createGain();
    sideSum.gain.value = 0.5;
    splitter.connect(sideSum, 0);
    invR.connect(sideSum);

    const sideHighPass = ctx.createBiquadFilter();
    sideHighPass.type = 'highpass';
    sideHighPass.frequency.value = 135;
    sideHighPass.Q.value = 0.707;
    sideSum.connect(sideHighPass);

    this.sideExtraL = ctx.createGain();
    this.sideExtraL.gain.value = 0;
    this.sideExtraR = ctx.createGain();
    this.sideExtraR.gain.value = 0;
    sideHighPass.connect(this.sideExtraL);
    sideHighPass.connect(this.sideExtraR);
    this.sideExtraL.connect(merger, 0, 0);
    this.sideExtraR.connect(merger, 0, 1);

    // Subtle decorrelated surround Haas micro-delay fed ONLY from high-passed Side (never blurs center vocal!)
    this.haasSendGain = ctx.createGain();
    this.haasSendGain.gain.value = 0;
    const haasLp = ctx.createBiquadFilter();
    haasLp.type = 'lowpass';
    haasLp.frequency.value = 6200;
    const delayL = ctx.createDelay(0.05);
    delayL.delayTime.value = 0.0085;
    const delayR = ctx.createDelay(0.05);
    delayR.delayTime.value = 0.0135;
    const delayInvR = ctx.createGain();
    delayInvR.gain.value = -1;

    sideHighPass.connect(this.haasSendGain);
    this.haasSendGain.connect(haasLp);
    haasLp.connect(delayL);
    haasLp.connect(delayR);
    delayL.connect(merger, 0, 0);
    delayR.connect(delayInvR);
    delayInvR.connect(merger, 0, 1);

    merger.connect(this.spatialOut);

    // 3. 3D Native Audio-Thread Orbit Panner
    this.panner = ctx.createStereoPanner();
    this.panner.pan.value = 0;
    this.orbitLfo = ctx.createOscillator();
    this.orbitLfo.type = 'sine';
    this.orbitLfo.frequency.value = 0.14;
    this.orbitDepth = ctx.createGain();
    this.orbitDepth.gain.value = 0;
    this.orbitLfo.connect(this.orbitDepth);
    this.orbitDepth.connect(this.panner.pan);
    this.orbitLfo.start();

    this.spatialOut.connect(this.panner);

    // 4. Stereo Convolver Acoustic Space Reverb
    this.reverbDryGain = ctx.createGain();
    this.reverbDryGain.gain.value = 1;
    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.value = 0;

    this.reverbPreDelay = ctx.createDelay(0.1);
    this.reverbPreDelay.delayTime.value = 0.012;
    this.convolver = ctx.createConvolver();
    this.convolver.normalize = true;
    this.reverbDamp = ctx.createBiquadFilter();
    this.reverbDamp.type = 'lowpass';
    this.reverbDamp.frequency.value = 9500;

    // 5. Master Soft Limiter + Makeup Gain
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = 0;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 1;
    this.compressor.attack.value = 0.005;
    this.compressor.release.value = 0.14;

    this.makeupGain = ctx.createGain();
    this.makeupGain.gain.value = 1;

    this.panner.connect(this.reverbDryGain);
    this.reverbDryGain.connect(this.compressor);

    this.panner.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.convolver);
    this.convolver.connect(this.reverbDamp);
    this.reverbDamp.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.compressor);

    this.compressor.connect(this.makeupGain);
    this.makeupGain.connect(this.output);
  }

  private ensureImpulse(space: ReverbSpace): void {
    if (this.convolver.buffer && this.currentSpace === space) return;
    let ir = this.irCache.get(space);
    if (!ir) {
      ir = createImpulseResponse(this.ctx, space);
      this.irCache.set(space, ir);
    }
    this.currentSpace = space;
    this.convolver.buffer = ir;
  }

  applyConfig(cfg?: AudioFxConfig | null): void {
    const now = this.ctx.currentTime;
    const tc = 0.025; // 25ms smooth ramp prevents audible clicks/pops

    const active = Boolean(cfg && cfg.enabled && cfg.preset !== 'off');

    if (!active || !cfg) {
      // True transparent unity bypass
      this.input.gain.setTargetAtTime(1.0, now, tc);
      for (const f of this.eqFilters) {
        f.gain.setTargetAtTime(0, now, tc);
      }
      this.bassShelf.gain.setTargetAtTime(0, now, tc);
      this.vocalPeak.gain.setTargetAtTime(0, now, tc);

      this.dryPassGain.gain.setTargetAtTime(1.0, now, tc);
      this.midBlendGain.gain.setTargetAtTime(0, now, tc);
      this.sideExtraL.gain.setTargetAtTime(0, now, tc);
      this.sideExtraR.gain.setTargetAtTime(0, now, tc);
      this.haasSendGain.gain.setTargetAtTime(0, now, tc);

      this.orbitDepth.gain.setTargetAtTime(0, now, tc);
      this.reverbDryGain.gain.setTargetAtTime(1.0, now, tc);
      this.reverbWetGain.gain.setTargetAtTime(0, now, tc);

      this.compressor.threshold.setTargetAtTime(0, now, tc);
      this.compressor.ratio.setTargetAtTime(1, now, tc);
      this.makeupGain.gain.setTargetAtTime(1.0, now, tc);
      return;
    }

    // 1. 10-band EQ + Bass/Vocal tone shapers
    const bands = cfg.eqBands?.length === 10 ? cfg.eqBands : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let maxPosDb = 0;
    for (let i = 0; i < this.eqFilters.length; i++) {
      const g = Math.max(-12, Math.min(12, Number(bands[i]) || 0));
      if (g > maxPosDb) maxPosDb = g;
      this.eqFilters[i].gain.setTargetAtTime(g, now, tc);
    }

    const bass = Math.max(-6, Math.min(10, Number(cfg.bassBoost) || 0));
    const vocal = Math.max(-4, Math.min(8, Number(cfg.vocalClarity) || 0));
    this.bassShelf.gain.setTargetAtTime(bass, now, tc);
    this.vocalPeak.gain.setTargetAtTime(vocal, now, tc);

    // Automatic headroom trim prevents digital clipping before the soft limiter
    const totalBoostDb = Math.max(0, maxPosDb * 0.45 + Math.max(0, bass) * 0.45 + Math.max(0, vocal) * 0.25);
    const inputTrim = Math.pow(10, -Math.min(7.5, totalBoostDb * 0.42) / 20);
    this.input.gain.setTargetAtTime(inputTrim, now, tc);

    // 2. Mid/Side Stereo Spatializer
    const width = Math.max(0, Math.min(1.85, Number(cfg.spatialWidth) ?? 1.0));
    if (width >= 1.0) {
      const extra = width - 1.0;
      this.dryPassGain.gain.setTargetAtTime(1.0, now, tc);
      this.midBlendGain.gain.setTargetAtTime(0, now, tc);
      this.sideExtraL.gain.setTargetAtTime(extra, now, tc);
      this.sideExtraR.gain.setTargetAtTime(-extra, now, tc);
      // Add subtle Haas surround wraparound proportionally when widening past 1.12x
      const haas = extra > 0.12 ? Math.min(0.2, (extra - 0.12) * 0.28) : 0;
      this.haasSendGain.gain.setTargetAtTime(haas, now, tc);
    } else {
      this.dryPassGain.gain.setTargetAtTime(width, now, tc);
      this.midBlendGain.gain.setTargetAtTime(1.0 - width, now, tc);
      this.sideExtraL.gain.setTargetAtTime(0, now, tc);
      this.sideExtraR.gain.setTargetAtTime(0, now, tc);
      this.haasSendGain.gain.setTargetAtTime(0, now, tc);
    }

    // 3. 3D Native Audio-Thread Orbit Panner
    const speed = Math.max(0.05, Math.min(0.5, Number(cfg.orbitSpeed) || 0.14));
    this.orbitLfo.frequency.setTargetAtTime(speed, now, tc);
    this.orbitDepth.gain.setTargetAtTime(cfg.orbit3d ? 0.68 : 0, now, tc);

    // 4. Stereo Acoustic Reverb
    const wet = Math.max(0, Math.min(0.65, Number(cfg.reverbMix) || 0));
    const space: ReverbSpace = cfg.reverbSpace ?? 'studio';
    if (wet > 0.004) {
      this.ensureImpulse(space);
      const preDelayMap: Record<ReverbSpace, number> = {
        studio: 0.012,
        hall: 0.024,
        club: 0.015,
        dome: 0.032,
      };
      const dampMap: Record<ReverbSpace, number> = {
        studio: 11500,
        hall: 7600,
        club: 6800,
        dome: 12800,
      };
      this.reverbPreDelay.delayTime.setTargetAtTime(preDelayMap[space], now, tc);
      this.reverbDamp.frequency.setTargetAtTime(dampMap[space], now, tc);
    }
    this.reverbDryGain.gain.setTargetAtTime(1.0 - wet * 0.28, now, tc);
    this.reverbWetGain.gain.setTargetAtTime(wet, now, tc);

    // 5. Master Soft Limiter / Dolby Volume Leveler
    if (cfg.limiter) {
      const isCinema = cfg.preset === 'dolby' || cfg.preset === 'surround';
      this.compressor.threshold.setTargetAtTime(isCinema ? -8 : -3.5, now, tc);
      this.compressor.knee.setTargetAtTime(16, now, tc);
      this.compressor.ratio.setTargetAtTime(isCinema ? 3.2 : 4.5, now, tc);
      this.makeupGain.gain.setTargetAtTime(isCinema ? 1.12 : 1.05, now, tc);
    } else {
      this.compressor.threshold.setTargetAtTime(0, now, tc);
      this.compressor.ratio.setTargetAtTime(1, now, tc);
      this.makeupGain.gain.setTargetAtTime(1.0, now, tc);
    }
  }

  dispose(): void {
    try {
      this.orbitLfo.stop();
      this.orbitLfo.disconnect();
      this.input.disconnect();
      this.output.disconnect();
    } catch {
      // ignore
    }
  }
}
