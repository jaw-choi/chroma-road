import { CRASH, KICK, OPEN_HAT, SNARE, TOM_HI, TOM_LO, TOM_MID, type TrackId } from "../music/types";

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** 외부 음원 없이 WebAudio로 악기 소리를 만든다. */
export class Synth {
  private noise: AudioBuffer;

  constructor(private ctx: BaseAudioContext) {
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
  tom(midi: number, t: number, out: AudioNode, peak = 0.45) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const f = midiToHz(midi);
    osc.frequency.setValueAtTime(f * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    env.gain.setValueAtTime(peak, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  /** 별을 먹을 때 짧은 반짝 소리(높은 사인파 두 개) */
  chime(t: number, out: AudioNode, peak = 0.12) {
    const ctx = this.ctx;
    for (const [f, d] of [[2093, 0.25], [3136, 0.18]]) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      env.gain.setValueAtTime(peak, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + d);
      osc.connect(env).connect(out);
      osc.start(t);
      osc.stop(t + d + 0.02);
    }
  }

  drum(kind: number, t: number, out: AudioNode) {
    if (kind === TOM_LO || kind === TOM_MID || kind === TOM_HI) return this.tom(kind, t, out, 0.3);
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
    // 노이즈 계열: [필터, 주파수, 길이(초), 음량]
    const [type, freq, len, gain] = (
      isSnare ? ["bandpass", 1500, 0.14, 0.12] : kind === OPEN_HAT ? ["highpass", 7000, 0.18, 0.04] : kind === CRASH ? ["highpass", 4500, 0.7, 0.05] : ["highpass", 8000, 0.03, 0.035]
    ) as [BiquadFilterType, number, number, number];
    filter.type = type;
    filter.frequency.value = freq;
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(filter).connect(env);
    src.start(t, Math.random() * 0.5);
    src.stop(t + len + 0.02);
  }
}
