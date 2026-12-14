import * as THREE from "three";
import { COLOR_RULE, MOVES, PROGRESSION, SCORE_MAP } from "../data/balance";
import { makeColorSchedule } from "../game/colorSchedule";
import type { Song, TrackId } from "../music/types";
import type { LaneGrid } from "./voxel";
import blocksJson from "@pack/Maps/blocks/blocks.json";

export type TileColor = "red" | "yellow" | "blue";

const COLORS: TileColor[] = ["red", "yellow", "blue"];

export interface ScoreTile {
  id: number;
  /** 왼쪽 끝 칸 x, 길이(칸), 칸 y. 윗면 높이는 y + 1 */
  x0: number;
  len: number;
  y: number;
  color: TileColor;
  track: TrackId;
  /** 음 높이(탐 음색, 타일 높이에 씀) */
  midi: number;
  /** 곡에서의 박 위치(반복 포함) */
  beat: number;
  /** 구덩이 위 다리 타일(그 마디 활성 색으로 칠한다) */
  overPit: boolean;
  /** 파랑 기둥이면 지면부터 윗면까지 칸 수(아랫면 = y + 1 - pillar), 아니면 0 */
  pillar: number;
}

/**
 * 악보를 맵 위에 펼친다. 멜로디 음 하나 = 타일 하나(앞 타일과 빈칸이 없을 만큼 빠른 음은 건너뜀): x = 박 위치, 높이 = 음높이(지면 위 0 ~ heightLevels-1칸),
 * 색 = 확률표(weights)에서 뽑음(상점에서 확률을 바꾸면 그 색 타일이 늘어난다).
 * 보장 규칙: 마디마다 그 마디의 활성 색(barColors) 타일이 최소 하나 있다. 없으면 그 마디 첫 타일을 활성 색으로 바꾼다.
 * 높이는 타일 구간의 가장 높은 지면 기준이라 지형에 묻히지 않고, 구덩이 위에서는 바로 왼쪽 지면 높이를 써서 다리가 된다.
 * 다리 규칙: 구덩이 위 타일은 모두 그 마디의 활성 색이다. 음악과 함께 가면 건널 수 있고, 앞질러 달리면 색이 안 맞아 떨어진다.
 */
/** 곡의 1박 거리(m) */
export const metersPerBeat = (song: Song) => song.metersPerBeat ?? SCORE_MAP.metersPerBeat;

export function buildScoreTiles(
  song: Song,
  grid: LaneGrid,
  startX: number,
  endX: number,
  barColors: TileColor[],
  weights: Record<TileColor, number>,
  moves: TileColor[] = [],
): ScoreTile[] {
  const M = SCORE_MAP;
  const B = PROGRESSION.beatsPerBar;
  const melody = song.notes.filter((n) => n.track === "melody");
  const lo = Math.min(...melody.map((n) => n.midi));
  const hi = Math.max(...melody.map((n) => n.midi));
  const levelOf = (midi: number) => (hi === lo ? 0 : Math.round(((midi - lo) / (hi - lo)) * (M.heightLevels - 1)));

  const tiles: ScoreTile[] = [];
  let lastGround = grid.groundTop(Math.floor(startX)) ?? 0;
  for (let loop = 0; ; loop++) {
    const loopStart = startX + loop * song.loopBeats * metersPerBeat(song);
    if (loopStart >= endX) break;
    for (const n of melody) {
      const x0 = Math.round(loopStart + n.beat * metersPerBeat(song));
      const len = Math.max(1, Math.round(n.dur * metersPerBeat(song)) - M.tileGap);
      if (x0 + len > endX) continue;
      const prev = tiles[tiles.length - 1];
      if (prev && x0 < prev.x0 + prev.len + M.tileGap) continue; // 빠른 음은 건너뛴다(타일 사이 빈칸 유지)

      let ground = -Infinity;
      for (let x = x0; x < x0 + len; x++) ground = Math.max(ground, grid.groundTop(x) ?? -Infinity);
      const overPit = ground === -Infinity;
      if (overPit) {
        // 구덩이 위: 뛰어오르는 곳인 바로 왼쪽 지면 높이를 기준으로 한다(없으면 직전 높이)
        ground = lastGround;
        for (let x = x0 - 1; x >= x0 - 6; x--) {
          const g = grid.groundTop(x);
          if (g !== null) { ground = g; break; }
        }
      }
      lastGround = ground;

      const beat = loop * song.loopBeats + n.beat;
      tiles.push({ id: tiles.length, x0, len, y: ground + levelOf(n.midi), color: "red", track: n.track, midi: n.midi, beat, overPit, pillar: 0 });
    }
  }

  const drawn = makeColorSchedule(tiles.length, weights, M.tileSeed);
  tiles.forEach((t, i) => (t.color = t.overPit ? barColors[Math.floor(t.beat / B) % barColors.length] : drawn[i]));
  const bars = new Map<number, ScoreTile[]>();
  for (const t of tiles) {
    const b = Math.floor(t.beat / B);
    if (!bars.has(b)) bars.set(b, []);
    bars.get(b)!.push(t);
  }
  for (const [b, list] of bars) {
    const want = barColors[b % barColors.length];
    // 연습 구간: 처음 마디들은 모든 타일이 새로 배우는 색
    if (moves.length && b < MOVES.practiceBars) for (const t of list) t.color = want;
    if (!list.some((t) => t.color === want)) list[0].color = want;
  }
  return shapeForMoves(tiles, bars, barColors, grid, moves, (midi) => (hi === lo ? 0 : (midi - lo) / (hi - lo)));
}

/**
 * 색 동작에 맞춰 타일 모양을 바꾼다(그 마디의 활성 색일 때만 의미가 있다).
 * - 빨강: 빨강 마디에서 두 번째 빨강부터 앞 빨강보다 redStep칸 높게(튕겨야 닿음)
 * - 노랑: 노랑 마디의 구덩이 위 다리는 하나 걸러 하나만 남긴다(대시해야 건넘)
 * - 파랑: 파랑 마디마다 굴뚝(떠 있는 왼쪽 벽 + 솟은 오른쪽 벽), 벽 점프로 올라 오른쪽 벽 위로
 */
function shapeForMoves(tiles: ScoreTile[], bars: Map<number, ScoreTile[]>, barColors: TileColor[], grid: LaneGrid, moves: TileColor[], pitch: (midi: number) => number): ScoreTile[] {
  const drop = new Set<ScoreTile>();
  for (const [b, list] of bars) {
    const want = barColors[b % barColors.length];
    const mine = list.filter((t) => t.color === want);
    if (want === "red" && moves.includes("red")) {
      let prev: ScoreTile | null = null;
      for (const t of mine) {
        if (prev && !t.overPit) {
          const ground = grid.groundTop(t.x0) ?? t.y;
          t.y = Math.max(t.y, Math.min(prev.y + MOVES.redStep, ground + MOVES.redMax - 1));
        }
        prev = t;
      }
    }
    if (want === "yellow" && moves.includes("yellow")) mine.filter((t) => t.overPit).forEach((t, i) => i % 2 === 1 && drop.add(t));
  }
  if (moves.includes("blue")) {
    // 파랑 마디 = 굴뚝: 첫 파랑 음은 떠 있는 왼쪽 벽, 마지막 파랑 음은 지면부터 솟은 오른쪽 벽. 그 사이를 벽 점프로 지그재그 올라
    // 오른쪽 벽 윗면에 올라선다. 굴뚝 자리의 다른 타일과 그 마디의 나머지 파랑 음은 뺀다. 다른 마디의 파랑은 평평한 발판 그대로.
    const W = MOVES.chimneyGap + 2;
    const extra: ScoreTile[] = [];
    for (const [b, list] of bars) {
      if (barColors[b % barColors.length] !== "blue") continue;
      const mine = list.filter((t) => t.color === "blue" && !drop.has(t));
      if (!mine.length || mine.some((t) => t.overPit)) continue;
      let left = -1;
      let g = 0;
      for (let x = mine[0].x0; x <= mine[0].x0 + 4 && left < 0; x++) {
        const gs = Array.from({ length: W }, (_, k) => grid.groundTop(x + k));
        if (gs.every((v) => v !== null && v === gs[0])) [left, g] = [x, gs[0]!];
      }
      if (left < 0) continue; // 평평한 자리가 없으면(구덩이·계단) 평평한 발판으로 둔다
      const last = mine[mine.length - 1];
      // 파랑 음이 하나뿐인 마디는 같은 음으로 왼쪽 벽을 하나 더 만든다(굴뚝은 항상 벽 두 개)
      const first = mine.length > 1 ? mine[0] : { ...last };
      if (first !== mine[0]) extra.push(first);
      const H = Math.round(MOVES.chimneyMin + pitch(last.midi) * (MOVES.chimneyMax - MOVES.chimneyMin));
      Object.assign(last, { x0: left + W - 1, len: 1, pillar: H, y: g + H - 1 });
      Object.assign(first, { x0: left, len: 1, pillar: H - 1 - MOVES.chimneyEntry, y: g + H - 2 });
      for (const t of tiles) if (t !== first && t !== last && t.x0 + t.len > left - 1 && t.x0 < left + W + 1) drop.add(t);
      for (const t of mine) if (t !== first && t !== last) drop.add(t);
    }
    tiles.push(...extra);
  }
  const out = tiles.filter((t) => !drop.has(t)).sort((a, b) => a.x0 - b.x0); // 굴뚝이 x를 옮기므로 다시 x 순서로(놓침 판정이 x 순서를 씀)
  out.forEach((t, i) => (t.id = i));
  return out;
}


/** 한쪽 방향(위에서만 밟힘) 발판 판정. 아래에서 점프하면 통과한다. 활성 색 타일만 밟힌다. */
export class TilePlatforms {
  /** 지금 밟을 수 있는 색. null이면 모든 색(음악 시작 전) */
  active: TileColor | null = null;
  /** 마디 경계 여유로 잠깐 같이 밟히는 색(다음 색 예고 중, 또는 바뀐 직후의 이전 색) */
  also: TileColor | null = null;
  /** 직전 마디의 활성 색. 굴뚝 벽은 오르는 데 시간이 걸려서 한 마디 늦게까지 점수로 인정한다 */
  prev: TileColor | null = null;
  /** 동작이 켜진 색(스테이지마다 하나씩 늘어난다) */
  mechanics = new Set<TileColor>();

  constructor(public tiles: ScoreTile[]) {}

  /** 발이 fromY → toY로 내려오는 동안 [minX, maxX] 구간에서 밟히는 가장 높은 타일 */
  landing(minX: number, maxX: number, fromY: number, toY: number): ScoreTile | null {
    let best: ScoreTile | null = null;
    for (const t of this.tiles) {
      if (!this.solid(t)) continue;
      const top = t.y + 1;
      if (maxX <= t.x0 || minX >= t.x0 + t.len) continue;
      if (fromY >= top - 1e-4 && toY <= top && (!best || top > best.y + 1)) best = t;
    }
    return best;
  }

  /** 지금 밟히는 타일인가. 굴뚝 벽은 오르는 중에 사라지지 않게 늘 막혀 있는 지형이다 */
  solid(t: ScoreTile) {
    return t.pillar > 0 || this.lit(t);
  }

  /** 지금 활성(밟거나 붙으면 소리·점수)인가 */
  lit(t: ScoreTile) {
    return !this.active || t.color === this.active || t.color === this.also || (t.pillar > 0 && t.color === this.prev);
  }

  /** 상자와 겹치는 활성 파랑 기둥(옆과 아래에서도 막힌다) */
  pillarAt(minX: number, minY: number, maxX: number, maxY: number): ScoreTile | null {
    for (const t of this.tiles) {
      if (!t.pillar || !this.solid(t)) continue;
      if (maxX > t.x0 && minX < t.x0 + t.len && maxY > t.y + 1 - t.pillar && minY < t.y + 1 - 1e-4) return t;
    }
    return null;
  }
}

/**
 * 마디 경계 여유: 마디 끝 warnBeats 동안은 다음 색도, 바뀐 직후 graceBeats 동안은 이전 색도 밟힌다.
 * beatInBar = 지금 마디에서 지난 박 수. 게임과 봇이 같이 쓴다.
 */
export function alsoColor(beatInBar: number, now: TileColor, next: TileColor, prev: TileColor): TileColor | null {
  if (beatInBar >= PROGRESSION.beatsPerBar - COLOR_RULE.warnBeats && next !== now) return next;
  if (beatInBar < COLOR_RULE.graceBeats && prev !== now) return prev;
  return null;
}

/** 화면에 그리는 타일 판 두께 (m) */
const TILE_THICKNESS = 0.5;

export interface TileMeshes {
  group: THREE.Group;
  /** 색별 재질. 활성/비활성/예고 깜빡임은 불투명도로 표현한다. */
  materials: Record<TileColor, THREE.MeshBasicMaterial>;
}

/** 색마다 InstancedMesh 하나. 블록 아틀라스에서 해당 색 칸만 잘라 텍스처로 쓴다. */
export async function buildTileMeshes(tiles: ScoreTile[], atlasUrl: string): Promise<TileMeshes> {
  const atlas = await new THREE.TextureLoader().loadAsync(atlasUrl);
  atlas.magFilter = atlas.minFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  atlas.colorSpace = THREE.SRGBColorSpace;

  const meta = blocksJson as unknown as { tile_px: number; atlas_cols: number; blocks: ({ name: string; tile: { side: number } } | null)[] };
  const rows = atlas.image.height / meta.tile_px;
  const group = new THREE.Group();
  const materials = {} as Record<TileColor, THREE.MeshBasicMaterial>;
  // 위에서만 밟히는 발판이라 꽉 찬 블록 대신 얇은 판으로 그린다(옆으로 지나가도 벽을 뚫는 것처럼 보이지 않게). 윗면 높이는 판정과 같다.
  const geo = new THREE.BoxGeometry(1, TILE_THICKNESS, 1);
  // 옆면은 텍스처 윗부분만 써서 도트가 눌려 보이지 않게
  const uv = geo.getAttribute("uv");
  const normal = geo.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) if (normal.getY(i) === 0) uv.setY(i, 1 - (1 - uv.getY(i)) * TILE_THICKNESS);
  const m = new THREE.Matrix4();
  const cube = new THREE.BoxGeometry(1, 1, 1);

  for (const color of COLORS) {
    const idx = meta.blocks.find((b) => b?.name === color)!.tile.side;
    const tex = atlas.clone();
    tex.repeat.set(1 / meta.atlas_cols, 1 / rows);
    tex.offset.set((idx % meta.atlas_cols) / meta.atlas_cols, 1 - (Math.floor(idx / meta.atlas_cols) + 1) / rows);
    const mine = tiles.filter((t) => t.color === color && !t.pillar);
    const count = mine.reduce((s, t) => s + t.len, 0);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    materials[color] = mat;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    let i = 0;
    for (const t of mine) for (let x = t.x0; x < t.x0 + t.len; x++) mesh.setMatrixAt(i++, m.makeTranslation(x + 0.5, t.y + 1 - TILE_THICKNESS / 2, 7.5));
    mesh.name = `tiles_${color}`;
    group.add(mesh);
    // 파랑 기둥: 지면부터 윗면까지 꽉 찬 블록을 쌓는다(옆이 막힌 벽이라서)
    const pillars = tiles.filter((t) => t.color === color && t.pillar);
    const cells = pillars.reduce((s, t) => s + t.pillar, 0);
    if (cells) {
      // 굴뚝 벽은 색과 상관없이 늘 막힌 지형이라 늘 불투명하게
      const stem = new THREE.InstancedMesh(cube, new THREE.MeshBasicMaterial({ map: tex }), cells);
      let k = 0;
      for (const t of pillars) for (let c = 0; c < t.pillar; c++) stem.setMatrixAt(k++, m.makeTranslation(t.x0 + 0.5, t.y - c + 0.5, 7.5));
      stem.name = `pillars_${color}`;
      group.add(stem);
    }
  }
  return { group, materials };
}
