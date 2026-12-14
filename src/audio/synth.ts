import { HAT, KICK, SNARE, type TrackId } from "../music/types";

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** 외부 음원 없이 WebAudio로 악기 소리를 만든다. */
export class Synth {
  private noise: AudioBuffer;

  constructor(private ctx: AudioContext) {
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  play(track: TrackId, midi: number, time: number, dur: number, out: AudioNode) {
    if (track === "drums") this.drum(midi, time, out);
    else this.tone(track, midi, time, dur, out);
  }

  private tone(track: TrackId, midi: number, t: number, dur: number, out: AudioNode) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const preset = {
      // 톱니파·사각파는 배음이 많아 거칠게 들려서 필터를 낮추고 멜로디는 삼각파로 둔다.
      bass: { type: "sawtooth" as OscillatorType, cutoff: 420, peak: 0.2, attack: 0.015 },
      chord: { type: "triangle" as OscillatorType, cutoff: 1400, peak: 0.055, attack: 0.08 },
      melody: { type: "triangle" as OscillatorType, cutoff: 3000, peak: 0.16, attack: 0.02 },
    }[track as "bass" | "chord" | "melody"];

    osc.type = preset.type;
    osc.frequency.value = midiToHz(midi);
    filter.type = "lowpass";
    filter.frequency.value = preset.cutoff;

    const end = t + dur;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(preset.peak, t + preset.attack);
    env.gain.setTargetAtTime(preset.peak * 0.6, t + preset.attack, 0.15);
    env.gain.setTargetAtTime(0, end - 0.05, 0.04);

    osc.connect(filter).connect(env).connect(out);
    osc.start(t);
    osc.stop(end + 0.3);
  }

  /** 음 높이가 있는 탐. 파랑(멜로디) 타일을 밟을 때 그 음으로 울린다. */
  tom(midi: number, t: number, out: AudioNode) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const f = midiToHz(midi);
    osc.frequency.setValueAtTime(f * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    env.gain.setValueAtTime(0.45, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  drum(kind: number, t: number, out: AudioNode) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.connect(out);

    if (kind === KICK) {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      env.gain.setValueAtTime(0.5, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(env);
      osc.start(t);
      osc.stop(t + 0.3);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    const isSnare = kind === SNARE;
    filter.type = isSnare ? "bandpass" : "highpass";
    filter.frequency.value = isSnare ? 1500 : 8000;
    const len = isSnare ? 0.14 : kind === HAT ? 0.03 : 0.1;
    env.gain.setValueAtTime(isSnare ? 0.12 : 0.035, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(filter).connect(env);
    src.start(t, Math.random() * 0.5);
    src.stop(t + len + 0.02);
  }
}
