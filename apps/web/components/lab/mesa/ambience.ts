"use client";

// Som ambiente e música do protótipo, gerados na hora com Web Audio (sem arquivos de áudio): chuva e vento são
// ruído filtrado, a fogueira estala, a masmorra tem um zumbido grave e gotas com eco; as músicas são acordes
// lentos (calma) ou um grave pulsando (tensão). Trocar de cena faz a passagem suave entre os sons.
import { useEffect, useRef, useState } from "react";
import type { Music, Sound } from "./data";

interface Layer {
  out: GainNode;
  stop: () => void;
}

const FADE = 1.6;

function noise(ctx: AudioContext, kind: "white" | "pink" | "brown", seconds = 3) {
  const len = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "white") d[i] = w;
    else if (kind === "brown") {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else {
      b0 = 0.997 * b0 + w * 0.029591;
      b1 = 0.985 * b1 + w * 0.032534;
      b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.05) * 1.6;
    }
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  return src;
}

function filter(ctx: AudioContext, type: BiquadFilterType, frequency: number, Q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = Q;
  return f;
}

function gain(ctx: AudioContext, value: number) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

/** Eco simples (para a caverna e a harpa). */
function echo(ctx: AudioContext, time: number, feedback: number) {
  const input = gain(ctx, 1);
  const delay = ctx.createDelay(2);
  delay.delayTime.value = time;
  const fb = gain(ctx, feedback);
  const wet = gain(ctx, 0.5);
  input.connect(delay).connect(fb).connect(delay);
  delay.connect(wet);
  const out = gain(ctx, 1);
  input.connect(out);
  wet.connect(out);
  return { input, out };
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function every(min: number, max: number, fn: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const loop = () => {
    fn();
    timer = setTimeout(loop, min + Math.random() * (max - min));
  };
  timer = setTimeout(loop, min);
  return () => clearTimeout(timer);
}

function soundLayer(ctx: AudioContext, kind: Sound): Layer | null {
  if (kind === "nenhum") return null;
  const out = gain(ctx, 0);
  const stops: Array<() => void> = [];
  const sources: AudioScheduledSourceNode[] = [];
  const run = (n: AudioScheduledSourceNode) => {
    n.start();
    sources.push(n);
    return n;
  };
  if (kind === "chuva") {
    const hiss = noise(ctx, "white");
    hiss.connect(filter(ctx, "highpass", 600)).connect(filter(ctx, "lowpass", 6500)).connect(gain(ctx, 0.16)).connect(out);
    const body = noise(ctx, "brown");
    body.connect(filter(ctx, "lowpass", 500)).connect(gain(ctx, 0.5)).connect(out);
    run(hiss);
    run(body);
  } else if (kind === "vento") {
    const n = noise(ctx, "pink");
    const band = filter(ctx, "bandpass", 500, 1.4);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = gain(ctx, 320);
    lfo.connect(depth).connect(band.frequency);
    n.connect(band).connect(gain(ctx, 0.6)).connect(out);
    run(n);
    run(lfo);
  } else if (kind === "fogueira") {
    const n = noise(ctx, "brown");
    n.connect(filter(ctx, "lowpass", 650)).connect(gain(ctx, 0.45)).connect(out);
    run(n);
    const crackle = noise(ctx, "white", 0.5);
    const crack = filter(ctx, "highpass", 1800);
    const env = gain(ctx, 0);
    crackle.connect(crack).connect(env).connect(out);
    run(crackle);
    stops.push(
      every(70, 420, () => {
        const t = ctx.currentTime;
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(0.05 + Math.random() * 0.35, t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05);
      }),
    );
  } else {
    // masmorra
    const air = noise(ctx, "brown");
    air.connect(filter(ctx, "lowpass", 220)).connect(gain(ctx, 0.35)).connect(out);
    run(air);
    for (const f of [55, 55.35]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain(ctx, 0.07)).connect(out);
      run(o);
    }
    const cave = echo(ctx, 0.33, 0.45);
    cave.out.connect(out);
    stops.push(
      every(1400, 4200, () => {
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        const g = gain(ctx, 0);
        const f = 900 + Math.random() * 900;
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.12);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g).connect(cave.input);
        o.start(t);
        o.stop(t + 0.3);
      }),
    );
  }
  return {
    out,
    stop: () => {
      stops.forEach((s) => s());
      sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          // já parou
        }
      });
      out.disconnect();
    },
  };
}

function musicLayer(ctx: AudioContext, kind: Music): Layer | null {
  if (kind === "nenhuma") return null;
  const out = gain(ctx, 0);
  const stops: Array<() => void> = [];
  const voices = new Set<OscillatorNode>();
  const note = (midi: number, type: OscillatorType, peak: number, attack: number, hold: number, release: number, dest: AudioNode) => {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz(midi);
    const g = gain(ctx, 0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + attack + hold + release + 0.05);
    voices.add(o);
    o.onended = () => voices.delete(o);
  };
  if (kind === "calma") {
    const pad = filter(ctx, "lowpass", 1400);
    pad.connect(out);
    const harp = echo(ctx, 0.42, 0.35);
    harp.out.connect(gain(ctx, 0.8)).connect(out);
    const chords = [
      [50, 54, 57, 61],
      [55, 59, 62, 66],
      [52, 55, 59, 62],
      [45, 49, 52, 55],
    ];
    let i = 0;
    const chord = () => {
      for (const m of chords[i++ % chords.length]!) note(m, "triangle", 0.035, 2.2, 3, 2.6, pad);
    };
    chord();
    stops.push(every(6500, 6500, chord));
    const scale = [62, 64, 66, 69, 71, 74, 76, 78];
    stops.push(every(900, 2400, () => note(scale[Math.floor(Math.random() * scale.length)]!, "sine", 0.05, 0.01, 0.05, 1.6, harp.input)));
  } else {
    const low = filter(ctx, "lowpass", 260, 2);
    low.connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = gain(ctx, 120);
    lfo.connect(depth).connect(low.frequency);
    lfo.start();
    const drone = ctx.createOscillator();
    drone.type = "sawtooth";
    drone.frequency.value = hz(33);
    drone.connect(gain(ctx, 0.09)).connect(low);
    drone.start();
    stops.push(() => {
      lfo.stop();
      drone.stop();
    });
    // Batida dupla, como um coração.
    stops.push(
      every(1150, 1150, () => {
        note(28, "sine", 0.22, 0.01, 0.04, 0.25, out);
        setTimeout(() => note(28, "sine", 0.14, 0.01, 0.03, 0.22, out), 260);
      }),
    );
    stops.push(
      every(7000, 9000, () => {
        note(81, "sine", 0.012, 3, 1, 3, out);
        note(82, "sine", 0.012, 3, 1, 3, out);
      }),
    );
  }
  return {
    out,
    stop: () => {
      stops.forEach((s) => s());
      voices.forEach((v) => {
        try {
          v.stop();
        } catch {
          // já parou
        }
      });
      out.disconnect();
    },
  };
}

class AmbienceEngine {
  private ctx: AudioContext;
  private master: GainNode;
  private sound: { kind: Sound; layer: Layer | null } = { kind: "nenhum", layer: null };
  private music: { kind: Music; layer: Layer | null } = { kind: "nenhuma", layer: null };

  constructor(volume: number) {
    this.ctx = new AudioContext();
    this.master = gain(this.ctx, volume);
    this.master.connect(this.ctx.destination);
  }

  private swap<T extends string>(slot: { kind: T; layer: Layer | null }, kind: T, make: (k: T) => Layer | null, level: number) {
    if (slot.kind === kind) return;
    const t = this.ctx.currentTime;
    const old = slot.layer;
    if (old) {
      old.out.gain.cancelScheduledValues(t);
      old.out.gain.setValueAtTime(old.out.gain.value, t);
      old.out.gain.linearRampToValueAtTime(0, t + FADE);
      setTimeout(() => old.stop(), FADE * 1000 + 100);
    }
    const layer = make(kind);
    if (layer) {
      layer.out.connect(this.master);
      layer.out.gain.setValueAtTime(0, t);
      layer.out.gain.linearRampToValueAtTime(level, t + FADE);
    }
    slot.kind = kind;
    slot.layer = layer;
  }

  set(sound: Sound, music: Music) {
    void this.ctx.resume();
    this.swap(this.sound, sound, (k) => soundLayer(this.ctx, k), 1);
    this.swap(this.music, music, (k) => musicLayer(this.ctx, k), 0.9);
  }

  volume(v: number) {
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  close() {
    this.sound.layer?.stop();
    this.music.layer?.stop();
    void this.ctx.close();
  }
}

/**
 * Som da cena para quem ligou. O navegador só deixa tocar depois de um clique: `turnOn` cria o áudio no clique;
 * daí em diante, trocar de cena troca o som sozinho.
 */
export function useAmbience(sound: Sound, music: Music) {
  const engine = useRef<AmbienceEngine | null>(null);
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(0.6);

  useEffect(() => {
    if (on) engine.current?.set(sound, music);
  }, [on, sound, music]);

  useEffect(() => {
    engine.current?.volume(volume);
  }, [volume]);

  useEffect(
    () => () => {
      engine.current?.close();
      engine.current = null;
    },
    [],
  );

  return {
    on,
    volume,
    setVolume,
    toggle() {
      if (on) {
        engine.current?.close();
        engine.current = null;
        setOn(false);
        return;
      }
      try {
        engine.current = new AmbienceEngine(volume);
        engine.current.set(sound, music);
        setOn(true);
      } catch {
        setOn(false);
      }
    },
  };
}
