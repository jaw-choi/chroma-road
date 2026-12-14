// 실패선 밸런스 시뮬레이터(Node). 본 스테이지와 앙코르를 모두 검사한다. 스테이지마다 실제 맵·곡으로 만든 타일(게임과 같은 코드)을 음악과 나란히(기어 1.0) 지나가며
// "Perfect 70% 플레이어가 무작위 위치에서 k번 실수"하는 판을 여러 번 돌려 통과율을 잰다.
// 목표: 본 스테이지는 실수 2번 통과율 >= 85%, 4번 <= 20%. 튜토리얼은 실수 4번도 80% 이상 통과(죽으면서 배우는 곳).
// 실행: npm run sim (현재 값 확인, 목표 미달이면 실패 코드), npm run sim -- --search (스테이지별 실패선 배율 탐색)
import { COLOR_RULE, FAIL_LINE, PROGRESSION, SCORE } from "../../src/data/balance";
import { colorWeights, freshSave, scoreRules, stonesFor, type SaveData } from "../../src/game/save";
import { failLineAt, ScoreKeeper } from "../../src/game/scoring";
import { ALL_RUNS, STAGES, type StageDef } from "../../src/game/stages";
import { BARS, loadCourse, type Course } from "./course";

const TRIALS = 300;
const PERFECT_RATE = 0.7;

const scaled = (scale: number) => ({ ...FAIL_LINE, rate: FAIL_LINE.rate * scale, accel: FAIL_LINE.accel * scale });

export function simulate(c: Course, missIdx: Set<number>, F = FAIL_LINE, S = SCORE, perfectRate = 1, r: () => number = Math.random) {
  const spb = 60 / c.stage.song.bpm;
  const keeper = new ScoreKeeper(S);
  let landable = 0;
  let minMargin = Infinity;
  for (const t of c.tiles) {
    const time = t.beat * spb;
    const active = c.schedule[Math.floor(t.beat / PROGRESSION.beatsPerBar) % BARS];
    if (t.color !== active) continue; // 비활성 타일은 지면으로 건넘(콤보 유지)
    const i = landable++;
    if (missIdx.has(i)) keeper.breakCombo(); // 놓침
    else keeper.land(t.color, r() < perfectRate ? 0 : 1); // perfectRate 확률로 정박, 아니면 어긋남
    if (time > F.graceSec) minMargin = Math.min(minMargin, keeper.score - failLineAt(time, F));
  }
  const end = c.tiles[c.tiles.length - 1].beat * spb;
  return { score: keeper.score, fail: failLineAt(end, F), end, landable, passed: minMargin >= 0 };
}

function randomMisses(k: number, n: number, r: () => number) {
  const s = new Set<number>();
  while (s.size < Math.min(k, n)) s.add(Math.floor(r() * n));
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

/** 실수 0~4번 통과율(같은 난수 시드로 재현 가능) */
export function passRates(c: Course, F = FAIL_LINE, S = SCORE) {
  const r = mulberry(1);
  const n = simulate(c, new Set(), F, S).landable;
  let stones = 0;
  const rates = [0, 1, 2, 3, 4].map((k) => {
    let pass = 0;
    for (let i = 0; i < TRIALS; i++) {
      const o = simulate(c, randomMisses(k, n, r), F, S, PERFECT_RATE, r);
      if (o.passed) pass++;
      if (k === 0) stones += stonesFor(o.score, o.fail);
    }
    return pass / TRIALS;
  });
  return { rates, stones: stones / TRIALS };
}

const meetsTarget = (stage: StageDef, p: number[]) => (stage.tutorial ? p[4] >= 0.8 : stage.encore ? p[1] >= 0.85 && p[3] <= 0.2 : p[2] >= 0.85 && p[4] <= 0.2);
const fmt = (p: number[]) => p.map((x) => (x * 100).toFixed(0).padStart(3) + "%").join(" ");

let allOk = true;
console.log(`Perfect ${PERFECT_RATE * 100}% 플레이어, 판마다 ${TRIALS}번. 목표: 실수 2번 ≥85% 통과·4번 ≤20% 통과(튜토리얼은 4번도 ≥80%, 앙코르는 1번 ≥85%·3번 ≤20%)`);
for (const stage of ALL_RUNS) {
  const c = await loadCourse(stage);
  const perfect = simulate(c, new Set(), scaled(stage.failScale));
  const { rates, stones } = passRates(c, scaled(stage.failScale));
  const ok = meetsTarget(stage, rates);
  allOk &&= ok;
  console.log(`${stage.id.padEnd(16)} 배율 ${String(stage.failScale).padEnd(5)} 완벽 ${String(perfect.score).padStart(5)}점 / 곡 끝 실패선 ${perfect.fail.toFixed(0).padStart(4)}, 밟을 타일 ${perfect.landable}개, ${perfect.end.toFixed(0)}초 | 실수 0~4 통과율 ${fmt(rates)} | 공명석 ${stones.toFixed(1)} ${ok ? "✓" : "✗ 목표 미달"}`);

  if (process.argv.includes("--search")) {
    const okScales: number[] = [];
    for (let s = 0.2; s <= 20; s *= 1.08) {
      if (meetsTarget(stage, passRates(c, scaled(s)).rates)) okScales.push(+s.toFixed(2));
    }
    console.log(okScales.length ? `   → 목표 충족 배율 ${okScales[0]} ~ ${okScales[okScales.length - 1]} (가운데 ${okScales[Math.floor(okScales.length / 2)]})` : "   → 목표를 만족하는 배율 없음");
  }
}

// 벌점 규칙 탐색: 고정 벌점 + 점수 비율 조합마다 스테이지별로 목표를 만족하는 실패선 배율 구간
if (process.argv.includes("--search-penalty")) {
  const courses = await Promise.all(STAGES.filter((s) => !s.tutorial).map((s) => loadCourse(s)));
  for (const missPenalty of [0, 60]) {
    for (const missShare of [0.15, 0.2, 0.25, 0.3, 0.35]) {
      const S = { ...SCORE, missPenalty, missShare };
      const parts = courses.map((c) => {
        const okScales: number[] = [];
        for (let sc = 0.2; sc <= 12; sc *= 1.08) if (meetsTarget(c.stage, passRates(c, scaled(sc), S).rates)) okScales.push(+sc.toFixed(2));
        return okScales.length ? `${c.stage.id} ${okScales[0]}~${okScales[okScales.length - 1]}(${okScales.length})` : `${c.stage.id} 없음`;
      });
      console.log(`고정 ${missPenalty}, 비율 ${missShare}: ${parts.join(" | ")}`);
    }
  }
}

// 상점 업그레이드가 실제로 편하게 만드는지(스테이지 1 기준)
{
  const stage = STAGES[1];
  const up = (levels: Partial<SaveData["levels"]>): SaveData => ({ ...freshSave(), levels: { ...freshSave().levels, ...levels } });
  console.log(`\n상점 업그레이드 효과(${stage.id}):`);
  for (const [name, save] of [["없음", freshSave()], ["빨강 +3", up({ red: 3 })], ["콤보 +3", up({ combo: 3 })], ["벌점 -3단계", up({ penalty: 3 })], ["전부 최대", up({ red: 3, combo: 3, penalty: 3 })]] as [string, SaveData][]) {
    const c = await loadCourse(stage, colorWeights(save));
    const { rates, stones } = passRates(c, scaled(stage.failScale), scoreRules(save));
    console.log(`  ${name.padEnd(10)} 실수 0~4 통과율 ${fmt(rates)}, 공명석 ${stones.toFixed(1)}`);
  }
}
console.log(allOk ? "✓ 모든 스테이지 실패선이 목표 통과율 안" : "✗ 실패선 목표 미달 스테이지가 있음");
process.exitCode = allOk ? 0 : 1;
