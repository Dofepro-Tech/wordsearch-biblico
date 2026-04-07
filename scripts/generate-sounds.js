/**
 * generate-sounds.js
 * Genera los archivos WAV de efectos de sonido para Palabra Viva.
 * No requiere dependencias externas — solo Node.js built-ins.
 *
 * Uso: node scripts/generate-sounds.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const SR = 44100;
const OUT = path.join(__dirname, "..", "assets", "sounds");

// ─── WAV WRITER ───────────────────────────────────────────────────────────────
function writeWav(filename, samples) {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT, filename), buf);
  const dMs = ((samples.length / SR) * 1000).toFixed(0);
  console.log(`  ✔  ${filename.padEnd(24)} ${dMs} ms`);
}

// ─── PRIMITIVES ───────────────────────────────────────────────────────────────
const n = (dMs) => Math.round((SR * dMs) / 1000);

function sine(freq, dMs, amp = 0.7) {
  return Array.from(
    { length: n(dMs) },
    (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / SR),
  );
}

function tri(freq, dMs, amp = 0.7) {
  const p = SR / freq;
  return Array.from({ length: n(dMs) }, (_, i) => {
    const t = (i % p) / p;
    return amp * (t < 0.5 ? 4 * t - 1 : 3 - 4 * t);
  });
}

function sqr(freq, dMs, amp = 0.5, duty = 0.5) {
  const p = SR / freq;
  return Array.from(
    { length: n(dMs) },
    (_, i) => amp * ((i % p) / p < duty ? 1 : -1),
  );
}

function sil(dMs) {
  return new Array(n(dMs)).fill(0);
}

// ADSR envelope
function env(samples, aMs, dMs, sus, rMs) {
  const a = n(aMs),
    d = n(dMs),
    r = n(rMs);
  const s = Math.max(0, samples.length - a - d - r);
  return samples.map((v, i) => {
    let g;
    if (i < a) g = i / a;
    else if (i < a + d) g = 1 - (1 - sus) * ((i - a) / d);
    else if (i < a + d + s) g = sus;
    else g = sus * Math.max(0, 1 - (i - a - d - s) / r);
    return v * g;
  });
}

const cat = (...arrs) => [].concat(...arrs);

function add(a, b) {
  const len = Math.max(a.length, b.length);
  return Array.from({ length: len }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));
}

function norm(samples, peak = 0.88) {
  let mx = 0.001;
  for (const s of samples) {
    const abs = Math.abs(s);
    if (abs > mx) mx = abs;
  }
  return samples.map((s) => (s * peak) / mx);
}

function fadeO(samples, dMs) {
  const fn = n(dMs);
  return samples.map((s, i) => s * Math.min(1, (samples.length - i) / fn));
}

function pad(arr, len) {
  return arr.length >= len
    ? arr.slice(0, len)
    : [...arr, ...new Array(len - arr.length).fill(0)];
}

// ─── SOUNDS ───────────────────────────────────────────────────────────────────
console.log("\nGenerando sonidos de Palabra Viva...\n");

// TAP – doble blip ascendente (triangle)
writeWav(
  "tap.wav",
  norm(
    fadeO(
      cat(
        env(tri(660, 28, 0.8), 1, 8, 0.4, 19),
        sil(4),
        env(tri(830, 38, 0.75), 1, 10, 0.35, 27),
      ),
      12,
    ),
  ),
);

// MODAL – campana suave de 3 notas (sine)
writeWav(
  "modal.wav",
  fadeO(
    norm(
      cat(
        env(sine(440, 75, 0.7), 4, 28, 0.55, 43),
        sil(10),
        env(sine(587, 85, 0.65), 4, 30, 0.5, 51),
        sil(10),
        env(sine(784, 95, 0.6), 4, 32, 0.45, 59),
      ),
    ),
    25,
  ),
);

// SUCCESS – arpegio triple brillante (triangle + shimmer)
{
  const base = cat(
    env(tri(740, 58, 0.8), 2, 14, 0.55, 42),
    sil(6),
    env(tri(988, 62, 0.8), 2, 16, 0.5, 44),
    sil(6),
    env(tri(1319, 78, 0.75), 2, 20, 0.45, 56),
  );
  const shimmer = pad(
    cat(sil(118), env(sine(2638, 55, 0.28), 1, 22, 0.12, 32)),
    base.length,
  );
  writeWav("success.wav", fadeO(norm(add(base, shimmer)), 20));
}

// ERROR – "bwamp" descendente comico (square)
writeWav(
  "error.wav",
  norm(
    fadeO(
      cat(
        env(sqr(300, 65, 0.65, 0.4), 2, 18, 0.55, 45),
        sil(6),
        env(sqr(215, 72, 0.6, 0.4), 2, 22, 0.45, 50),
        sil(6),
        env(sqr(148, 82, 0.55, 0.4), 2, 28, 0.38, 52),
      ),
      18,
    ),
  ),
);

// REWARD – "coin coin!" clasico (triangle + sparkle)
{
  const base = cat(
    env(tri(1047, 72, 0.82), 2, 24, 0.48, 46),
    sil(12),
    env(tri(1319, 92, 0.82), 2, 28, 0.48, 62),
  );
  const sparkle = pad(
    cat(sil(84), env(sine(2637, 68, 0.32), 1, 26, 0.14, 41)),
    base.length,
  );
  writeWav("reward.wav", fadeO(norm(add(base, sparkle)), 18));
}

// LEVELUP – fanfarria ascendente de 4 notas (triangle + armonica)
{
  const freqs = [523, 659, 784, 1047];
  const base = cat(
    ...freqs.flatMap((f, i) => [
      env(tri(f, 75 + i * 5, 0.78), 2, 20, 0.55, 53 + i * 5),
      sil(8),
    ]),
  );
  const sparkle = freqs.reduce(
    (acc, f, i) =>
      add(
        acc,
        pad(
          cat(
            sil(i * (83 + i * 5)),
            env(sine(f * 2, 55, 0.22), 1, 20, 0.1, 34),
          ),
          acc.length,
        ),
      ),
    new Array(base.length).fill(0),
  );
  writeWav("levelup.wav", fadeO(norm(add(base, sparkle)), 25));
}

// VICTORY – fanfarria arcade completa de 6 notas (triangle + armonica)
{
  const freqs = [523, 659, 784, 988, 1175, 1568];
  const base = cat(
    ...freqs.flatMap((f, i) => [
      env(tri(f, 92 + i * 8, 0.82 - i * 0.02), 2, 22, 0.55, 70 + i * 6),
      sil(10),
    ]),
  );
  const sparkle = freqs.reduce(
    (acc, f, i) =>
      add(
        acc,
        pad(
          cat(
            sil(i * (102 + i * 8)),
            env(sine(f * 2, 70, 0.2), 1, 25, 0.1, 44),
          ),
          acc.length,
        ),
      ),
    new Array(base.length).fill(0),
  );
  writeWav("victory.wav", fadeO(norm(add(base, sparkle)), 30));
}

// PURCHASE – "cha-ching" cajera (triangle ascendente + shimmer agudo)
{
  const freqs = [740, 988, 1175, 1480];
  const base = cat(
    ...freqs.flatMap((f, i) => [
      env(tri(f, 72 + i * 6, 0.8), 2, 18, 0.5, 52 + i * 5),
      sil(6),
    ]),
  );
  const shimmer = env(sine(2960, 90, 0.35), 2, 35, 0.15, 53);
  const shimmerPad = pad(cat(sil(252), shimmer), base.length);
  writeWav("purchase.wav", fadeO(norm(add(base, shimmerPad)), 22));
}

// BACKGROUND-MUSIC – loop de 8 compases en Sol Mayor, vibe suave ~17.1 s a 112 BPM
// Melodia (triangle) + Bajo (sine) + pulso alto en tiempos 2 y 4
{
  const BPM = 112;
  const BEAT = Math.round((SR * 60) / BPM); // samples por negra
  const HALF = Math.round(BEAT / 2); // corchea
  const totalSamples = 8 * 4 * BEAT;

  // 8 compases x 8 corcheas, 0 = silencio
  const MELODY = [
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
  const BASS = [
    [98, 147, 98, 147],
    [98, 147, 110, 147],
    [110, 165, 110, 165],
    [123, 185, 123, 185],
    [98, 147, 98, 147],
    [131, 196, 131, 196],
    [123, 185, 123, 185],
    [98, 147, 98, 98],
  ];

  const output = new Float32Array(totalSamples);

  function addAt(arr, offset) {
    for (let i = 0; i < arr.length && offset + i < output.length; i++) {
      output[offset + i] += arr[i];
    }
  }

  for (let bar = 0; bar < 8; bar++) {
    const barStart = bar * 4 * BEAT;

    // Melodia (triangle wave, suave)
    MELODY[bar].forEach((freq, noteIdx) => {
      if (!freq) return;
      const offset = barStart + noteIdx * HALF;
      const dur = Math.round(HALF * 0.86);
      const p = SR / freq;
      const A = 26,
        D = 55,
        R = 72;
      const S = Math.max(0, dur - A - D - R);
      const note = Array.from({ length: dur }, (_, i) => {
        const t = (i % p) / p;
        const wave = 0.04 * (t < 0.5 ? 4 * t - 1 : 3 - 4 * t);
        let g;
        if (i < A) g = i / A;
        else if (i < A + D) g = 1 - 0.3 * ((i - A) / D);
        else if (i < A + D + S) g = 0.7;
        else g = 0.7 * Math.max(0, 1 - (i - A - D - S) / R);
        return wave * g;
      });
      addAt(note, offset);
    });

    // Bajo (sine wave)
    BASS[bar].forEach((freq, beatIdx) => {
      const offset = barStart + beatIdx * BEAT;
      const dur = Math.round(BEAT * 0.72);
      const A = 20,
        D = 70,
        R = 96;
      const S = Math.max(0, dur - A - D - R);
      const bass = Array.from({ length: dur }, (_, i) => {
        const wave = 0.05 * Math.sin((2 * Math.PI * freq * i) / SR);
        let g;
        if (i < A) g = i / A;
        else if (i < A + D) g = 1 - 0.25 * ((i - A) / D);
        else if (i < A + D + S) g = 0.75;
        else g = 0.75 * Math.max(0, 1 - (i - A - D - S) / R);
        return wave * g;
      });
      addAt(bass, offset);
    });

    // Pulso alto en tiempos 2 y 4 (sine corto, 2400 Hz)
    [1, 3].forEach((beatIdx) => {
      const offset = barStart + beatIdx * BEAT;
      const dur = n(30);
      const hat = Array.from({ length: dur }, (_, i) => {
        return 0.018 * Math.sin((2 * Math.PI * 2400 * i) / SR) * (1 - i / dur);
      });
      addAt(hat, offset);
    });
  }

  // Normalizar con loop seguro
  let mx = 0.001;
  for (const s of output) {
    const abs = Math.abs(s);
    if (abs > mx) mx = abs;
  }

  // Fade-in al inicio para evitar click al hacer loop
  const FADE_N = n(25);
  const result = Array.from(
    output,
    (s, i) => ((s * 0.88) / mx) * Math.min(1, i / FADE_N),
  );

  writeWav("background-music.wav", result);
}

console.log("\n¡Sonidos generados correctamente en assets/sounds/!\n");
