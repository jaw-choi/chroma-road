// 시뮬레이터 공용: 스테이지의 실제 맵(충돌 격자)과 타일·색 순서를 게임과 같은 코드로 만든다.
import { readFileSync } from "node:fs";
import { COLOR_RULE, MOVES, SCORE_MAP } from "../../src/data/balance";
import { stageSchedule } from "../../src/game/colorSchedule";
import type { StageDef } from "../../src/game/stages";
import { MAP_DIR, MAPS, type MapId } from "../../src/world/maps";
import { buildScoreTiles, type ScoreTile, type TileColor } from "../../src/world/scoreTiles";
import { LaneGrid } from "../../src/world/voxel";
import { fixRoute } from "../../src/game/routeBot";

const PACK = "./[리소스팩] 넷마블네오-2026 인턴십 AI 활용 테스트 전형/넷마블네오-2026 인턴십 AI 활용 테스트 전형 리소스팩";
export const BARS = 64;
const grids = new Map<MapId, Promise<LaneGrid>>();

export function loadGrid(id: MapId): Promise<LaneGrid> {
  if (!grids.has(id)) {
    const dir = MAP_DIR[id];
    const gz = readFileSync(`${PACK}/Maps/${dir}/map_${dir}_voxels.bin.gz`);
    grids.set(id, LaneGrid.load("data:application/gzip;base64," + gz.toString("base64"), MAPS[id].size_xyz, MAPS[id].side.lane_z));
  }
  return grids.get(id)!;
}

export interface Course {
  stage: StageDef;
  grid: LaneGrid;
  tiles: ScoreTile[];
  schedule: TileColor[];
  startX: number;
  goalX: number;
  /** 완주 루트 보정으로 색을 바꾼 타일 수 */
  recolored?: number;
}

export async function loadCourse(stage: StageDef, weights: Record<TileColor, number> = COLOR_RULE.weights): Promise<Course> {
  const MAP = MAPS[stage.map];
  const grid = await loadGrid(stage.map);
  const startX = MAP.spawn[0] + SCORE_MAP.startOffset;
  const goalX = stage.goalX ?? MAP.side.goal_x;
  const schedule = stageSchedule(BARS, weights, COLOR_RULE.seed, stage.moves, MOVES.practiceBars);
  const tiles = buildScoreTiles(stage.song, grid, startX, goalX - SCORE_MAP.endMargin, schedule, weights, stage.moves);
  const course = { stage, grid, tiles, schedule, startX, goalX };
  // 게임과 같게: 완주 루트 보장(이어서 못 밟는 필수 타일은 색을 바꿈)
  return { ...course, recolored: fixRoute(stage, course).recolored };
}
