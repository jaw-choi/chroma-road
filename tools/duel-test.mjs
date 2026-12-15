import { Duel, LENGTH, limits } from "../src/game/duel.ts";
import assert from "node:assert/strict";
const idle = { move: 0, hit: false, skill: false, dash: false, jump: false };
function fight(hero, round, prev, seed, plan) {
  const d = new Duel(hero, round, prev, seed);
  while (!d.done) {
    const [enemy, player] = d.fighters,
      dx = enemy.f.x - player.f.x,
      dist = Math.abs(dx);
    const dir = Math.sign(dx),
      reach = hero ? 4 + (plan % 4) : 1.25;
    const incoming = d.shots.some(
      (b) =>
        !b.owner &&
        Math.abs(player.f.x - b.x) < 1.15 &&
        b.dir * (player.f.x - b.x) > 0,
    );
    const threat = incoming || (enemy.pending === 6 && dist < 3.5);
    const parry = plan % 3 !== 1 && threat && player.parryCD <= 0;
    const jump = !parry && threat && plan % 2 === 0;
    d.step({
      move: dist > reach ? dir : hero && dist < 3 ? -dir : 0,
      hit: true,
      skill: dist < 3.5 && plan % 5 !== 4,
      parry,
      jump,
      dash: !parry && !jump && threat && plan % 4 === 1,
    });
  }
  return d;
}
const first = fight(0, 0, undefined, 1, 0);
assert.ok(first.won);
const tape = first.record();
const run = (seed, move) => {
  const d = new Duel(0, 1, tape, seed);
  assert.equal(d.start, first.opponentStart);
  assert.equal(d.opponentStart, first.start);
  while (!d.done) d.step({ ...idle, move });
  return d;
};
const loss = run(1, 0);
assert.equal(loss.hp, 0);
assert.throws(() => loss.record());
const path = (d) => d.history.slice(0, 220).map((m) => m.units[0].x);
assert.deepEqual(path(loss), path(run(1, 0)));
assert.notDeepEqual(path(loss), path(run(1, -1)));
assert.notDeepEqual(path(loss), path(run(993, 0)));
const guard = new Duel(0, 0);
for (let t = 0; t < 192; t++) guard.step({ ...idle, parry: t === 119 });
assert.equal(guard.hp, limits[0]);
assert.equal(guard.parries, 1);
assert.ok(guard.enemyHP < guard.maxEnemy);
assert.ok(
  guard.history.some((m) => m.shots.some((b) => b.reflected && b.owner === 1)),
);
const early = new Duel(0, 0);
for (let t = 0; t < 142; t++) early.step({ ...idle, parry: t === 80 });
assert.ok(early.hp < limits[0] && early.frames.at(-1).x < early.start);
const close = new Duel(0, 0);
close.fighters[1].f.x = 3.4;
for (let i = 0; i < 65; i++) close.step({ ...idle, parry: i === 35 });
assert.equal(close.parries, 1);
assert.ok(close.fighters[0].stun > 0);
assert.equal(close.hp, limits[0]);
assert.ok(close.fighters[0].f.x > close.opponentStart);
assert.deepEqual(
  close.history[0].units.map((f) => f.x),
  [4.8, 3.4],
);
assert.equal(LENGTH, 36 * 60);
let prev,
  attempts = 0,
  parries = 0,
  seconds = 0;
for (let r = 0; r < 30; r++) {
  let d;
  for (let plan = 0; plan < 24; plan++) {
    d = fight((r + Math.floor(plan / 12)) % 2, r, prev, 91 + r, plan);
    attempts++;
    if (d.won) break;
  }
  assert.ok(d.won, "unbeaten round " + r);
  prev = d.record();
  parries += d.parries;
  seconds += d.t / 60;
}
console.log(
  "PASS 30 wins, attempts",
  attempts,
  "parries",
  parries,
  "combat seconds",
  Math.round(seconds),
);
console.log(
  "PASS adaptive paths, varied decisions, replay snapshots, melee stun, projectile return, early parry and knockback",
);
