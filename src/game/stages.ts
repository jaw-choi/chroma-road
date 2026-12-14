import { TUTORIAL } from "../data/balance";
import { CANON } from "../music/canon";
import type { Song } from "../music/types";

// 스테이지 목록. 지금은 맵이 성길 하나(M3에서 곡·맵 추가).
export interface StageDef {
  id: string;
  title: string;
  song: Song;
  /** 골 x. null이면 맵의 goal_x */
  goalX: number | null;
  /** 실패선 배율 */
  failScale: number;
  tutorial: boolean;
}

export const STAGES: StageDef[] = [
  { id: "tutorial", title: "튜토리얼", song: CANON, goalX: TUTORIAL.goalX, failScale: TUTORIAL.failScale, tutorial: true },
  { id: "canon", title: "스테이지 1", song: CANON, goalX: null, failScale: 1, tutorial: false },
];
