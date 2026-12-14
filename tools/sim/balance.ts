// 실패선 밸런스 시뮬레이터(Node). 실제 게임 코드(타일 생성, 색 순서, 점수 계산)를 그대로 써서
// "완벽 플레이 / 실수 k번" 점수 곡선을 만들고, 실패선이 목표(Perfect 70% 플레이어가 실수 2번이면 대부분 통과, 4번이면 대부분 실패)에 맞는지 본다.
// 실행: npm run sim (현재 값 확인), npm run sim -- --search (값 탐색)
import { buildScoreTiles, type ScoreTile } from "../../src/world/scoreTiles";
import { makeColorSchedule } from "../../src/game/colorSchedule";
import { ScoreKeeper, failLineAt } from "../../src/game/scoring";
import { CANON } from "../../src/music/canon";
import { COLOR_RULE, FAIL_LINE, PROGRESSION, SCORE } from "../../src/data/balance";
import { colorWeights, freshSave, scoreRules, stonesFor, type SaveData } from "../../src/game/save";
import type { LaneGrid } from "../../src/world/voxel";

const BAR_COUNT = 64;
const flatGrid = { groundTop: () => 6 } as unknown as LaneGrid; // 평지(높이는 점수와 무관)
const MAP_LEN = 180; // 성길 타일 구간 길이(m) ≈ goal 194.5 - 시작 9.5 - 여유 4

export function simulate(seed = COLOR_RULE.seed, missIdx: Set<number> = new Set(), F = FAIL_LINE, S = SCORE, perfectRate = 1, r: () => number = Math.random, weights = COLOR_RULE.weights) {
  const schedule = makeColorSchedule(BAR_COUNT, weights, seed);
  const tiles: ScoreTile[] = buildScoreTiles(CANON, flatGrid, 0, MAP_LEN, schedule, weights);
  const spb = 60 / CANON.bpm; // 음악과 나란히 가는 플레이(기어 1.0)
  const keeper = new ScoreKeeper(S);
  let landable = 0;
  let minMargin = Infinity;
  for (const t of tiles) {
    const time = t.beat * spb;
    const active = schedule[Math.floor(t.beat / PROGRESSION.beatsPerBar) % BAR_COUNT];
    if (t.color !== active) continue; // 비활성 타일은 지면으로 건넘(콤보 유지)
    const i = landable++;
    if (missIdx.has(i)) keeper.breakCombo(); // 놓침
    else keeper.land(t.color, r() < perfectRate ? 0 : 1); // perfectRate 확률로 정박, 아니면 어긋남
    const margin = keeper.score - failLineAt(time, F);
    if (time > F.graceSec) minMargin = Math.min(minMargin, margin);
  }
  const end = tiles[tiles.length - 1].beat * spb;
  return { score: keeper.score, fail: failLineAt(end, F), end, landable, minMargin, hands: keeper.hands, passed: minMargin >= 0 };
}

function randomMisses(k: number, n: number, r: () => number) {
  const s = new Set<number>();
  while (s.size < k) s.add(Math.floor(r() * n));
  return s;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 목표 플레이어(Perfect 비율 perfectRate)를 기준으로, 실패선 크기(곡 끝에서 '완벽 플레이 점수 / 여유배수')를 바꿔 가며
 * 실수 0~4번 통과율을 잰다. 실수 2번 통과율 >= 85%, 4번 통과율 <= 20%를 만족하는 여유배수를 찾는다.
 */
export function search(S = SCORE, shape = 10, perfectRate = 0.7, trials = 300) {
  const perfect = simulate(COLOR_RULE.seed, new Set(), FAIL_LINE, S, 1);
  const u = perfect.end - FAIL_LINE.graceSec;
  const out = [];
  for (let m = 1.2; m <= 6.01; m += 0.2) {
    const scale = perfect.score / m / (shape * u + u * u);
    const F = { graceSec: FAIL_LINE.graceSec, rate: shape * scale, accel: scale };
    const r = mulberry(1);
    const passRate = [0, 1, 2, 3, 4].map((k) => {
      let pass = 0;
      for (let i = 0; i < trials; i++) if (simulate(COLOR_RULE.seed, randomMisses(k, perfect.landable, r), F, S, perfectRate, r).passed) pass++;
      return pass / trials;
    });
    out.push({ m: +m.toFixed(1), rate: +F.rate.toFixed(3), accel: +F.accel.toFixed(4), passRate, ok: passRate[2] >= 0.85 && passRate[4] <= 0.2 });
  }
  return { perfect, out };
}

const fmt = (p: number[]) => p.map((x) => (x * 100).toFixed(0).padStart(3) + "%").join(" ");
console.log("목표 플레이어: Perfect 70%. 목표: 실수 2번 통과율 >= 85%, 실수 4번 통과율 <= 20%");
// 1) 지금 balance.ts 값 그대로 확인
{
  const r = mulberry(1);
  const perfect = simulate();
  const row = [0, 1, 2, 3, 4].map((k) => {
    let pass = 0;
    for (let i = 0; i < 300; i++) if (simulate(COLOR_RULE.seed, randomMisses(k, perfect.landable, r), FAIL_LINE, SCORE, 0.7, r).passed) pass++;
    return pass / 300;
  });
  console.log(`현재 값: 완벽 ${perfect.score}점 / 곡 끝 실패선 ${perfect.fail.toFixed(0)}점, 실수 0~4 통과율: ${fmt(row)}${row[2] >= 0.85 && row[4] <= 0.2 ? "  ← 목표 충족" : "  ← 목표 미달"}`);
}

// 1-2) 상점 업그레이드가 실제로 편해지는지: 같은 실수 수에서 통과율과 평균 공명석
{
  const passRates = (save: SaveData) => {
    const r = mulberry(1);
    const S = scoreRules(save);
    const w = colorWeights(save);
    const base = simulate(COLOR_RULE.seed, new Set(), FAIL_LINE, S, 1, r, w);
    let stones = 0;
    const row = [0, 1, 2, 3, 4].map((k) => {
      let pass = 0;
      for (let i = 0; i < 300; i++) {
        const o = simulate(COLOR_RULE.seed, randomMisses(k, base.landable, r), FAIL_LINE, S, 0.7, r, w);
        if (o.passed) pass++;
        if (k === 0) stones += stonesFor(o.score, o.fail);
      }
      return pass / 300;
    });
    return `완벽 ${String(base.score).padStart(4)}점, 타일 ${base.landable}개, 실수 0~4 통과율 ${fmt(row)}, 실수 0번 공명석 평균 ${(stones / 300).toFixed(1)}`;
  };
  const up = (levels: Partial<SaveData["levels"]>) => ({ ...freshSave(), levels: { ...freshSave().levels, ...levels } });
  console.log("\n상점 업그레이드 효과(Perfect 70%):");
  console.log(`  없음         ${passRates(freshSave())}`);
  console.log(`  빨강 +3      ${passRates(up({ red: 3 }))}`);
  console.log(`  콤보 +3      ${passRates(up({ combo: 3 }))}`);
  console.log(`  벌점 -3단계  ${passRates(up({ penalty: 3 }))}`);
  console.log(`  전부 최대    ${passRates(up({ red: 3, combo: 3, penalty: 3 }))}`);
}

// 2) 벌점별로 실패선 크기를 훑어 목표 구간 찾기(값을 바꿀 때만: npm run sim -- --search)
if (process.argv.includes("--search")) for (const missMaxShare of [0.65, 0.8]) for (const missPenalty of [140, 180]) {
  const S = { ...SCORE, missPenalty, missMaxShare };
  const { perfect, out } = search(S);
  const ok = out.filter((o) => o.ok);
  const best = ok.length ? ok[Math.floor(ok.length / 2)] : null;
  console.log(`\n벌점 ${missPenalty}, 상한 ${missMaxShare * 100}% (완벽 ${perfect.score}점, 타일 ${perfect.landable}개, 곡 ${perfect.end.toFixed(1)}초)`);
  for (const o of out.filter((x, i) => i % 3 === 0 || x.ok)) console.log(`  여유배수 ${o.m.toFixed(1)}  rate ${String(o.rate).padStart(6)} accel ${String(o.accel).padStart(7)}  실수 0~4: ${fmt(o.passRate)}${o.ok ? "  ← 목표 충족" : ""}`);
  console.log(best ? `  → 목표 충족 구간의 가운데: 여유배수 ${best.m}, rate ${best.rate}, accel ${best.accel}` : "  → 목표를 만족하는 여유배수 없음");
}
