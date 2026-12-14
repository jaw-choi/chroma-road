import { FAIL_LINE, SCORE } from "../data/balance";
import type { TileColor } from "../world/scoreTiles";

export type HandName = "chord" | "arpeggio" | "coda";
export const HAND_LABEL: Record<HandName, string> = { chord: "화음", arpeggio: "아르페지오", coda: "코다" };

export interface StepResult {
  points: number;
  perfect: boolean;
  hand: HandName | null;
  combo: number;
}

/**
 * 점수 계산(화면·소리와 분리된 순수 로직, Node에서 시뮬레이션 가능).
 * 밟은 색이 손패처럼 쌓이고, 연속된 색으로 족보가 완성된다. 코다와 아르페지오는 완성되면 손패를 비우고,
 * 화음(같은 색 3연속)은 비우지 않아 같은 색을 이어 가면 코다(5연속)까지 갈 수 있다.
 */
export class ScoreKeeper {
  score = 0;
  combo = 0;
  perfects = 0;
  breaks = 0;
  hands: Record<HandName, number> = { chord: 0, arpeggio: 0, coda: 0 };
  private run: TileColor[] = [];

  constructor(private S = SCORE) {}

  /** 활성 색 타일에 착지. offsetSec = 박자 격자에서 어긋난 시간 */
  land(color: TileColor, offsetSec: number): StepResult {
    const S = this.S;
    const perfect = offsetSec <= S.perfectWindowSec;
    this.combo++;
    if (perfect) this.perfects++;
    this.run.push(color);

    const hand = this.detectHand(perfect);
    if (hand) this.hands[hand]++;
    if (hand === "coda" || hand === "arpeggio") this.run = [];

    const comboMult = Math.min(S.comboMultMax, 1 + this.combo * S.comboStep);
    const h = hand ? S.hands[hand] : { chips: 0, mult: 1 };
    const points = Math.round((S.base + h.chips) * comboMult * h.mult * (perfect ? S.perfectMult : 1));
    this.score += points;
    return { points, perfect, hand, combo: this.combo };
  }

  /** 경로 안내 별 같은 작은 보너스(콤보·손패와 무관) */
  bonus(points: number) {
    this.score += points;
  }

  /** 활성 색 타일을 놓치거나 죽으면 콤보가 깎이고 손패가 사라지고 벌점을 받는다(지면을 밟는 것은 괜찮다) */
  /** 깎인 점수를 돌려준다 */
  breakCombo(): number {
    this.combo = Math.floor(this.combo * this.S.missComboKeep);
    // 벌점 = 고정분 + 지금 점수의 일정 비율(곡마다 점수 규모가 달라도 실수의 무게가 같게). 점수의 missMaxShare를 넘지 않는다(초반 실수는 가볍게)
    const penalty = Math.min(this.S.missPenalty + Math.floor(this.score * this.S.missShare), Math.floor(this.score * this.S.missMaxShare));
    this.score -= penalty;
    this.run = [];
    this.breaks++;
    return penalty;
  }

  private detectHand(perfect: boolean): HandName | null {
    const r = this.run;
    const n = r.length;
    const sameTail = (k: number) => n >= k && r.slice(n - k).every((c) => c === r[n - 1]);
    if (sameTail(5) && perfect) return "coda";
    if (n >= 3 && r[n - 3] === "red" && r[n - 2] === "yellow" && r[n - 1] === "blue") return "arpeggio";
    if (sameTail(3) && !sameTail(4)) return "chord";
    return null;
  }
}

/** 곡 시작 후 t초의 실패 점수 */
export function failLineAt(t: number, F = FAIL_LINE): number {
  const u = t - F.graceSec;
  return u <= 0 ? 0 : F.rate * u + F.accel * u * u;
}
