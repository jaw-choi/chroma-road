import { Duel, LENGTH } from "../src/game/duel.ts";
import assert from "node:assert/strict";
const idle = { move: 0, hit: false, dash: false, skill: false, jump: false };
function fight(hero, round, prev, plan) {
  const d = new Duel(hero, round, prev);
  while (!d.done) {
    const target = prev
      ? d.at(d.t)
      : (d.history.at(-1)?.units[0] ?? { x: 4.8 });
    const x = d.frames.at(-1)?.x ?? d.start,
      dx = target.x - x,
      dist = Math.abs(dx);
    const delay = (plan % 9) * 6;
    const dir = Math.sign(dx);
    const move =
      d.t < delay
        ? 0
        : dist > (hero ? 6 : 1.45)
          ? dir
          : plan % 3 === 1
            ? -dir
            : 0;
    const danger = d.history.at(-1)?.wind ?? 0;
    d.step({
      ...idle,
      move,
      hit: d.t >= delay,
      skill: dist < 3.65 && plan % 4 !== 0,
      dash: plan > 1 && danger === 5 && dist < 3,
      jump: plan > 2 && (d.t + plan * 15) % 86 === 0,
    });
  }
  return d;
}
const first = fight(0, 0, undefined, 0);
assert.ok(first.won);
const tape = first.record(),
  loss = new Duel(0, 1, tape);
assert.equal(loss.start, first.opponentStart);
assert.equal(loss.opponentStart, first.start);
while (!loss.done) {
  const m = loss.step(idle);
  if (loss.t <= tape.frames.length)
    assert.deepEqual(m.units[0], tape.frames[loss.t - 1]);
}
assert.equal(loss.hp, 0);
assert.throws(() => loss.record());
const passive = new Duel(1, 1, tape);
while (!passive.done) passive.step({ ...idle, move: 1 });
assert.ok(passive.t === LENGTH && !passive.won);
let prev,
  counters = 0;
for (let i = 0; i < 30; i++) {
  let d;
  for (let p = 0; p < 72; p++) {
    d = fight((i + Math.floor(p / 36)) % 2, i, prev, p);
    if (d.won) break;
  }
  assert.ok(d.won, "stalled at " + i);
  if (prev) assert.equal(d.start, prev.opponentStart);
  prev = d.record();
  counters += d.dodges;
}
console.log(
  "PASS 30 duels, alternating spawns, exact replay, past-self KO, timeout, victory-only recording, counters",
  counters,
);

// Repeating the same winning opening loses. Dodging just one volley reverses it.
function stationaryMage(previous, dodgeAt = -1) {
  const d = new Duel(1, previous ? 1 : 0, previous);
  while (!d.done) d.step({ ...idle, hit: true, dash: d.t === dodgeAt });
  return d;
}
const mage = stationaryMage().record();
const repeat = stationaryMage(mage),
  adapt = stationaryMage(mage, 24);
assert.equal(repeat.hp, 0);
assert.ok(repeat.enemyHP > 0);
assert.ok(adapt.won && adapt.dodges === 1);
console.log("PASS mage rematch: same input loses, one timed dodge wins");
