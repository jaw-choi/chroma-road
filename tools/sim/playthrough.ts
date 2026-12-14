// 플레이 봇(Node): 실제 맵 충돌·물리·음악 진행 규칙·점수 계산으로 스테이지를 처음부터 끝까지 달려 본다.
// 목적: "음악에 맞춰 가는 플레이어가 끝까지 갈 수 있는가"(레벨 통과 가능성)와 그때의 점수·실패선 여유를 잰다.
// 실행: npm run play
import { COLOR_RULE, FAIL_LINE, PLAYER, PROGRESSION, RESPAWN_BACK, SCORE } from "../../src/data/balance";
import { BARS, loadCourse } from "./course";
import { BarSync } from "../../src/audio/progression";
import { PlatformerBody, type PlatformerInput } from "../../src/actors/platformer";
import { failLineAt, ScoreKeeper } from "../../src/game/scoring";
import { ALL_RUNS, type StageDef } from "../../src/game/stages";
import { metersPerBeat, TilePlatforms, type ScoreTile, type TileColor } from "../../src/world/scoreTiles";
import { MAPS } from "../../src/world/maps";

const DT = 1 / 60;

export interface PlayResult {
  stage: string;
  tiles: number;
  cleared: boolean;
  time: number;
  x: number;
  falls: number;
  landed: number;
  misses: number;
  perfects: number;
  /** 밟은 순간 곡보다 평균 몇 박 앞섰는지(0에 가까울수록 밟는 음이 곡과 맞음) */
  lead: number;
  /** 위의 절댓값 평균(박) */
  leadAbs: number;
  /** 플레이어 위치와 곡 위치의 평균 차이(박) */
  posLag: number;
  score: number;
  failLine: number;
  minMargin: number;
  failedAt: number | null;
  heldBars: number;
  stuckAt: number | null;
  bounce: number;
  dash: number;
  wall: number;
  pillars: number;
}

/** 타일 가운데로 몸을 맞추는 조작 */
const steer = (x: number, s: ScoreTile) => {
  const c = s.x0 + s.len / 2;
  return Math.abs(c - x) < 0.15 ? 0 : Math.sign(c - x);
};

type Policy = (b: PlatformerBody, i: number) => PlatformerInput;
interface Plan { s: ScoreTile; policy: Policy; i: number; max: number }

/** 뛰어서(jumpNow) 또는 공중에서 타일 쪽으로 몸을 맞춘다. dashAt프레임에 대시 */
const leapPolicy = (s: ScoreTile, jumpNow: boolean, dashAt: number | null): Policy => (b, i) => ({
  move: steer(b.x, s) || (dashAt !== null && i <= dashAt ? Math.sign(s.x0 + s.len / 2 - b.x) : 0),
  jumpHeld: true,
  jumpPressed: jumpNow && i === 0,
  dashPressed: dashAt !== null && i === dashAt,
});

/** 파랑 기둥 오르기: 기둥 쪽을 누르며 뛰고, 벽에 붙어 미끄러지면 벽 점프를 되풀이하다가 윗면보다 높아지면 올라선다 */
const climbPolicy = (s: ScoreTile): Policy => (b, i) => {
  if (b.y > s.y + 1.1) return { move: steer(b.x, s), jumpHeld: true, jumpPressed: false };
  return { move: Math.sign(s.x0 + 0.5 - b.x), jumpHeld: true, jumpPressed: i === 0 || (b.wallSide !== 0 && b.vy <= 0) };
};

/** 기둥은 윗면에 올라서야, 나머지는 닿기만 하면(착지·튕김) 성공 */
const reached = (b: PlatformerBody, s: ScoreTile) => (s.pillar ? b.standingOn?.id === s.id : b.hitTile?.id === s.id);

/**
 * 조작(policy)대로 하면 타일 s에 닿는지 몸을 복사해 미리 돌려 본다.
 * 마디 경계(barLeft초 뒤)를 넘으면 활성 색이 next로 바뀐다고 보고 판정한다(사람이 깜빡임 예고를 보고 미리 뛰는 것).
 */
function trial(body: PlatformerBody, s: ScoreTile, policy: Policy, max: number, platforms: TilePlatforms, now: TileColor, next: TileColor, barLeft: number): boolean {
  const b = Object.assign(Object.create(Object.getPrototypeOf(body)), body) as PlatformerBody;
  let ok = false;
  for (let i = 0; i < max; i++) {
    platforms.active = i * DT < barLeft ? now : next;
    b.update(DT, policy(b, i));
    if (reached(b, s)) { ok = true; break; }
    if ((b.justLanded && i > 0) || (b.hitTile && b.hitTile.id !== s.id && !b.hitTile.pillar)) break;
    if (b.y < s.y - s.pillar - 3) break;
  }
  platforms.active = now;
  return ok;
}

/** 타일 s로 가는 조작 후보(가벼운 것부터): 뛰기 / 공중 조향, 대시를 섞은 것, 기둥 오르기 */
function candidates(body: PlatformerBody, s: ScoreTile): [Policy, number][] {
  const out: [Policy, number][] = [];
  const jump = body.grounded;
  out.push([leapPolicy(s, jump, null), 90]);
  if (body.dashCharge > 0) for (const k of jump ? [10, 18, 26] : [0, 8, 16]) out.push([leapPolicy(s, jump, k), 90]);
  if (s.pillar && jump) out.push([climbPolicy(s), 240]);
  return out;
}

function findPlan(body: PlatformerBody, s: ScoreTile, platforms: TilePlatforms, now: TileColor, next: TileColor, barLeft: number): Plan | null {
  for (const [policy, max] of candidates(body, s)) if (trial(body, s, policy, max, platforms, now, next, barLeft)) return { s, policy, i: 0, max };
  return null;
}

export async function playStage(stage: StageDef, weights: Record<TileColor, number> = COLOR_RULE.weights, timeLimit = 240): Promise<PlayResult> {
  const MAP = MAPS[stage.map];
  const mpb = metersPerBeat(stage.song);
  const { grid, startX, goalX, schedule, tiles } = await loadCourse(stage, weights);
  const platforms = new TilePlatforms(tiles);
  platforms.mechanics = new Set(stage.moves);
  const body = new PlatformerBody(MAP.spawn[0], MAP.spawn[1], grid, platforms);
  const keeper = new ScoreKeeper(SCORE);
  const F = { ...FAIL_LINE, rate: FAIL_LINE.rate * stage.failScale, accel: FAIL_LINE.accel * stage.failScale };
  const B = PROGRESSION.beatsPerBar;
  const baseSpb = 60 / stage.song.bpm;

  // 음악: 마디 경계마다 플레이어 위치로 진행/대기/기어를 정한다(Conductor와 같은 규칙, 출력 지연 없음)
  let slot = { time: 0, spb: baseSpb, songBar: 0, hold: false };
  const sync = new BarSync();
  let heldBars = 0;
  const playerBeat = () => (body.x - startX) / mpb;
  const newBar = (t: number) => {
    const d = sync.decide(playerBeat(), t, t, baseSpb);
    if (d.hold) heldBars++;
    slot = { time: t, spb: baseSpb / d.gear, songBar: d.songBar, hold: d.hold };
  };
  newBar(0);

  const scored = new Set<number>();
  let nextToResolve = 0;
  let falls = 0, landed = 0, jumpHold = 0, minMargin = Infinity, failedAt: number | null = null;
  let lastProgressX = body.x, lastProgressT = 0, stuckAt: number | null = null;
  let plan: Plan | null = null;
  let frame = 0;
  let posLag = 0, posN = 0; // 플레이어 위치와 곡 위치의 차이(박), 매 프레임
  const lead: number[] = []; // 밟은 타일의 악보 박 − 밟은 순간 곡의 박(+면 플레이어가 곡보다 앞섬)
  let lastSafeX = MAP.spawn[0];
  const moves = { bounce: 0, dash: 0, wall: 0 };
  let lastGround = body.x, lastOn = "";
  let airTarget: number | null = null;
  let t = 0;
  for (; t < timeLimit && body.x < goalX; t += DT) {
    if (t >= slot.time + B * slot.spb) newBar(slot.time + B * slot.spb);
    const active = schedule[slot.songBar % BARS];
    platforms.active = active;

    // 봇: 음악 위치(+2.5m)까지만 달린다. 앞 6m 안의 지금 색 타일에 "지금 뛰면 내려앉는지" 물리를 복사해 미리 돌려 보고,
    // 되면 그 타일 가운데로 몸을 맞추며 뛴다(계획). 아니면 걷고, 벽·구덩이 앞에서는 그냥 뛴다.
    const musicBeat = slot.hold ? (slot.songBar + 1) * B : slot.songBar * B + (t - slot.time) / slot.spb;
    const targetX = startX + musicBeat * mpb + 2.5;
    if (t > 3) { posLag += Math.abs(playerBeat() - musicBeat); posN++; }
    let move = !body.grounded || body.x < targetX ? 1 : 0; // 공중에서는 멈추지 않는다
    let jump = false;
    let input: PlatformerInput | null = null;
    if (!plan && (body.grounded || frame % 4 === 0)) {
      const barLeft = slot.time + B * slot.spb - t;
      const upcoming = schedule[sync.peek(playerBeat()) % BARS];
      for (const s of tiles) {
        if ((s.color !== active && s.color !== upcoming) || s.x0 + s.len < body.x - 0.3 || s.x0 > body.x + 6) continue;
        if (scored.has(s.id) && !(s.pillar && s.x0 > body.x)) continue; // 붙어서 점수만 받은 기둥은 아직 넘어야 한다
        plan = findPlan(body, s, platforms, active, upcoming, barLeft);
        if (plan) break;
      }
      if (!plan && body.grounded && move) {
        const fx = Math.floor(body.x + PLAYER.width / 2 + 0.5);
        const wall = grid.overlaps(fx, body.y + 0.05, fx + 1, body.y + PLAYER.height); // 머리 높이의 공중 블록도 벽
        const ex = Math.floor(body.x + PLAYER.width / 2 + 0.12); // 구덩이는 가장자리에 붙어서 뛴다
        const pit = grid.groundTop(ex) === null || (grid.groundTop(ex) ?? 0) < body.y - 2;
        jump = wall || pit;
        if (pit) {
          // 건너편 첫 발판(지면이 다시 나오는 구간)의 가운데를 공중 목표로 삼는다
          let a = ex;
          while (a < ex + 6 && (grid.groundTop(a) === null || (grid.groundTop(a) ?? 0) < body.y - 2)) a++;
          let b = a;
          while (b < a + 4 && grid.groundTop(b) !== null && (grid.groundTop(b) ?? 0) >= body.y - 2) b++;
          airTarget = (a + b) / 2;
        }
      }
    }
    if (plan) {
      input = plan.policy(body, plan.i++);
      airTarget = null;
    } else if (airTarget !== null) {
      if (body.grounded && !jump) airTarget = null;
      else move = Math.abs(airTarget - body.x) < 0.15 ? 0 : Math.sign(airTarget - body.x);
    }
    if (jump) jumpHold = 0.3;
    body.update(DT, input ?? { move, jumpHeld: jumpHold > 0, jumpPressed: jump });
    jumpHold -= DT;
    frame++;
    if (body.justBounced) moves.bounce++;
    if (body.justDashed) moves.dash++;
    if (body.justWallJumped) moves.wall++;
    if (plan && (reached(body, plan.s) || plan.i >= plan.max || (body.justLanded && body.standingOn?.id !== plan.s.id))) plan = null;

    if (body.grounded && !body.standingOn) lastSafeX = body.x;
    if (body.justLanded) { lastGround = body.x; lastOn = body.standingOn ? `타일 x${body.standingOn.x0}+${body.standingOn.len} y${body.standingOn.y}` : `지면 y${body.y}`; }
    if (body.hitTile && !scored.has(body.hitTile.id)) {
      const s = body.hitTile;
      scored.add(s.id);
      const step = slot.spb / SCORE.perfectGridPerBeat;
      const k = (t - slot.time) / step;
      keeper.land(s.color, Math.min(k - Math.floor(k), Math.ceil(k) - k) * step);
      landed++;
      const songBeat = slot.hold ? (slot.songBar + 1) * B : slot.songBar * B + Math.min(B, (t - slot.time) / slot.spb);
      lead.push(s.beat - songBeat);
    }
    if (body.y < MAP.side.kill_y) {
      if (process.env.DBG) console.log(`  떨어진 곳 x=${body.x.toFixed(1)}, 마지막 착지 x=${lastGround.toFixed(1)} (${lastOn})`);
      const pit = MAP.side.pits.find(([a, b]) => body.x >= a - 1 && body.x <= b + 1);
      const rx = pit ? pit[0] - RESPAWN_BACK : lastSafeX; // 게임과 같은 규칙
      body.teleport(rx, grid.groundTop(Math.floor(rx)) ?? MAP.spawn[1]);
      falls++;
      keeper.breakCombo();
      if (process.env.DBG) console.log(`추락 ${stage.id} t=${t.toFixed(1)} x=${body.x.toFixed(1)} → ${rx}`);
    }
    const back = body.x - PLAYER.width / 2;
    while (nextToResolve < tiles.length && tiles[nextToResolve].x0 + tiles[nextToResolve].len < back) {
      const s = tiles[nextToResolve++];
      if (!scored.has(s.id) && s.color === active) {
        keeper.breakCombo();
        if (process.env.DBG) console.log(`놓침 ${stage.id} t=${t.toFixed(1)} 타일 x${s.x0}+${s.len} y${s.y} (지면 ${grid.groundTop(s.x0)}) 마디 ${Math.floor(s.beat / B)} 곡마디 ${slot.songBar} 몸 y${body.y.toFixed(1)}`);
      }
    }
    const line = failLineAt(t, F);
    if (t > F.graceSec) minMargin = Math.min(minMargin, keeper.score - line);
    if (failedAt === null && keeper.score < line) failedAt = +t.toFixed(1);
    // 5초 동안 1m도 못 나아가면 막힌 것
    if (body.x > lastProgressX + 1) { lastProgressX = body.x; lastProgressT = t; }
    else if (t - lastProgressT > 5 && stuckAt === null) stuckAt = +body.x.toFixed(1);
  }
  return {
    stage: stage.id, tiles: tiles.length, cleared: body.x >= goalX, time: +t.toFixed(1), x: +body.x.toFixed(1), falls, landed,
    misses: keeper.breaks - falls, perfects: keeper.perfects, score: keeper.score, failLine: Math.round(failLineAt(t, F)),
    minMargin: Math.round(minMargin), failedAt, heldBars, stuckAt,
    lead: +(lead.reduce((a, b) => a + b, 0) / Math.max(1, lead.length)).toFixed(1),
    posLag: +(posLag / Math.max(1, posN)).toFixed(2),
    leadAbs: +(lead.reduce((a, b) => a + Math.abs(b), 0) / Math.max(1, lead.length)).toFixed(1),
    bounce: moves.bounce, dash: moves.dash, wall: moves.wall, pillars: tiles.filter((x) => x.pillar).length,
  };
}

/**
 * 닿을 수 없는 타일 찾기: 그 마디의 활성 색 타일마다, 앞 6m 안의 지면이나 다른 타일 위(0.25m 간격) 어디서든
 * 뛰어서 그 타일에 내려앉을 수 있는지 실제 물리로 시험한다. 한 곳도 없으면 '닿을 수 없음'.
 */
export async function unreachableTiles(stage: StageDef): Promise<ScoreTile[]> {
  const { grid, tiles, schedule } = await loadCourse(stage);
  const platforms = new TilePlatforms(tiles);
  platforms.mechanics = new Set(stage.moves);
  const out: ScoreTile[] = [];
  for (const target of tiles) {
    if (target.color !== schedule[Math.floor(target.beat / PROGRESSION.beatsPerBar) % BARS]) continue;
    platforms.active = target.color;
    const starts: [number, number][] = [];
    for (let x = target.x0 - 6; x <= target.x0 + target.len; x += 0.25) {
      const g = grid.groundTop(Math.floor(x));
      if (g !== null) starts.push([x, g]);
      for (const t of tiles) if (t !== target && x >= t.x0 && x <= t.x0 + t.len) starts.push([x, t.y + 1]);
    }
    const ok = starts.some(([x, y]) => {
      if (grid.overlaps(x - PLAYER.width / 2, y + 0.01, x + PLAYER.width / 2, y + PLAYER.height)) return false; // 벽 속
      const b = new PlatformerBody(x, y, grid, platforms);
      b.update(DT, { move: 0, jumpHeld: false, jumpPressed: false }); // 땅에 붙인다
      return candidates(b, target).some(([policy, max]) => trial(b, target, policy, max, platforms, target.color, target.color, Infinity));
    });
    if (!ok) out.push(target);
  }
  return out;
}

const results = [];
for (const s of ALL_RUNS) results.push({ ...(await playStage(s)), unreachable: (await unreachableTiles(s)).map((t) => `x${t.x0}y${t.y}`).join(" ") || "-" });
console.table(results);
// 본 스테이지는 봇이 실패선 위로 끝까지 가야 한다. 앙코르는 거의 실수 없이 해야 깨는 판이라(시뮬레이터: 실수 0~1번이면 92~100% 통과)
// 봇이 골까지 가고 닿을 수 없는 타일이 없으면 통과로 본다(실패선 여유는 표에 참고로 남김).
// 새로 배우는 동작은 그 스테이지에서 실제로 쓰여야 한다(빨강 튕김 / 노랑 대시 / 파랑 벽 점프)
const usedMove = (r: PlayResult) => {
  const learn = ALL_RUNS.find((x) => x.id === r.stage)!.moves.at(-1);
  return !learn || (learn === "red" ? r.bounce : learn === "yellow" ? r.dash : r.wall) > 0;
};
const bad = results.filter((r) => !r.cleared || r.unreachable !== "-" || !usedMove(r) || (r.failedAt !== null && !r.stage.endsWith("-encore")));
console.log(bad.length ? `✗ 통과 못 하거나 닿을 수 없는 타일이 있는 판: ${bad.map((r) => r.stage).join(", ")}` : "✓ 본 스테이지는 봇이 실패선 위로 통과, 앙코르 포함 모든 판 끝까지 감, 닿을 수 없는 활성 색 타일 없음, 스테이지마다 새 동작(튕김·대시·벽 점프)을 씀");
process.exitCode = bad.length ? 1 : 0;
