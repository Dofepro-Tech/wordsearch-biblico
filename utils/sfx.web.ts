import { Platform } from "react-native";

export type SfxName =
  | "tap"
  | "modal"
  | "success"
  | "error"
  | "reward"
  | "levelup"
  | "completeLevel"
  | "victory"
  | "purchase"
  | "dailyReward"
  | "raceReward"
  | "videoReward"
  | "cancel";

type ToneSpec = {
  frequencies: number[];
  durationMs: number;
  gain: number;
  waveform?: OscillatorType;
  stepMs?: number;
  sparkle?: boolean;
};

const WEB_TONES: Record<SfxName, ToneSpec> = {
  tap: {
    frequencies: [640, 760],
    durationMs: 95,
    gain: 0.16,
    waveform: "triangle",
    stepMs: 16,
  },
  modal: {
    frequencies: [420, 560, 740],
    durationMs: 180,
    gain: 0.14,
    waveform: "sine",
    stepMs: 28,
  },
  success: {
    frequencies: [740, 988, 1175],
    durationMs: 230,
    gain: 0.19,
    waveform: "triangle",
    stepMs: 35,
    sparkle: true,
  },
  error: {
    frequencies: [240, 185, 155],
    durationMs: 220,
    gain: 0.22,
    waveform: "square",
    stepMs: 24,
  },
  reward: {
    frequencies: [880, 988, 1175, 1319],
    durationMs: 320,
    gain: 0.24,
    waveform: "triangle",
    stepMs: 36,
    sparkle: true,
  },
  levelup: {
    frequencies: [523, 659, 784, 988],
    durationMs: 380,
    gain: 0.25,
    waveform: "triangle",
    stepMs: 42,
    sparkle: true,
  },
  completeLevel: {
    frequencies: [659, 784, 988, 1175, 1319],
    durationMs: 560,
    gain: 0.3,
    waveform: "triangle",
    stepMs: 45,
    sparkle: true,
  },
  // Fanfarria de victoria: acorde festivo de 5 notas ascendentes
  victory: {
    frequencies: [523, 659, 784, 988, 1175, 1319],
    durationMs: 980,
    gain: 0.31,
    waveform: "triangle",
    stepMs: 48,
    sparkle: true,
  },
  purchase: {
    frequencies: [740, 988, 1175, 1480],
    durationMs: 420,
    gain: 0.26,
    waveform: "triangle",
    stepMs: 40,
    sparkle: true,
  },
  dailyReward: {
    frequencies: [784, 988, 1175, 1397],
    durationMs: 360,
    gain: 0.24,
    waveform: "triangle",
    stepMs: 36,
    sparkle: true,
  },
  raceReward: {
    frequencies: [659, 831, 988, 1245],
    durationMs: 340,
    gain: 0.23,
    waveform: "triangle",
    stepMs: 34,
    sparkle: true,
  },
  videoReward: {
    frequencies: [698, 880, 1047, 1319],
    durationMs: 350,
    gain: 0.23,
    waveform: "triangle",
    stepMs: 34,
    sparkle: true,
  },
  cancel: {
    frequencies: [520, 460],
    durationMs: 120,
    gain: 0.12,
    waveform: "sine",
    stepMs: 20,
  },
};

// BPM 112 → beat ≈ 0.536 s → bar (4 beats) ≈ 2.143 s
const BEAT_SEC = 60 / 112;
const BAR_DURATION = BEAT_SEC * 4;

// 8 compases en G mayor (8 corcheas por compas, 0 = silencio)
const BG_MELODY: number[][] = [
  [392, 494, 587, 659, 587, 494, 440, 494],
  [392, 494, 587, 659, 740, 659, 587, 494],
  [440, 523, 659, 523, 440, 392, 440, 523],
  [494, 587, 659, 740, 659, 587, 523, 494],
  [392, 494, 587, 659, 784, 740, 659, 587],
  [523, 659, 784, 659, 587, 523, 494, 440],
  [392, 440, 494, 587, 659, 587, 494, 440],
  [392, 494, 587, 659, 587, 494, 392, 0],
];

// 4 notas de bajo por compas (negras)
const BG_BASS: number[][] = [
  [98, 147, 98, 147],
  [98, 147, 110, 147],
  [110, 165, 110, 165],
  [123, 185, 123, 185],
  [98, 147, 98, 147],
  [131, 196, 131, 196],
  [123, 185, 123, 185],
  [98, 147, 98, 98],
];

let webAudioCtx: AudioContext | null = null;
let backgroundTimer: ReturnType<typeof setInterval> | null = null;
let backgroundStartTime = 0;
let scheduledBars = 0;
let activeMusicNodes: OscillatorNode[] = [];

function getWebAudioContext() {
  if (Platform.OS !== "web") return null;
  if (typeof globalThis === "undefined") return null;

  const web = globalThis as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };

  const Ctx = web.AudioContext ?? web.webkitAudioContext;
  if (!Ctx) return null;

  if (!webAudioCtx) {
    webAudioCtx = new Ctx();
  }

  return webAudioCtx;
}

function removeMusicNode(node: OscillatorNode) {
  activeMusicNodes = activeMusicNodes.filter((item) => item !== node);
}

function scheduleBackgroundBar(
  ctx: AudioContext,
  startTime: number,
  chordIndex: number,
) {
  const barIdx = chordIndex % 8;
  const eighth = BAR_DURATION / 8;
  const beat = BAR_DURATION / 4;

  // --- Melodia (triangle wave, tono mas suave) ---
  BG_MELODY[barIdx].forEach((freq, i) => {
    if (!freq) return;
    const t0 = startTime + i * eighth;
    const t1 = t0 + eighth * 0.86;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gainNode.gain.setValueAtTime(0, t0);
    gainNode.gain.linearRampToValueAtTime(0.04, t0 + 0.018);
    gainNode.gain.setValueAtTime(0.032, Math.max(t0 + 0.018, t1 - 0.05));
    gainNode.gain.linearRampToValueAtTime(0, t1);
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    activeMusicNodes.push(osc);
    osc.onended = () => removeMusicNode(osc);
    osc.start(t0);
    osc.stop(t1);
  });

  // --- Bajo (sine, pulso redondo) ---
  BG_BASS[barIdx].forEach((freq, i) => {
    const t0 = startTime + i * beat;
    const t1 = t0 + beat * 0.72;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gainNode.gain.setValueAtTime(0, t0);
    gainNode.gain.linearRampToValueAtTime(0.05, t0 + 0.03);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    activeMusicNodes.push(osc);
    osc.onended = () => removeMusicNode(osc);
    osc.start(t0);
    osc.stop(t1);
  });

  // --- Pulso alto suave en tiempos 2 y 4 ---
  [1, 3].forEach((beatIdx) => {
    const t0 = startTime + beatIdx * beat;
    const t1 = t0 + 0.03;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 2400;
    gainNode.gain.setValueAtTime(0.018, t0);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    activeMusicNodes.push(osc);
    osc.onended = () => removeMusicNode(osc);
    osc.start(t0);
    osc.stop(t1);
  });
}

function stopAllMusicNodes() {
  activeMusicNodes.forEach((node) => {
    try {
      node.stop();
    } catch {
      // Puede haber terminado ya.
    }
  });

  activeMusicNodes = [];
}

function playWebTone(name: SfxName) {
  const ctx = getWebAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx.resume();
  }

  const spec = WEB_TONES[name];
  const now = ctx.currentTime;
  const duration = spec.durationMs / 1000;
  const stepSeconds = (spec.stepMs ?? 10) / 1000;
  const maxStart = now + (spec.frequencies.length - 1) * stepSeconds;
  const envelopeEnd = maxStart + duration;
  const waveform = spec.waveform ?? "sine";

  spec.frequencies.forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = waveform;
    osc.frequency.value = freq;

    const start = now + index * stepSeconds;
    gainNode.gain.setValueAtTime(0, start);
    gainNode.gain.linearRampToValueAtTime(spec.gain, start + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, envelopeEnd);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(start);
    osc.stop(envelopeEnd);

    if (spec.sparkle) {
      const sparkleOsc = ctx.createOscillator();
      const sparkleGain = ctx.createGain();
      sparkleOsc.type = "sine";
      sparkleOsc.frequency.value = freq * 2;
      sparkleGain.gain.setValueAtTime(0, start);
      sparkleGain.gain.linearRampToValueAtTime(spec.gain * 0.22, start + 0.008);
      sparkleGain.gain.exponentialRampToValueAtTime(0.0001, envelopeEnd);
      sparkleOsc.connect(sparkleGain);
      sparkleGain.connect(ctx.destination);
      sparkleOsc.start(start);
      sparkleOsc.stop(envelopeEnd);
    }
  });
}

export async function startBackgroundMusic() {
  try {
    const ctx = getWebAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (backgroundTimer) return;

    backgroundStartTime = ctx.currentTime + 0.05;
    scheduledBars = 0;

    const schedule = () => {
      while (
        backgroundStartTime + scheduledBars * BAR_DURATION <
        ctx.currentTime + BAR_DURATION * 2
      ) {
        scheduleBackgroundBar(
          ctx,
          backgroundStartTime + scheduledBars * BAR_DURATION,
          scheduledBars,
        );
        scheduledBars += 1;
      }
    };

    schedule();
    backgroundTimer = setInterval(schedule, 700);
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  }
}

export async function stopBackgroundMusic() {
  try {
    if (backgroundTimer) {
      clearInterval(backgroundTimer);
      backgroundTimer = null;
    }

    stopAllMusicNodes();
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  }
}

export async function playSfx(name: SfxName) {
  try {
    playWebTone(name);
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  }
}
