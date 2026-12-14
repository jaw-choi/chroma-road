import { FAIL_LINE, MOOD } from "../data/balance";

/** 연주 분위기: 위험(화음 빠짐, 어두움) / 보통 / 쾌조(밝음) */
export type Mood = "danger" | "normal" | "hot";

/** 유예 시간에는 위험이 없다. 위험이 쾌조보다 먼저다(콤보가 높아도 실패선이 가까우면 위험). */
export function moodOf(score: number, line: number, combo: number, runTimeSec: number, M = MOOD): Mood {
  if (runTimeSec > FAIL_LINE.graceSec && score < line + Math.max(M.dangerMin, line * M.dangerShare)) return "danger";
  return combo >= M.hotCombo ? "hot" : "normal";
}
