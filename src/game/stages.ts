import { STAGE_FAIL_SCALE, TUTORIAL } from "../data/balance";
import { CANON } from "../music/canon";
import { GRIEG } from "../music/grieg";
import { MOZART } from "../music/mozart";
import { OFFENBACH } from "../music/offenbach";
import type { Song } from "../music/types";
import type { MapId } from "../world/maps";

// 스테이지 순서: 튜토리얼(캐논) → 1 모차르트(성길) → 2 오펜바흐(유적길) → 3 그리그(밤의 숲)
export interface StageDef {
  id: string;
  title: string;
  song: Song;
  map: MapId;
  /** 골 x. null이면 맵의 goal_x */
  goalX: number | null;
  /** 실패선 배율 */
  failScale: number;
  tutorial: boolean;
}

export const STAGES: StageDef[] = [
  { id: "tutorial", title: "튜토리얼", song: CANON, map: "evermore", goalX: TUTORIAL.goalX, failScale: STAGE_FAIL_SCALE.tutorial, tutorial: true },
  { id: "mozart", title: "스테이지 1", song: MOZART, map: "evermore", goalX: null, failScale: STAGE_FAIL_SCALE.mozart, tutorial: false },
  { id: "offenbach", title: "스테이지 2", song: OFFENBACH, map: "sands", goalX: null, failScale: STAGE_FAIL_SCALE.offenbach, tutorial: false },
  { id: "grieg", title: "스테이지 3", song: GRIEG, map: "witch", goalX: null, failScale: STAGE_FAIL_SCALE.grieg, tutorial: false },
];
