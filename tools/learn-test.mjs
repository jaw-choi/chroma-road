import { learn, preference, describe } from "../src/game/imitation.ts";
import assert from "node:assert/strict";
const train = (moves, d) =>
  learn(
    moves.map((move, i) => ({ move, tick: i * 32, distance: d, travel: 1 })),
  );
const a = train(["attack", "skill", "attack", "skill", "attack", "skill"], 2);
const b = train(["attack", "jump", "attack", "jump", "attack", "jump"], 6);
assert.ok(
  preference(a, "attack", 2, "skill") > preference(b, "attack", 2, "skill"),
);
assert.ok(
  preference(b, "attack", 6, "jump") > preference(a, "attack", 6, "jump"),
);
assert.ok(
  preference(a, "attack", 2, "skill") > preference(a, "skill", 2, "skill"),
);
const c = learn([{ move: "parry", tick: 12, distance: 1, travel: 0 }], a);
assert.ok(Math.abs(c.counts.skill - 1.65) < 1e-8);
assert.equal(a.counts.skill, 3);
assert.notEqual(describe(a), describe(b));
console.log(
  "PASS distance, action transitions, retained experience and distinct profiles",
);


import { analyze, habits, mixOf, overlap } from "../src/game/imitation.ts";
{
  const s = (move, tick, extra = {}) => ({ move, tick, distance: 2, travel: 0, ...extra });
  const samples = [
    s("attack", 0, { via: "launch" }),
    s("attack", 30, { chain: 1, juggle: true }),
    s("attack", 300, { via: "heavy", run: true }),
    s("jump", 500),
    s("attack", 515, { via: "air" }),
    s("parry", 700),
    s("attack", 720, { chain: 1 }),
  ];
  const rows = Object.fromEntries(analyze(samples).map((r) => [r.name, `${r.hits}/${r.total}`]));
  assert.equal(analyze(samples).length, habits.length);
  assert.equal(rows["S 기술 선공"], "1/5");
  assert.equal(rows["D 기술 선공"], "1/5");
  assert.equal(rows["점프 공격"], "1/5");
  assert.equal(rows["달려들어 공격"], "1/5");
  assert.equal(rows["공중 콤보"], "1/5");
  assert.equal(rows["패링 후 공격"], "1/1");
  assert.deepEqual(mixOf(samples), [2, 1, 1, 1, 0, 0, 1]);
  assert.equal(overlap([2, 1, 1], [4, 2, 2]), 100);
  assert.equal(overlap([5, 0], [0, 3]), 0);
}
console.log("PASS twelve habits, action mix and SYNC overlap");
