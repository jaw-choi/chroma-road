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

