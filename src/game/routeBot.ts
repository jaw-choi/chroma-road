// 플레이 봇: 실제 맵 충돌·물리·음악 진행 규칙·점수 계산으로 스테이지를 처음부터 끝까지 달려 본다.
// Node 검사(tools/sim/playthrough.ts)와 게임(별 경로 만들기)이 같이 쓴다. 브라우저에서도 돌아야 하므로 Node 전용 기능은 쓰지 않는다.
import { BarSync } from "../audio/progression";
import { PlatformerBody, type PlatformerInput } from "../actors/platformer";
import { FAIL_LINE, PLAYER, PROGRESSION, RESPAWN_BACK, SCORE, STAR } from "../data/balance";
import { failLineAt, ScoreKeeper } from "./scoring";
import type { StageDef } from "./stages";
import { alsoColor, metersPerBeat, TilePlatforms, type ScoreTile, type TileColor } from "../world/scoreTiles";
import { MAPS } from "../world/maps";
import type { LaneGrid } from "../world/voxel";

// 자세한 기록은 Node에서 DBG=1일 때만
const DBG = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.DBG;

/** 봇이 달릴 코스(게임과 같은 코드로 만든 것) */
export interface Course {
  grid: LaneGrid;
  tiles: ScoreTile[];
  schedule: TileColor[];
  startX: number;
  goalX: number;
}

/** 경로 안내 별: 봇이 지나간 자리(몸 가운데)와 그때 곡의 박 */
export interface Star {
  x: number;
  y: number;
  beat: number;
}

export const DT = 1 / 60;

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

/** 시험 동안의 색 변화: 지금 색 now, 이전 색 prev, barLeft초 뒤 next로 바뀜. beatIn = 지금 마디에서 지난 박, spb = 1박(초) */
export interface ColorTiming { now: TileColor; next: TileColor; prev: TileColor; barLeft: number; beatIn: number; spb: number }

/** 시각 tt초 뒤의 활성 색과 여유 색을 platforms에 넣는다(게임과 같은 마디 경계 여유) */
function applyColors(platforms: TilePlatforms, c: ColorTiming, tt: number) {
  if (tt < c.barLeft) {
    platforms.active = c.now;
    platforms.prev = c.prev;
    platforms.also = alsoColor(c.beatIn + tt / c.spb, c.now, c.next, c.prev);
  } else {
    platforms.active = c.next;
    platforms.prev = c.now;
    platforms.also = alsoColor((tt - c.barLeft) / c.spb, c.next, c.next, c.now);
  }
}

/**
 * 조작(policy)대로 하면 타일 s에 닿는지 몸을 복사해 미리 돌려 본다.
 * 마디 경계(barLeft초 뒤)를 넘으면 활성 색이 next로 바뀐다고 보고 판정한다(사람이 깜빡임 예고를 보고 미리 뛰는 것).
 */
export function trial(body: PlatformerBody, s: ScoreTile, policy: Policy, max: number, platforms: TilePlatforms, c: ColorTiming): boolean {
  const b = Object.assign(Object.create(Object.getPrototypeOf(body)), body) as PlatformerBody;
  const [a0, s0, p0] = [platforms.active, platforms.also, platforms.prev];
  let ok = false;
  for (let i = 0; i < max; i++) {
    applyColors(platforms, c, i * DT);
    b.update(DT, policy(b, i));
    if (reached(b, s)) { ok = true; break; }
    if ((b.justLanded && i > 0) || (b.hitTile && b.hitTile.id !== s.id && !b.hitTile.pillar)) break;
    if (b.y < s.y - s.pillar - 3) break;
  }
  [platforms.active, platforms.also, platforms.prev] = [a0, s0, p0];
  return ok;
}

/** 타일 s로 가는 조작 후보(가벼운 것부터): 뛰기 / 공중 조향, 대시를 섞은 것, 기둥 오르기 */
export function candidates(body: PlatformerBody, s: ScoreTile): [Policy, number][] {
  const out: [Policy, number][] = [];
  const jump = body.grounded;
  out.push([leapPolicy(s, jump, null), 90]);
  if (body.dashCharge > 0) for (const k of jump ? [10, 18, 26] : [0, 8, 16]) out.push([leapPolicy(s, jump, k), 90]);
  if (s.pillar && jump) out.push([climbPolicy(s), 240]);
  return out;
}

function findPlan(body: PlatformerBody, s: ScoreTile, platforms: TilePlatforms, c: ColorTiming): Plan | null {
  for (const [policy, max] of candidates(body, s)) if (trial(body, s, policy, max, platforms, c)) return { s, policy, i: 0, max };
  return null;
}

export function playStage(stage: StageDef, course: Course, timeLimit = 240): { result: PlayResult; stars: Star[]; missed: ScoreTile[] } {
  const MAP = MAPS[stage.map];
  const mpb = metersPerBeat(stage.song);
  const { grid, startX, goalX, schedule, tiles } = course;
  const BARS = schedule.length;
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
  const stars: Star[] = [];
  let nextStarBeat = 0, landStars = 0; // 다음 별을 놓을 박, 마지막으로 땅을 디뎠을 때의 별 수(떨어지면 그 뒤 별은 버린다)
  let prevActive = schedule[0];
  // 반드시 밟아야 하는 타일: 그 마디의 활성 색(완주 루트). 봇은 이것을 순서대로 노린다
  const required = tiles.filter((s) => s.color === schedule[Math.floor(s.beat / B) % BARS]).sort((a, b) => a.beat - b.beat);
  const missed: ScoreTile[] = [];
  let t = 0;
  for (; t < timeLimit && body.x < goalX; t += DT) {
    if (t >= slot.time + B * slot.spb) {
      const was = schedule[slot.songBar % BARS];
      newBar(slot.time + B * slot.spb);
      if (schedule[slot.songBar % BARS] !== was) prevActive = was;
    }
    const active = schedule[slot.songBar % BARS];
    const beatIn = slot.hold ? 0 : (t - slot.time) / slot.spb;
    const upcoming = schedule[sync.peek(playerBeat()) % BARS];
    platforms.active = active;
    platforms.also = alsoColor(beatIn, active, upcoming, prevActive);
    platforms.prev = prevActive;

    // 봇: 음악 위치(+2.5m)까지만 달린다. 앞 6m 안의 지금 색 타일에 "지금 뛰면 내려앉는지" 물리를 복사해 미리 돌려 보고,
    // 되면 그 타일 가운데로 몸을 맞추며 뛴다(계획). 아니면 걷고, 벽·구덩이 앞에서는 그냥 뛴다.
    const musicBeat = slot.hold ? (slot.songBar + 1) * B : slot.songBar * B + (t - slot.time) / slot.spb;
    const targetX = startX + musicBeat * mpb + 1.5;
    if (t > 3) { posLag += Math.abs(playerBeat() - musicBeat); posN++; }
    let move = !body.grounded || body.x < targetX ? 1 : 0; // 공중에서는 멈추지 않는다
    let jump = false;
    let input: PlatformerInput | null = null;
    if (!plan && (body.grounded || frame % 4 === 0)) {
      const c: ColorTiming = { now: active, next: upcoming, prev: prevActive, barLeft: slot.time + B * slot.spb - t, beatIn, spb: slot.spb };
      // 다음 필수 타일을 먼저 노리고, 안 되면 그 앞의 밟히는 타일을 디딤돌로
      const goal = required.find((s) => !scored.has(s.id) && s.x0 + s.len >= body.x - 0.3);
      const pool = goal ? [goal, ...tiles.filter((s) => s !== goal)] : tiles;
      for (const s of pool) {
        if ((s.color !== active && s.color !== upcoming && !s.pillar) || s.x0 + s.len < body.x - 0.3 || s.x0 > body.x + 6) continue; // 굴뚝 벽은 색이 꺼져도 지형이라 넘어야 한다
        if (scored.has(s.id) && !(s.pillar && s.x0 > body.x)) continue; // 붙어서 점수만 받은 기둥은 아직 넘어야 한다
        plan = findPlan(body, s, platforms, c);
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

    // 별: 곡이 STAR.everyBeats박 지날 때마다 봇 자리에 하나(대기 루프 중이거나 앞 별과 너무 가까우면 건너뜀)
    if (musicBeat >= nextStarBeat) {
      nextStarBeat = (Math.floor(musicBeat / STAR.everyBeats) + 1) * STAR.everyBeats;
      const last = stars.at(-1);
      const p = { x: +body.x.toFixed(2), y: +(body.y + STAR.height).toFixed(2), beat: +musicBeat.toFixed(2) };
      if (!slot.hold && p.x > startX && (!last || Math.hypot(p.x - last.x, p.y - last.y) >= STAR.minGap)) stars.push(p);
    }
    if (body.grounded) landStars = stars.length;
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
      if (DBG) {
        const g = required.find((r) => !scored.has(r.id) && r.x0 + r.len >= lastGround - 0.3);
        console.log(`  떨어진 곳 x=${body.x.toFixed(1)}, 마지막 착지 x=${lastGround.toFixed(1)} (${lastOn}), 지금 색 ${active}, 곡마디 ${slot.songBar}, 다음 필수 ${g ? `x${g.x0} y${g.y} ${g.color} 마디 ${Math.floor(g.beat / B)}` : "-"}`);
      }
      const pit = MAP.side.pits.find(([a, b]) => body.x >= a - 1 && body.x <= b + 1);
      const rx = pit ? pit[0] - RESPAWN_BACK : lastSafeX; // 게임과 같은 규칙
      body.teleport(rx, grid.groundTop(Math.floor(rx)) ?? MAP.spawn[1]);
      falls++;
      keeper.breakCombo();
      stars.length = landStars;
      // 완주 루트 보정용: 떨어질 때 노리던 필수 타일도 '이어서 못 밟은 타일'로 본다
      const g = required.find((r) => !scored.has(r.id) && r.x0 + r.len >= lastGround - 0.3);
      if (g && !missed.includes(g)) missed.push(g);
      if (DBG) console.log(`추락 ${stage.id} t=${t.toFixed(1)} x=${body.x.toFixed(1)} → ${rx}`);
    }
    const back = body.x - PLAYER.width / 2;
    while (nextToResolve < tiles.length && tiles[nextToResolve].x0 + tiles[nextToResolve].len < back) {
      const s = tiles[nextToResolve++];
      if (!scored.has(s.id) && s.color === schedule[Math.floor(s.beat / B) % BARS] && !missed.includes(s)) {
        missed.push(s);
        if (DBG) console.log(`  필수 놓침 x${s.x0} y${s.y} 마디 ${Math.floor(s.beat / B)} / 곡마디 ${slot.songBar} 박 ${beatIn.toFixed(2)} 지금 색 ${active} 몸 x${body.x.toFixed(1)} y${body.y.toFixed(1)} 계획 ${plan ? `x${plan.s.x0}` : "-"}`);
      }
      if (!scored.has(s.id) && s.color === schedule[Math.floor(s.beat / B) % BARS] && platforms.lit(s)) {
        keeper.breakCombo();
        if (DBG) console.log(`놓침 ${stage.id} t=${t.toFixed(1)} 타일 x${s.x0}+${s.len} y${s.y} (지면 ${grid.groundTop(s.x0)}) 마디 ${Math.floor(s.beat / B)} 곡마디 ${slot.songBar} 몸 y${body.y.toFixed(1)}`);
      }
    }
    const line = failLineAt(t, F);
    if (t > F.graceSec) minMargin = Math.min(minMargin, keeper.score - line);
    if (failedAt === null && keeper.score < line) failedAt = +t.toFixed(1);
    // 5초 동안 1m도 못 나아가면 막힌 것
    if (body.x > lastProgressX + 1) { lastProgressX = body.x; lastProgressT = t; }
    else if (t - lastProgressT > 5 && stuckAt === null) stuckAt = +body.x.toFixed(1);
  }
  const result = {
    stage: stage.id, tiles: tiles.length, cleared: body.x >= goalX, time: +t.toFixed(1), x: +body.x.toFixed(1), falls, landed,
    misses: keeper.breaks - falls, perfects: keeper.perfects, score: keeper.score, failLine: Math.round(failLineAt(t, F)),
    minMargin: Math.round(minMargin), failedAt, heldBars, stuckAt,
    lead: +(lead.reduce((a, b) => a + b, 0) / Math.max(1, lead.length)).toFixed(1),
    posLag: +(posLag / Math.max(1, posN)).toFixed(2),
    leadAbs: +(lead.reduce((a, b) => a + Math.abs(b), 0) / Math.max(1, lead.length)).toFixed(1),
    bounce: moves.bounce, dash: moves.dash, wall: moves.wall, pillars: tiles.filter((x) => x.pillar).length,
  };
  return { result, stars, missed };
}

/**
 * 완주 루트 보장: 봇이 필수 타일(그 마디의 활성 색)을 순서대로 밟아 보고, 이어서 밟을 수 없던 타일은 그 마디의 다른 색으로 바꿔
 * 필수에서 뺀다(그 마디에 필수 타일이 하나는 남게). 놓침이 없어질 때까지 되풀이한다.
 * 끝나면 "잘하는 플레이어가 놓치지 않고 한 번에 가는 루트"가 존재하고, 그 루트가 별 경로가 된다. tiles를 직접 고친다.
 */
export function fixRoute(stage: StageDef, course: Course, maxRounds = 6) {
  const B = PROGRESSION.beatsPerBar;
  const barColor = (s: ScoreTile) => course.schedule[Math.floor(s.beat / B) % course.schedule.length];
  let recolored = 0;
  const tried = new Set<number>(); // 대신 필수로 만들어 본 타일
  let run = playStage(stage, course);
  for (let round = 0; round < maxRounds && run.missed.length; round++) {
    let changed = false;
    for (const s of run.missed) {
      const bar = Math.floor(s.beat / B);
      const others = course.tiles.filter((t) => t !== s && Math.floor(t.beat / B) === bar && t.color === barColor(t));
      if (s.pillar) {
        if (DBG) console.log(`  루트 보정 못 함 ${stage.id} x${s.x0} y${s.y} 마디 ${bar} 굴뚝 벽`);
        continue;
      }
      if (!others.length) {
        // 그 마디의 마지막 필수 타일이면, 같은 마디에서 가장 낮은(지면에 가까운) 다른 타일을 대신 필수로 만든다
        const alt = course.tiles
          .filter((t) => t !== s && !t.pillar && Math.floor(t.beat / B) === bar && !tried.has(t.id))
          .sort((a, b) => a.y - (course.grid.groundTop(a.x0) ?? a.y) - (b.y - (course.grid.groundTop(b.x0) ?? b.y)))[0];
        if (!alt) {
          if (DBG) console.log(`  루트 보정 못 함 ${stage.id} x${s.x0} y${s.y} 마디 ${bar} 대신할 타일 없음`);
          continue;
        }
        alt.color = barColor(s);
        tried.add(alt.id);
      }
      s.color = (["red", "yellow", "blue"] as TileColor[]).find((c) => c !== barColor(s) && c !== "blue")!;
      recolored++;
      changed = true;
    }
    if (!changed) break;
    run = playStage(stage, course);
  }
  return { ...run, recolored };
}
