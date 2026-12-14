import { TRACKS, type NoteEvent, type Song, type TrackId } from "../music/types";
import { Synth } from "./synth";

const LOOKAHEAD_SEC = 0.12; // 이만큼 앞까지 미리 예약
const TICK_MS = 25;
const LAYER_FADE_SEC = 0.08;
const MASTER_GAIN = 0.7;

export interface FiredNote extends NoteEvent {
  /** AudioContext 기준 실제 발음 시각 */
  time: number;
}

/**
 * 음악 시계. 게임의 모든 박자 판정은 프레임 시간이 아니라 이 시계(AudioContext.currentTime)를 따른다.
 * 음은 미리 예약하고, 게임 루프는 drainDue()로 '지금 들리는' 음 이벤트만 꺼내 쓴다.
 */
export class Conductor {
  readonly ctx = new AudioContext();
  readonly master = this.ctx.createGain();
  /** 스피커로 가는 최종 출력(리미터 뒤) */
  readonly output = this.ctx.createDynamicsCompressor();
  readonly synth = new Synth(this.ctx);
  private layers = {} as Record<TrackId, GainNode>;
  private layerOn = {} as Record<TrackId, boolean>;

  private song: Song | null = null;
  private startTime = 0;
  private nextIndex = 0;
  private loop = 0;
  private pending: FiredNote[] = [];
  private timer = 0;

  constructor() {
    // 마스터 음량을 낮추고 리미터(압축기)를 걸어 여러 악기가 겹쳐도 1.0을 넘어 찢어지지 않게 한다.
    const limiter = this.output;
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    this.master.gain.value = MASTER_GAIN;
    this.master.connect(limiter).connect(this.ctx.destination);
    for (const t of TRACKS) {
      const g = this.ctx.createGain();
      g.connect(this.master);
      this.layers[t] = g;
      this.layerOn[t] = true;
    }
  }

  get spb() {
    return this.song ? 60 / this.song.bpm : 0.5;
  }

  /** 스피커에서 실제로 들리는 시각 (출력 지연 보정) */
  get audibleTime() {
    return this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.ctx.baseLatency;
  }

  /** 곡 시작부터 지난 박 수 (들리는 소리 기준) */
  get beat() {
    return (this.audibleTime - this.startTime) / this.spb;
  }

  async start(song: Song) {
    await this.ctx.resume();
    this.stop();
    this.song = song;
    this.startTime = this.ctx.currentTime + 0.1;
    this.nextIndex = 0;
    this.loop = 0;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  stop() {
    clearInterval(this.timer);
    this.pending = [];
  }

  isLayerOn(t: TrackId) {
    return this.layerOn[t];
  }

  setLayer(t: TrackId, on: boolean) {
    this.layerOn[t] = on;
    const g = this.layers[t].gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(on ? 1 : 0, now + LAYER_FADE_SEC);
  }

  /**
   * 플레이어가 낸 소리(타일 밟기)를 가장 가까운 다음 박자 격자에 맞춰 울린다.
   * 격자까지 maxDelay보다 멀면 기다리지 않고 바로 울린다. 반환값은 격자에서 몇 초 어긋났는지(0이면 정박).
   */
  hit(play: (time: number, out: AudioNode) => void, gridPerBeat: number, maxDelay: number): number {
    const now = this.ctx.currentTime;
    const step = this.spb / gridPerBeat;
    const k = (now - this.startTime) / step;
    const prevGrid = this.startTime + Math.floor(k) * step;
    const nextGrid = this.startTime + Math.ceil(k) * step;
    const wait = nextGrid - now;
    play(wait <= maxDelay ? nextGrid : now, this.master);
    return Math.min(now - prevGrid, wait);
  }

  /** 들리는 시각이 지난 음 이벤트를 꺼낸다. 게임 루프에서 매 프레임 호출. */
  drainDue(): FiredNote[] {
    const now = this.audibleTime;
    let n = 0;
    while (n < this.pending.length && this.pending[n].time <= now) n++;
    return this.pending.splice(0, n);
  }

  private schedule() {
    const song = this.song;
    if (!song) return;
    const horizon = this.ctx.currentTime + LOOKAHEAD_SEC;
    for (;;) {
      const note = song.notes[this.nextIndex];
      const time = this.startTime + (this.loop * song.loopBeats + note.beat) * this.spb;
      if (time > horizon) break;
      this.synth.play(note.track, note.midi, time, note.dur * this.spb, this.layers[note.track]);
      this.pending.push({ ...note, time });
      if (++this.nextIndex >= song.notes.length) {
        this.nextIndex = 0;
        this.loop++;
      }
    }
  }
}
