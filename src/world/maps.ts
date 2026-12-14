import type { SideMapInfo } from "./sideMap";
import evermore from "@pack/Maps/evermore_side/map_evermore_side.json";
import sands from "@pack/Maps/sands_side/map_sands_side.json";
import witch from "@pack/Maps/witch_side/map_witch_side.json";

// 횡스크롤 맵 정보(json). 화면용 GLB·충돌용 복셀 주소는 main.ts에서 붙인다(Node 시뮬레이터에서도 이 파일을 쓰기 위해 분리).
export type MapId = "evermore" | "sands" | "witch";
export const MAPS: Record<MapId, SideMapInfo> = {
  evermore: evermore as unknown as SideMapInfo,
  sands: sands as unknown as SideMapInfo,
  witch: witch as unknown as SideMapInfo,
};
/** 리소스팩 안 폴더 이름 */
export const MAP_DIR: Record<MapId, string> = { evermore: "evermore_side", sands: "sands_side", witch: "witch_side" };
