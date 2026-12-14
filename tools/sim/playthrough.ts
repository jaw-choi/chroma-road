// 플레이 봇(Node): 실제 맵 충돌·물리·음악 진행 규칙·점수 계산으로 스테이지를 처음부터 끝까지 달려 본다.
// 목적: "음악에 맞춰 가는 플레이어가 끝까지 갈 수 있는가"(레벨 통과 가능성)와 그때의 점수·실패선 여유를 잰다.
// 봇 본체는 src/game/routeBot.ts(게임이 별 경로를 만들 때도 쓴다). 실행: npm run play
import { PLAYER, PROGRESSION } from "../../src/data/balance";
import { BARS, loadCourse } from "./course";
import { PlatformerBody } from "../../src/actors/platformer";
import { ALL_RUNS, type StageDef } from "../../src/game/stages";
import { candidates, DT, playStage, trial, type PlayResult } from "../../src/game/routeBot";
import { TilePlatforms, type ScoreTile } from "../../src/world/scoreTiles";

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
      const c = { now: target.color, next: target.color, prev: target.color, barLeft: Infinity, beatIn: 1, spb: 1 };
      return candidates(b, target).some(([policy, max]) => trial(b, target, policy, max, platforms, c));
    });
    if (!ok) out.push(target);
  }
  return out;
}

const results = [];
for (const s of ALL_RUNS) {
  const t0 = performance.now();
  const course = await loadCourse(s);
  const { result, stars, missed } = playStage(s, course);
  if (missed.length) console.error(`필수 놓침 ${s.id}: ${missed.map((m) => `x${m.x0} y${m.y} ${m.color}${m.pillar ? " 벽" : ""}`).join(", ")}`);
  results.push({ ...result, stars: stars.length, recolored: course.recolored, missedReq: missed.length, ms: Math.round(performance.now() - t0), unreachable: (await unreachableTiles(s)).map((t) => `x${t.x0}y${t.y}`).join(" ") || "-" });
}
console.table(results);
// 본 스테이지는 봇이 실패선 위로 끝까지 가야 한다. 앙코르는 거의 실수 없이 해야 깨는 판이라(시뮬레이터: 실수 0~1번이면 92~100% 통과)
// 봇이 골까지 가고 닿을 수 없는 타일이 없으면 통과로 본다(실패선 여유는 표에 참고로 남김).
// 새로 배우는 동작은 그 스테이지에서 실제로 쓰여야 한다(빨강 튕김 / 노랑 대시 / 파랑 벽 점프)
const usedMove = (r: PlayResult) => {
  const learn = ALL_RUNS.find((x) => x.id === r.stage)!.moves.at(-1);
  return !learn || (learn === "red" ? r.bounce : learn === "yellow" ? r.dash : r.wall) > 0;
};
// 완주 루트: 루트 보정 뒤에는 봇이 필수 타일을 하나도 놓치지 않고 떨어지지도 않아야 한다(모든 판)
const bad = results.filter((r) => r.missedReq > 0 || r.falls > 0 || !r.cleared || r.unreachable !== "-" || !usedMove(r) || (r.failedAt !== null && !r.stage.endsWith("-encore")));
console.log(bad.length ? `✗ 통과 못 하거나 닿을 수 없는 타일이 있는 판: ${bad.map((r) => r.stage).join(", ")}` : "✓ 모든 판에 놓침·추락 없는 완주 루트가 있음, 본 스테이지는 봇이 실패선 위로 통과, 앙코르 포함 모든 판 끝까지 감, 닿을 수 없는 활성 색 타일 없음, 스테이지마다 새 동작(튕김·대시·벽 점프)을 씀");
process.exitCode = bad.length ? 1 : 0;
