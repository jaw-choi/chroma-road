import {
  createDuel,
  snapshot,
  restore,
  encode,
  decode,
  parseSave,
} from "../src/game/checkpoint.ts";
import { challenger } from "../src/game/campaign.ts";
import { Duel, LENGTH, limits, ROUNDS, BOSS, CD, REWIND, WITCH } from "../src/game/duel.ts";
import assert from "node:assert/strict";
const idle = { move: 0, hit: false, skill: false, dash: false, jump: false };
function fight(hero, round, prev, seed, plan, archive = []) {
  const d = archive.length
    ? createDuel(archive, hero, 0, plan, seed)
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
      launch: plan % 2 === 0 && dist < 2.3 && !enemy.down,
      heavy: enemy.stun > 34 && dist < 2.8,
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
// The first hero stays for the whole campaign, so each hero must be able to clear it alone.
const campaigns = [0, 1].map((hero) => {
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
      hero,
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
  `PASS ${hero ? "witch" : "swordsman"} ${ROUNDS} wins incl. final boss (${bossSeconds.toFixed(1)}s of ${BOSS.length / 60}s), attempts`,
  attempts,
  "parries",
  parries,
  "combat seconds",
  Math.round(seconds),
);
return wins;
});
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
      : ["swing_basic", "sword_b", "sword_c"],
  );
  // The third hit launches: the target is airborne but still hittable (juggle).
  assert.ok(d.fighters[0].juggled);
  const hp = d.enemyHP;
  const shoot = () => {
    const f = d.fighters[0].f;
    d.shots.push({ owner: 1, x: f.x - 0.195, y: f.y + 1, z: f.z, dir: 1, life: 2, reflected: false, finisher: false });
  };
  let escaped = false,
    peak = 0;
  for (let t = 0; t < 240 && !escaped; t++) {
    if (t >= 24 && t % 6 === 0) shoot(); // let the launch reach its peak first
    const m = d.step(idle);
    peak = Math.max(peak, m.units[0].y);
    escaped = m.events.some((e) => e.type === "escape");
    const g = m.units[0].gauge;
    assert.ok(escaped ? g === 1 : g > 0 && g < 1, "gauge fills until the escape");
  }
  assert.ok(d.enemyHP < hp, "juggled target takes damage");
  assert.ok(peak > 0.9, "launch lifts the target");
  assert.ok(escaped, "hidden wake-up gauge forces an escape");
  // After the escape the target cannot be hit until it is back on its feet and protected.
  const locked = d.enemyHP;
  let rose = false;
  for (let t = 0; t < 120 && !rose; t++) {
    shoot();
    rose = d.step(idle).events.some((e) => e.type === "rise");
  }
  for (let t = 0; t < 30; t++) {
    shoot();
    d.step(idle);
  }
  assert.ok(rose);
  assert.equal(d.enemyHP, locked);
}
const whiff = new Duel(0, 0);
for (let i = 0; i < 80; i++)
  whiff.step({ ...idle, hit: [0, 5, 12].includes(i) });
assert.equal(whiff.enemyHP, whiff.maxEnemy);
assert.equal(whiff.fighters[0].f.down, 0);
// A parry recoils a close blow only; a distant caster keeps standing.
assert.ok(close.history.some((m) => m.units[0].stun >= 39));
assert.ok(guard.history.every((m, i) => i > 119 + 8 || !m.units[0].stun));
for (const [kind, x] of [["bolt", 5], ["pillar", 5], ["meteor", 5], ["melee", 1.5]]) {
  const d = new Duel(kind === "melee" ? 0 : 1, 0);
  const [foe, me] = d.fighters;
  me.f.x = 0;
  foe.f.x = x;
  foe.f.parry = true;
  const move = { pillar: "launch", meteor: "heavy" }[kind];
  const shot = kind === "bolt" ? { owner: 1, x, y: 1, z: 0, dir: 1, life: 9, reflected: false, finisher: false } : undefined;
  d.contact(1, 20, 1, shot, false, move, kind !== "melee");
  assert.equal(me.stun > 0 || me.vx !== 0, kind === "melee", kind + " parry recoil");
  if (shot) assert.ok(shot.reflected && shot.owner === 0, "bolt still comes back");
}
console.log(
  "PASS three independent taps, finisher launches, juggle damage, hidden wake-up gauge escape and parry recoil",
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
  // Seed 4: the opponent stays on the ground, so both outcomes start from the same position.
  const d = new Duel(0, 1, {
    start: -2.2,
    opponentStart: 2.2,
    hero: 0,
    style: learn([]),
    memory,
  }, 4);
  d.fighters[0].cd = 100;
  d.fighters[0].parryCD = 33;
  for (let t = 0; t < 90; t++)
    d.step({ ...idle, move: t < 9 ? -1 : 0, hit: [0, 20, last].includes(t) });
  assert.equal(d.reads, Number(last === 43));
  assert.equal(d.breaks, Number(last === 69));
}
console.log("PASS same learned timing, two outcomes: READ / BREAK");
{
  const d = new Duel(0, 0);
  for (let i = 0; i < 145; i++) d.step({ ...idle, move: i < 60 ? 1 : 0, hit: i === 3 });
  // Hitstun blocks input, so wait for a free moment before casting.
  while (d.fighters[1].stun > 0 || d.fighters[1].down > 0 || d.fighters[1].juggled) d.step(idle);
  const ready = d.history.at(-1),
    orig = d.history.at(-REWIND),
    kept = d.history.length,
    before = JSON.stringify(d.history);
  // The echo marks the exact spot a rewind would return to.
  assert.equal(ready.ghosts[1].x, orig.units[1].x);
  const first = d.step({ ...idle, time: true });
  assert.ok(first.spent[1] && !first.ghosts[1]);
  assert.equal(first.hp, orig.hp);
  assert.equal(first.units[1].x, orig.units[1].x);
  for (let i = 0; i < 45; i++) d.step({ ...idle, time: true });
  assert.equal(JSON.stringify(d.history.slice(0, kept)), before);
  const casts = () => d.history.flatMap((m) => m.events).filter((e) => e.type === "time" && e.owner === 1).length;
  assert.equal(casts(), 1);
  // Cooldown, not single use: ready again after CD.time.
  while (d.history.at(-1).spent[1]) d.step(idle);
  assert.ok(d.history.at(-1).ghosts[1]);
  while (d.fighters[1].stun > 0 || d.fighters[1].down > 0) d.step(idle);
  d.step({ ...idle, time: true });
  assert.equal(casts(), 2);
}
assert.equal(tape.ability, 0);
console.log("PASS rewind echo marks the return spot, cooldown reuse and immutable replay history");
let raw = "";
for (const wins of campaigns) {
  raw = JSON.stringify(
    wins.map((d) => snapshot(d, d.initialSeed, d.commands)),
  );
  const rebuilt = restore(parseSave(raw));
  for (let i = 0; i < wins.length; i++) {
    assert.deepEqual(rebuilt[i].history, wins[i].history);
    assert.deepEqual(rebuilt[i].record(), wins[i].record());
  }
}
assert.throws(() => parseSave("[{}]"));
assert.throws(() => restore([{ ...parseSave(raw)[0], hp: -1 }]));
console.log(
  `PASS restored all ${ROUNDS * 2} replays frame by frame,`,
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
// Combat rules changed (hitstun, juggle), so pre-change archives no longer replay and are rejected.
assert.throws(() => restore(parseSave(JSON.stringify([old]))));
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
// Swordsman kit: S launcher, D heavy, Z backstep, hitstun.
{
  const kit = (x = 2) => {
    const d = new Duel(0, 0);
    d.fighters[0].f.x = x;
    d.fighters[0].cd = 999;
    d.fighters[1].f.x = 0;
    return d;
  };
  const s = kit();
  let m = s.step({ ...idle, launch: true });
  assert.equal(s.fighters[1].launchCD, CD.launch);
  const x0 = s.fighters[1].f.x;
  for (let t = 0; t < 14; t++) m = s.step({ ...idle, move: 1, sprint: true });
  assert.equal(s.fighters[1].f.x, x0, "rooted while launching");
  assert.ok(s.fighters[0].juggled, "S launches");
  assert.ok(s.enemyHP < s.maxEnemy);
  // Basic attacks keep the airborne target up (air combo).
  const before = s.enemyHP;
  for (let t = 0; t < 40; t++) s.step({ ...idle, hit: t % 8 === 0 });
  assert.ok(s.enemyHP < before, "air combo connects");
  // Launch can be used straight out of a sprint.
  const r = kit(4);
  for (let t = 0; t < 8; t++) r.step({ ...idle, move: 1, sprint: true });
  r.step({ ...idle, move: 1, sprint: true, launch: true });
  assert.equal(r.fighters[1].kind, "launch");
  // D heavy: long start-up, big damage.
  const h = kit();
  h.step({ ...idle, heavy: true });
  let impact = -1;
  for (let t = 1; t < 80 && impact < 0; t++)
    if (h.step(idle).events.some((e) => e.type === "smash")) impact = t;
  assert.ok(impact >= 30, "heavy has a long wind-up");
  assert.ok(h.maxEnemy - h.enemyHP >= 60, "heavy hits hard");
  // D throws the target far away, and it is still down when the attacker is free again.
  while (h.fighters[1].lock > 0) h.step(idle);
  assert.ok(h.fighters[0].f.x - h.fighters[1].f.x > 5, "heavy throws the target away");
  // S lifts the target well above a basic finisher, and a follow-up at the top still connects.
  const high = kit();
  high.step({ ...idle, launch: true });
  let top = 0;
  for (let t = 0; t < 60; t++) top = Math.max(top, high.step(idle).units[0].y);
  assert.ok(top > 1.45 && top < 1.7, "S launches high " + top);
  // S is a tall box in front: it catches a jumping target at the top, and throws it higher still.
  for (const type of ["airHit", "backAttack"]) {
    const j = kit();
    const foe = j.fighters[0];
    let peak = 0, said = "";
    if (type === "airHit") {
      j.step({ ...idle, launch: true });
      for (let t = 0; t < 30 && !said; t++) {
        foe.f.y = 1.9; // the top of a jump
        foe.vy = 0;
        said = j.step(idle).events.find((e) => e.type === type)?.type ?? "";
      }
    } else {
      foe.f.dir = 1; // a fighter normally faces the other, so turn it just before the hit
      j.events = [];
      j.contact(1, 24, 1, undefined, true, "launch");
      said = j.events.find((e) => e.type === type)?.type ?? "";
    }
    for (let t = 0; t < 60; t++) peak = Math.max(peak, j.step(idle).units[0].y);
    assert.equal(said, type);
    assert.ok(peak > 1.9, "S opening lifts higher " + type + " " + peak);
  }
  const mash = kit();
  mash.step({ ...idle, launch: true });
  let hitAt = 0;
  for (let t = 0; t < 60; t++) {
    const n = mash.step({ ...idle, hit: true });
    if (mash.combo === 2) { hitAt = n.units[0].y; break; }
  }
  assert.ok(hitAt > 1.2, "follow-up connects at the top " + hitAt);
  // D wind-up: armored, damage only. D recovery: a hit is a COUNTER that shoves or launches the swordsman.
  for (const [wait, launch] of [[10, true], [45, true], [45, false]]) {
    const a = kit(6);
    a.step({ ...idle, heavy: true });
    for (let t = 1; t < wait; t++) a.step(idle);
    const lock = a.fighters[1].lock, hp = a.hp;
    a.events = [];
    a.contact(0, 20, -1, undefined, launch);
    const types = a.events.map((e) => e.type);
    if (wait === 45) {
      assert.equal(hp - a.hp, 27);
      assert.equal(a.fighters[1].juggled, launch);
      assert.ok(launch || a.fighters[1].stun > 0);
      assert.ok(types.includes("counterHit") && a.fighters[1].vx < 0 && a.fighters[1].lock <= 0);
    } else {
      assert.equal(hp - a.hp, 20);
      assert.ok(types.includes("armor") && !types.includes("launch") && !types.includes("counterHit"));
      assert.ok(a.fighters[1].lock === lock && !a.fighters[1].stun && !a.fighters[1].juggled && !a.fighters[1].vx);
    }
  }
  // COUNTER and BACK ATTACK: close hits only.
  for (const [type, set, ranged, dmg] of [
    ["counterHit", (e) => (e.pending = 5), false, 27],
    ["backAttack", (e) => (e.f.dir = 1), false, 28],
    ["airHit", (e) => (e.f.y = 0.8), false, 28],
    ["backAttack", (e) => (e.f.dir = 1), true, 20],
  ]) {
    const o = kit();
    set(o.fighters[0]);
    o.events = [];
    o.contact(1, 20, 1, undefined, false, undefined, ranged);
    assert.equal(o.maxEnemy - o.enemyHP, dmg);
    assert.equal(o.events.some((e) => e.type === type), !ranged);
  }
  // Z backstep: short hop away, short cooldown.
  const b = kit(3);
  const bx = b.fighters[1].f.x;
  b.step({ ...idle, dash: true });
  for (let t = 0; t < 14; t++) b.step(idle);
  assert.ok(b.fighters[1].f.x < bx - 0.8 && b.fighters[1].f.x > bx - 1.6);
  assert.ok(CD.dash <= 40);
  // Hitstun: a struck fighter cannot start an attack.
  const k = kit(1.5);
  k.fighters[0].cd = 0;
  k.fighters[0].pending = 1;
  k.step(idle);
  assert.ok(k.fighters[1].stun > 0);
  k.step({ ...idle, hit: true });
  assert.equal(k.fighters[1].pending, 0, "no input while stunned");
  // Replay encoding keeps the new keys.
  // Debug skip wins at once and still replays from the save.
  const skipped = new Duel(0, 0, undefined, 7);
  const cmds = [idle, { ...idle, skip: true }];
  for (const c of cmds) skipped.step(c);
  assert.ok(skipped.won);
  assert.equal(restore(parseSave(JSON.stringify([snapshot(skipped, 7, cmds.map(encode))])))[0].t, 2);
  const e = decode(encode({ ...idle, launch: true, heavy: true, depth: -1 }));
  assert.ok(e.launch && e.heavy && e.depth === -1);
}
console.log("PASS swordsman kit: rooted launcher, air combo, sprint launch, heavy wind-up, backstep, hitstun, encoding");
// Witch kit: ice pillar and meteor strike the spot marked at cast time.
{
  const kit = (x) => {
    const d = new Duel(1, 0);
    d.fighters[0].f.x = x;
    d.fighters[1].f.x = 0;
    d.fighters[0].cd = d.fighters[0].parryCD = 9999;
    return d;
  };
  const s = kit(5);
  let m = s.step({ ...idle, launch: true, move: 1 });
  assert.equal(m.units[1].move, "launch");
  const spot = m.units[1].aim.x;
  for (let i = 0; i < WITCH.launch.pending + 1; i++) m = s.step({ ...idle, move: 1 });
  assert.equal(m.units[1].x, s.history[0].units[1].x, "rooted while casting");
  assert.ok(Math.abs(spot - 5) < 0.2 && s.fighters[0].juggled, "pillar launches from range");
  // Bolts keep the launched target in the air.
  const hp = s.enemyHP;
  for (let i = 0; i < 75; i++) s.step({ ...idle, hit: i > 12 });
  assert.ok(s.enemyHP < hp, "bolt follow-up connects");
  // Meteor: slow and strong, but a target that leaves the mark is safe.
  const hit = kit(5), miss = kit(5);
  for (const d of [hit, miss]) {
    const full = d.enemyHP;
    d.step({ ...idle, heavy: true });
    let landed = 0;
    for (let i = 1; i < 60; i++) {
      if (d === miss && i === 10) d.fighters[0].f.x = 1.5;
      d.step(idle);
      if (!landed && d.enemyHP < full) landed = i;
    }
    if (d === hit) assert.ok(landed >= 38 && full - d.enemyHP >= WITCH.heavy.damage, "meteor lands late and hard");
    else assert.equal(d.enemyHP, full, "leaving the mark avoids the meteor");
  }
}
// The meteor lands with full damage and knockback even if the caster is knocked away or launched.
for (const launched of [false, true]) {
  const d = new Duel(1, 0);
  d.fighters[0].f.x = 5;
  d.fighters[1].f.x = 0;
  d.fighters[0].cd = 9999;
  d.step({ ...idle, heavy: true });
  for (let i = 1; i < 20; i++) d.step(idle);
  d.contact(0, 20, -1, undefined, launched);
  const hp = d.enemyHP;
  let landed;
  for (let i = 20; i < 60 && !landed; i++) {
    const m = d.step(idle);
    if (m.events.some((e) => e.type === "meteor")) landed = m;
  }
  assert.ok(landed && hp - d.enemyHP >= WITCH.heavy.damage, "meteor still hits");
  assert.ok(d.fighters[0].stun > 0 && d.fighters[0].vx > 0, "meteor knocks back");
  for (let i = 0; i < 60; i++) d.step(idle);
  assert.equal(d.history.flatMap((m) => m.events).filter((e) => e.type === "meteor").length, 1);
}
console.log("PASS witch kit: ranged ice pillar, bolt follow-up, dodgeable meteor");
