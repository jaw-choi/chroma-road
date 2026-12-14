import { ENCORE, STAGE_FAIL_SCALE, TUTORIAL } from "../data/balance";
import { CANON } from "../music/canon";
import { GRIEG } from "../music/grieg";
import { MOZART } from "../music/mozart";
import { OFFENBACH } from "../music/offenbach";
import type { Song } from "../music/types";
import type { MapId } from "../world/maps";
import type { TileColor } from "../world/scoreTiles";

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
  /** 앙코르(템포 ENCORE.tempo배, 공명석 ENCORE.stoneMult배) */
  encore: boolean;
  /** 동작이 켜진 색. 마지막 색이 이 스테이지에서 새로 배우는 동작(연습 구간 색) */
  moves: TileColor[];
}

export const STAGES: StageDef[] = [
  { id: "tutorial", title: "튜토리얼", song: CANON, map: "evermore", goalX: TUTORIAL.goalX, failScale: STAGE_FAIL_SCALE.tutorial, tutorial: true, encore: false, moves: [] },
  { id: "mozart", title: "스테이지 1", song: MOZART, map: "evermore", goalX: null, failScale: STAGE_FAIL_SCALE.mozart, tutorial: false, encore: false, moves: ["red"] },
  { id: "offenbach", title: "스테이지 2", song: OFFENBACH, map: "sands", goalX: null, failScale: STAGE_FAIL_SCALE.offenbach, tutorial: false, encore: false, moves: ["red", "yellow"] },
  { id: "grieg", title: "스테이지 3", song: GRIEG, map: "witch", goalX: null, failScale: STAGE_FAIL_SCALE.grieg, tutorial: false, encore: false, moves: ["red", "yellow", "blue"] },
];

/** 스테이지의 앙코르판: 같은 맵·곡을 기본 템포만 올려서 */
export const ENCORES: Record<string, StageDef> = Object.fromEntries(
  STAGES.filter((s) => !s.tutorial).map((s) => [
    s.id,
    { ...s, id: `${s.id}-encore`, title: `${s.title} 앙코르`, song: { ...s.song, bpm: s.song.bpm * ENCORE.tempo }, failScale: STAGE_FAIL_SCALE[`${s.id}-encore`], encore: true },
  ]),
);

/** 시뮬레이터·봇이 검사할 모든 판(본 스테이지 + 앙코르) */
export const ALL_RUNS: StageDef[] = [...STAGES, ...Object.values(ENCORES)];
