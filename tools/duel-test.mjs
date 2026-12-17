import {
  createDuel,
  snapshot,
  restore,
  encode,
  parseSave,
} from "../src/game/checkpoint.ts";
import { challenger } from "../src/game/campaign.ts";
import { Duel, LENGTH, limits, ROUNDS, BOSS } from "../src/game/duel.ts";
import assert from "node:assert/strict";
const idle = { move: 0, hit: false, skill: false, dash: false, jump: false };
function fight(hero, round, prev, seed, plan, archive = []) {
  const d = archive.length
    ? createDuel(archive, hero, round % 3, plan, seed)
    : new Duel(hero, round, prev, seed);
  d.commands = [];
  d.initialSeed = seed;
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
    const cmd = {
      move: dist > reach ? dir : hero && dist < 3 ? -dir : 0,
      hit: true,
      time: archive.length > 0 && d.t > 150 && dist < 4,
      skill: dist < 3.5 && plan % 5 !== 4,
      parry,
      jump,
      dash: !parry && !jump && threat && plan % 4 === 1,
    };
    d.commands.push(encode(cmd));
    d.step(cmd);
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
const wins = [];
let prev,
  attempts = 0,
  parries = 0,
  seconds = 0,
  bossSeconds = 0;
for (let r = 0; r < ROUNDS; r++) {
  let d;
  for (let plan = 0; plan < 24; plan++) {
    d = fight(
      (r + Math.floor(plan / 12)) % 2,
      r,
      prev,
      91 + r + Math.floor(plan / 6),
      plan,
      wins,
    );
    d.losses = plan;
    attempts++;
    if (process.env.BOSS_DEBUG && r === ROUNDS - 1) console.log("boss plan", plan, "hp", d.hp, "boss", d.enemyHP, "/", d.maxEnemy, "t", (d.t / 60).toFixed(1), "phase2", d.phaseTwo);
    if (d.won) break;
  }
  assert.ok(d.won, "unbeaten round " + r);
  wins.push(d);
  prev = challenger(wins);
  assert.equal(prev.ability, d.ability);
  if (r === ROUNDS - 1) {
    assert.ok(d.boss && d.phaseTwo, "boss reaches its last phase");
    assert.equal(d.maxEnemy > limits[d.enemyHero] * 2, true);
    assert.ok(d.events !== undefined);
    bossSeconds = d.t / 60;
  }
  if (r === 8) assert.ok(d.history.some((m) => m.assist?.hit));
  parries += d.parries;
  seconds += d.t / 60;
}
console.log(
  `PASS ${ROUNDS} wins incl. final boss (${bossSeconds.toFixed(1)}s of ${BOSS.length / 60}s), attempts`,
  attempts,
  "parries",
  parries,
  "combat seconds",
  Math.round(seconds),
);
console.log(
  "PASS adaptive paths, varied decisions, replay snapshots, melee stun, projectile return, early parry and knockback",
);
// Three separate taps, each with its own clip, launch on contact only.
for (const hero of [0, 1]) {
  const d = new Duel(hero, 0);
  d.fighters[1].f.x = 2.9;
  const hits = [];
  for (let t = 0; t < 90; t++) {
    const m = d.step({ ...idle, hit: [0, 6, 11].includes(t) });
    if (m.units[1].hit) hits.push(m.units[1].pose);
    if (m.units[0].down) break;
  }
  assert.deepEqual(
    hits,
    hero
      ? ["witch_cast_a", "witch_cast_b", "witch_holy_blaze"]
      : ["sword_a", "sword_b", "sword_c"],
  );
  assert.equal(d.fighters[0].f.down, 60);
  const hp = d.enemyHP;
  for (let t = 1; t <= 60; t++) {
    const f = d.fighters[0].f;
    d.shots.push({
      owner: 1,
      x: f.x - 0.195,
      y: f.y + 1,
      dir: 1,
      life: 2,
      reflected: false,
      finisher: false,
    });
    const m = d.step(idle);
    assert.equal(m.units[0].down, 60 - t);
    if (t === 17) assert.ok(m.units[0].y > 1.7);
    if (t === 35) assert.equal(m.units[0].y, 0);
    if (t < 60) assert.equal(m.enemyHP, hp);
  }
  assert.ok(d.enemyHP < hp);
}
const whiff = new Duel(0, 0);
for (let i = 0; i < 80; i++)
  whiff.step({ ...idle, hit: [0, 5, 12].includes(i) });
assert.equal(whiff.enemyHP, whiff.maxEnemy);
assert.equal(whiff.fighters[0].f.down, 0);
assert.ok(guard.history.some((m) => m.units[0].stun >= 39));
console.log(
  "PASS three independent taps, both hero finishers, airborne, invulnerability, wake-up on tick 60 and parry recoil",
);
import { analyze, learn } from "../src/game/imitation.ts";
const actions = [0, 20, 43, 100, 120, 143].map((tick, i) => ({
  tick,
  move: "attack",
  chain: (i % 3) + 1,
  distance: 2,
  travel: 0,
}));
const memory = analyze(actions);
assert.equal(memory[0].trained, true);
assert.equal(memory[0].gap, 23);
for (const last of [43, 69]) {
  const d = new Duel(0, 1, {
    start: -1,
    opponentStart: 1,
    hero: 0,
    style: learn([]),
    memory,
  });
  d.fighters[0].cd = 100;
  d.fighters[0].parryCD = 33;
  for (let t = 0; t < 90; t++)
    d.step({ ...idle, move: t < 9 ? -1 : 0, hit: [0, 20, last].includes(t) });
  assert.equal(d.reads, Number(last === 43));
  assert.equal(d.breaks, Number(last === 69));
}
console.log("PASS same learned timing, two outcomes: READ / BREAK");
for (let power = 0; power < 3; power++) {
  const d = new Duel(0, 0);
  d.ability = power;
  for (let i = 0; i < 145; i++) d.step({ ...idle, hit: i === 3 });
  const orig = d.history[25],
    before = JSON.stringify(d.history),
    first = d.step({ ...idle, time: true });
  assert.ok(first.spent[1]);
  if (!power) {
    assert.equal(first.hp, orig.hp);
    assert.equal(first.units[1].x, orig.units[1].x);
  }
  if (power === 1) assert.ok(first.ghosts[1]);
  if (power === 2) assert.equal(first.frozen[0], 42);
  for (let i = 0; i < 45; i++) d.step({ ...idle, time: true });
  assert.equal(JSON.stringify(d.history.slice(0, 145)), before);
  assert.equal(
    d.history.flatMap((m) => m.events).filter((e) => e.type === "time").length,
    1,
  );
  if (power === 1)
    assert.equal(
      d.history.flatMap((m) => m.events).filter((e) => e.type === "slash")
        .length,
      2,
    );
  if (power === 2)
    assert.equal(d.history.filter((m) => m.frozen[0]).length, 42);
}
assert.equal(tape.ability, 0);
console.log("PASS three single-use powers and immutable replay history");
const raw = JSON.stringify(
  wins.map((d) => snapshot(d, d.initialSeed, d.commands)),
);
const rebuilt = restore(parseSave(raw));
for (let i = 0; i < wins.length; i++) {
  assert.deepEqual(rebuilt[i].history, wins[i].history);
  assert.deepEqual(rebuilt[i].record(), wins[i].record());
}
assert.throws(() => parseSave("[{}]"));
assert.throws(() => restore([{ ...parseSave(raw)[0], hp: -1 }]));
console.log(
  `PASS restored all ${ROUNDS} replays frame by frame,`,
  raw.length,
  "characters",
);
const old = {
  hero: 1,
  ability: 3,
  losses: 0,
  seed: 123,
  hp: 210,
  inputs: btoa(
    String.fromCharCode(
      ...Array.from({ length: 597 }, (_, t) =>
        encode({ ...idle, hit: t % 18 === 0, time: t === 1 }) & 255,
      ),
    ),
  ),
};
const [legacy] = restore(parseSave(JSON.stringify([old])));
assert.equal(legacy.record().ability, 0);
assert.equal(createDuel([legacy], 0, 1, 0, 1).abilities[0], 0);
assert.throws(() => parseSave(JSON.stringify([{ ...old, version: 2 }])));
assert.throws(() => createDuel([], 0, 3, 0, 0));
for (const hero of [0, 1]) {
  const d = new Duel(hero, 0);
  for (let t = 0; t < 22; t++) d.step({ ...idle, move: 1 });
  assert.equal(
    d.history.filter((m) => m.events.some((e) => e.type === "step")).length,
    1,
  );
  const stopped = d.step(idle).units[1];
  assert.equal(stopped.travelDir, 0);
  const attack = d.step({ ...idle, hit: true, move: 1 }).units[1];
  assert.equal(attack.travelDir, 1);
  for (let i = 0; i < 9; i++) d.step({ ...idle, move: 1 });
  const hit = d.frames.at(-1);
  assert.ok(hit.hit);
  assert.ok(Math.abs(hit.impactTime - hit.phase) < 0.001);
}
console.log(
  "PASS distance-driven run, moving strikes and impact sync for both heroes",
);
