import type { TileColor } from "../world/scoreTiles";

/** 시드가 같으면 같은 수열을 내는 작은 난수 생성기(mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 곡의 마디마다 활성 색을 가중치 랜덤으로 미리 뽑는다. */
export function makeColorSchedule(bars: number, weights: Record<TileColor, number>, seed: number): TileColor[] {
  const next = rng(seed);
  const colors = Object.keys(weights) as TileColor[];
  const total = colors.reduce((s, c) => s + weights[c], 0);
  const out: TileColor[] = [];
  for (let i = 0; i < bars; i++) {
    let r = next() * total;
    let pick = colors[colors.length - 1];
    for (const c of colors) {
      r -= weights[c];
      if (r < 0) {
        pick = c;
        break;
      }
    }
    out.push(pick);
  }
  return out;
}
