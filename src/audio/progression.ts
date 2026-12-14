import { PROGRESSION } from "../data/balance";

export interface BarDecision {
  /** true면 다음 마디로 넘어가지 않고 직전 마디를 대기 루프로 반복 */
  hold: boolean;
  /** 이번 마디의 템포 배율 */
  gear: number;
  /** 이번에 연주할 곡의 마디 번호 */
  songBar: number;
}

/**
 * 곡을 플레이어 위치에 맞춰 진행한다. 마디 경계에서 한 번만 decide()를 부른다(마디 안에서는 박자가 흔들리지 않는다).
 * - 자동 박자 맞춤: 마디가 끝날 때 플레이어가 그 마디 끝에 와 있도록 템포를 정한다.
 *   최근 플레이어 속도로 예측하므로, 꾸준히 달리면 어긋남이 0으로 수렴한다(한 번 놓쳐 밀려도 1~2마디 안에 정박으로 돌아온다).
 * - 크게 앞서면(jumpAheadBeats 이상) 곡 위치를 플레이어가 있는 마디로 옮긴다.
 * - 뒤처지면(holdBehindBeats 넘게) 진행하지 않고 대기 루프.
 */
export class BarSync {
  /** 다음에 연주할 곡의 마디 번호 */
  nextSongBar = 0;
  /** 플레이어 속도(곡 기본 템포 대비 배율), 마디마다 갱신 */
  rate = 1;
  private last: { t: number; beat: number } | null = null;

  constructor(private P = PROGRESSION) {}

  /** 상태를 바꾸지 않고 다음 마디가 곡의 몇 번째 마디가 될지 예측(색 예고용) */
  peek(playerBeat: number): number {
    return this.plan(playerBeat).songBar;
  }

  /**
   * @param playerBeat 지금 플레이어 위치(곡의 박 단위)
   * @param now 지금 시각(초), @param barTime 이번 마디가 들리기 시작하는 시각(초), @param baseSpb 기본 템포의 1박 길이(초)
   */
  decide(playerBeat: number, now: number, barTime: number, baseSpb: number): BarDecision {
    const P = this.P;
    if (this.last && now - this.last.t > 0.05) {
      const inst = ((playerBeat - this.last.beat) / (now - this.last.t)) * baseSpb;
      this.rate = Math.max(0, P.rateSmooth * this.rate + (1 - P.rateSmooth) * inst);
    }
    this.last = { t: now, beat: playerBeat };
    const beatAtBar = playerBeat + (this.rate * Math.max(0, barTime - now)) / baseSpb;
    const d = this.plan(beatAtBar);
    if (d.hold) return d;
    const B = P.beatsPerBar;
    const lead = beatAtBar - d.songBar * B;
    // 마디 끝(B박 뒤)에 플레이어 위치와 곡 위치가 만나는 템포: 플레이어가 B − lead 박 가는 동안 곡은 B박
    const gear = Math.min(P.maxGear, Math.max(P.minGear, (this.rate * B) / Math.max(0.5, B - lead)));
    this.nextSongBar = d.songBar + 1;
    return { hold: false, gear, songBar: d.songBar };
  }

  private plan(beat: number): BarDecision {
    const B = this.P.beatsPerBar;
    const lead = beat - this.nextSongBar * B;
    if (!(lead >= -this.P.holdBehindBeats)) return { hold: true, gear: 1, songBar: Math.max(0, this.nextSongBar - 1) };
    if (lead >= this.P.jumpAheadBeats) return { hold: false, gear: 1, songBar: Math.floor(beat / B) };
    return { hold: false, gear: 1, songBar: this.nextSongBar };
  }
}
