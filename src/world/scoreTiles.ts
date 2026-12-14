import * as THREE from "three";
import { SCORE_MAP } from "../data/balance";
import type { Song, TrackId } from "../music/types";
import type { LaneGrid } from "./voxel";
import blocksJson from "@pack/Maps/blocks/blocks.json";

export type TileColor = "red" | "yellow" | "blue";

/** 악기 → 색 (회사 블록표의 red / yellow / blue 양털 블록) */
export const TRACK_COLOR: Partial<Record<TrackId, TileColor>> = { bass: "red", chord: "yellow", melody: "blue" };
const ROW: Record<TileColor, number> = { red: 0, yellow: 1, blue: 2 };

export interface ScoreTile {
  id: number;
  /** 왼쪽 끝 칸 x, 길이(칸), 칸 y. 윗면 높이는 y + 1 */
  x0: number;
  len: number;
  y: number;
  color: TileColor;
  track: TrackId;
  /** 음 높이(드럼 음색에 씀) */
  midi: number;
  /** 곡에서의 박 위치(반복 포함) */
  beat: number;
}

/**
 * 악보를 맵 위에 펼친다: x = 박 위치, 색 = 악기, 세로 줄 = 색(빨강 아래, 노랑 가운데, 파랑 위).
 * 같은 박에 같은 악기의 음이 여러 개(화음)면 타일은 하나만 만든다. 높이는 타일 구간의 가장 높은 지면 기준이라
 * 지형에 묻히지 않고, 구덩이 위에서는 직전 지면 높이를 이어 써서 다리가 된다.
 */
export function buildScoreTiles(song: Song, grid: LaneGrid, startX: number, endX: number): ScoreTile[] {
  const M = SCORE_MAP;
  const tiles: ScoreTile[] = [];
  const seen = new Set<string>();
  let lastGround = grid.groundTop(Math.floor(startX)) ?? 0;

  for (let loop = 0; ; loop++) {
    const loopStart = startX + loop * song.loopBeats * M.metersPerBeat;
    if (loopStart >= endX) break;
    for (const n of song.notes) {
      const color = TRACK_COLOR[n.track];
      if (!color) continue;
      const beat = loop * song.loopBeats + n.beat;
      const key = `${n.track}:${beat}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const x0 = Math.round(loopStart + n.beat * M.metersPerBeat);
      const len = Math.max(1, Math.round(n.dur * M.metersPerBeat) - M.tileGap);
      if (x0 + len > endX) continue;

      let ground = -Infinity;
      for (let x = x0; x < x0 + len; x++) ground = Math.max(ground, grid.groundTop(x) ?? -Infinity);
      if (ground === -Infinity) ground = lastGround; // 구덩이 위
      lastGround = ground;

      tiles.push({ id: tiles.length, x0, len, y: ground + ROW[color] * M.rowGap, color, track: n.track, midi: n.midi, beat });
    }
  }
  return tiles;
}

/** 한쪽 방향(위에서만 밟힘) 발판 판정. 아래에서 점프하면 통과한다. */
export class TilePlatforms {
  constructor(readonly tiles: ScoreTile[]) {}

  /** 발이 fromY → toY로 내려오는 동안 [minX, maxX] 구간에서 밟히는 가장 높은 타일 */
  landing(minX: number, maxX: number, fromY: number, toY: number): ScoreTile | null {
    let best: ScoreTile | null = null;
    for (const t of this.tiles) {
      const top = t.y + 1;
      if (maxX <= t.x0 || minX >= t.x0 + t.len) continue;
      if (fromY >= top - 1e-4 && toY <= top && (!best || top > best.y + 1)) best = t;
    }
    return best;
  }
}

/** 색마다 InstancedMesh 하나. 블록 아틀라스에서 해당 색 칸만 잘라 텍스처로 쓴다. */
export async function buildTileMeshes(tiles: ScoreTile[], atlasUrl: string): Promise<THREE.Group> {
  const atlas = await new THREE.TextureLoader().loadAsync(atlasUrl);
  atlas.magFilter = atlas.minFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  atlas.colorSpace = THREE.SRGBColorSpace;

  const meta = blocksJson as unknown as { tile_px: number; atlas_cols: number; blocks: ({ name: string; tile: { side: number } } | null)[] };
  const rows = atlas.image.height / meta.tile_px;
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Matrix4();

  for (const color of ["red", "yellow", "blue"] as TileColor[]) {
    const idx = meta.blocks.find((b) => b?.name === color)!.tile.side;
    const tex = atlas.clone();
    tex.repeat.set(1 / meta.atlas_cols, 1 / rows);
    tex.offset.set((idx % meta.atlas_cols) / meta.atlas_cols, 1 - (Math.floor(idx / meta.atlas_cols) + 1) / rows);
    const mine = tiles.filter((t) => t.color === color);
    const count = mine.reduce((s, t) => s + t.len, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex }), count);
    let i = 0;
    for (const t of mine) for (let x = t.x0; x < t.x0 + t.len; x++) mesh.setMatrixAt(i++, m.makeTranslation(x + 0.5, t.y + 0.5, 7.5));
    mesh.name = `tiles_${color}`;
    group.add(mesh);
  }
  return group;
}
