import { PROGRESSION } from "../data/balance";
import { TRACKS, type NoteEvent, type Song, type TrackId } from "../music/types";
import { BarSync } from "./progression";
import { Synth } from "./synth";

const LOOKAHEAD_SEC = 0.12; // 이만큼 앞까지 미리 예약
const TICK_MS = 25;
const LAYER_FADE_SEC = 0.08;
const MASTER_GAIN = 0.7;

/** 마스터 음량을 낮추고 리미터(압축기)를 걸어 여러 악기가 겹쳐도 1.0을 넘어 찢어지지 않게 한다(게임·음량 검사 공용). */
export function connectMaster(master: GainNode, limiter: DynamicsCompressorNode, dest: AudioNode) {
  limiter.threshold.value = -10;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  master.gain.value = MASTER_GAIN;
  master.connect(limiter).connect(dest);
}

/** 곡 한 루프를 오프라인으로 렌더링해 피크와 평균 음량을 잰다(자가 검사용, 실제 시간이 들지 않음). */
export async function measureSong(song: Song, gear = 1): Promise<{ peak: number; rms: number }> {
  const spb = 60 / song.bpm / gear;
  const sec = song.loopBeats * spb + 1;
  const ctx = new OfflineAudioContext(1, Math.ceil(sec * 44100), 44100);
  const master = ctx.createGain();
  connectMaster(master, ctx.createDynamicsCompressor(), ctx.destination);
  const synth = new Synth(ctx);
  for (const n of song.notes) synth.play(n.track, n.midi, 0.05 + n.beat * spb, n.dur * spb, master);
  const d = (await ctx.startRendering()).getChannelData(0);
  let peak = 0, sum = 0;
  for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak, rms: Math.sqrt(sum / d.length) };
}

export interface FiredNote extends NoteEvent {
  /** AudioContext 기준 실제 발음 시각 */
  time: number;
}

/** 예약된 마디 하나: 시작 시각, 박 길이(템포 기어 반영), 곡의 몇 번째 마디인지, 대기 루프인지 */
interface BarSlot {
  time: number;
  spb: number;
  songBar: number;
  hold: boolean;
  gear: number;
}

/**
 * 음악 시계. 게임의 모든 박자 판정은 프레임 시간이 아니라 이 시계(AudioContext.currentTime)를 따른다.
 * 곡은 마디 단위로 예약한다. 마디 경계마다 플레이어 위치(progressOf)를 보고 다음 마디로 갈지, 현재 마디를
 * 드럼·베이스만으로 반복(대기 루프)할지, 템포 기어를 얼마로 할지 정한다. 마디 안에서는 박자가 흔들리지 않는다.
 * 게임 루프는 drainDue()로 '지금 들리는' 음 이벤트만 꺼내 쓴다.
 */
export class Conductor {
  readonly ctx = new AudioContext();
  readonly master = this.ctx.createGain();
  /** 스피커로 가는 최종 출력(리미터 뒤) */
  readonly output = this.ctx.createDynamicsCompressor();
  readonly synth = new Synth(this.ctx);
  private layers = {} as Record<TrackId, GainNode>;
  private layerOn = {} as Record<TrackId, boolean>;

  /** 플레이어 위치를 곡의 박 단위로 돌려준다. 게임이 설정한다(기본: 위치 정보 없음 → 대기). */
  progressOf: () => number = () => -Infinity;
  /** 지금까지 대기 루프로 돈 마디 수 */
  heldBars = 0;
  /** false면 멜로디는 자동으로 연주하지 않는다(플레이어가 타일을 밟아 연주). 음 이벤트는 그대로 낸다. */
  autoMelody = true;

  private song: Song | null = null;
  private barsPerLoop = 0;
  private notesByBar: NoteEvent[][] = [];
  private nextBarTime = 0;
  private sync = new BarSync();
  private slots: BarSlot[] = [];
  private pending: FiredNote[] = [];
  private timer = 0;

  constructor() {
    connectMaster(this.master, this.output, this.ctx.destination);
    for (const t of TRACKS) {
      const g = this.ctx.createGain();
      g.connect(this.master);
      this.layers[t] = g;
      this.layerOn[t] = true;
    }
  }

  /** 스피커에서 실제로 들리는 시각 (출력 지연 보정) */
  get audibleTime() {
    return this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.ctx.baseLatency;
  }

  /** 시각 t에 울리고 있는 마디 */
  private slotAt(t: number): BarSlot | undefined {
    for (let i = this.slots.length - 1; i >= 0; i--) if (this.slots[i].time <= t) return this.slots[i];
    return undefined;
  }

  /** 곡의 몇 번째 박까지 진행됐는지 (들리는 소리 기준). 대기 루프 중에는 멈춰 있다. */
  get beat() {
    const s = this.slotAt(this.audibleTime);
    if (!s) return 0;
    const B = PROGRESSION.beatsPerBar;
    if (s.hold) return (s.songBar + 1) * B;
    return s.songBar * B + Math.min(B, (this.audibleTime - s.time) / s.spb);
  }

  /** 지금 들리는 마디가 곡의 몇 번째 마디인지(대기 루프면 반복 중인 마디). 시작 전이면 -1 */
  get songBar() {
    return this.slotAt(this.audibleTime)?.songBar ?? -1;
  }

  /** 지금 마디 안에서 몇 박이 지났는지 (0 ~ beatsPerBar) */
  get beatInBar() {
    const s = this.slotAt(this.audibleTime);
    return s ? (this.audibleTime - s.time) / s.spb : 0;
  }

  /** 지금 위치 그대로라면 다음 마디가 곡의 몇 번째 마디가 될지(대기 루프 예측 포함). 색 예고용 */
  get upcomingSongBar() {
    const t = this.audibleTime;
    const scheduled = this.slots.find((s) => s.time > t); // 이미 예약된 다음 마디가 있으면 그것
    if (scheduled) return scheduled.songBar;
    return this.sync.peek(this.progressOf());
  }

  /** 지금 들리는 마디의 템포 기어와 대기 루프 여부 */
  get gear() {
    return this.slotAt(this.audibleTime)?.gear ?? 1;
  }
  get holding() {
    return this.slotAt(this.audibleTime)?.hold ?? false;
  }

  async start(song: Song) {
    await this.ctx.resume();
    this.stop();
    this.song = song;
    const B = PROGRESSION.beatsPerBar;
    this.barsPerLoop = song.loopBeats / B;
    this.notesByBar = Array.from({ length: this.barsPerLoop }, (_, b) => song.notes.filter((n) => Math.floor(n.beat / B) === b));
    this.nextBarTime = this.ctx.currentTime + 0.1;
    this.sync = new BarSync();
    this.heldBars = 0;
    this.slots = [];
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  stop() {
    clearInterval(this.timer);
    this.pending = [];
  }

  /** 트랙의 출력(레이어 켜기/끄기가 적용된다) */
  out(t: TrackId): AudioNode {
    return this.layers[t];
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
    const g = this.grid(now, gridPerBeat);
    if (!g) {
      play(now, this.master);
      return Infinity;
    }
    const wait = g.next - now;
    play(wait <= maxDelay ? g.next : now, this.master);
    return Math.min(now - g.prev, wait);
  }

  /** 지금이 가장 가까운 박자 격자에서 몇 초 떨어져 있는지(정박 판정용). 곡 시작 전이면 Infinity */
  gridOffset(gridPerBeat: number): number {
    const now = this.ctx.currentTime;
    const g = this.grid(now, gridPerBeat);
    return g ? Math.min(now - g.prev, g.next - now) : Infinity;
  }

  private grid(now: number, gridPerBeat: number) {
    const s = this.slotAt(now);
    if (!s) return null;
    const step = s.spb / gridPerBeat;
    const k = (now - s.time) / step;
    return { prev: s.time + Math.floor(k) * step, next: s.time + Math.ceil(k) * step };
  }

  /** 들리는 시각이 지난 음 이벤트를 꺼낸다. 게임 루프에서 매 프레임 호출. */
  drainDue(): FiredNote[] {
    const now = this.audibleTime;
    let n = 0;
    while (n < this.pending.length && this.pending[n].time <= now) n++;
    return this.pending.splice(0, n);
  }

  /** 마디 시작이 예약 범위(LOOKAHEAD) 안에 들어오면 그 마디 전체를 한 번에 예약한다. */
  private schedule() {
    const song = this.song;
    if (!song) return;
    const B = PROGRESSION.beatsPerBar;
    const horizon = this.ctx.currentTime + LOOKAHEAD_SEC;
    while (this.nextBarTime <= horizon) {
      // 마디가 실제로 들리는 시각(출력 지연 포함)에 플레이어가 어디 있을지로 정한다
      const latency = (this.ctx.outputLatency || 0) + this.ctx.baseLatency;
      const d = this.sync.decide(this.progressOf(), this.ctx.currentTime, this.nextBarTime + latency, 60 / song.bpm);
      const spb = 60 / (song.bpm * d.gear);
      // 대기 루프는 직전에 연주한 마디(아직 없으면 첫 마디)를 드럼·베이스만으로 반복한다.
      const songBar = d.songBar;
      const loopBar = songBar % this.barsPerLoop;
      const holdTracks: readonly TrackId[] = PROGRESSION.holdTracks;
      for (const n of this.notesByBar[loopBar]) {
        if (d.hold && !holdTracks.includes(n.track)) continue;
        const time = this.nextBarTime + (n.beat - loopBar * B) * spb;
        if (this.autoMelody || n.track !== "melody") this.synth.play(n.track, n.midi, time, n.dur * spb, this.layers[n.track]);
        this.pending.push({ ...n, time });
      }
      this.slots.push({ time: this.nextBarTime, spb, songBar, hold: d.hold, gear: d.gear });
      if (this.slots.length > 8) this.slots.shift();
      if (d.hold) this.heldBars++;
      this.nextBarTime += B * spb;
    }
  }
}
