import { Loop, LENGTH, gates, gateAt } from "../src/game/echo.ts";
import assert from "node:assert/strict";
for (let region = 0; region < 3; region++) {
  const tapes = [];
  for (let r = 0; r < 10; r++) {
    const l = new Loop(r % 2, region, tapes);
    for (let i = 0; i < LENGTH && l.hp > 0; i++) {
      const w = Math.max(0, Math.floor((i - 120) / 360)),
        dest = gates[(w + r) % 2];
      const x = l.frames.at(-1)?.x ?? 0;
      const m = l.step({
        move: Math.abs(x - dest) > 0.1 ? Math.sign(dest - x) : 0,
        skill: i % 410 === 95,
        hit: true,
        jump: l.rift?.left===23,
        dash: false,
      });
      for (let j = 0; j < r; j++)
        assert.deepEqual(m.units[j], tapes[j].frames[i]);
    }
    console.log(region, r, l.t, l.hp, l.stats);
    assert.ok(l.won);
    assert.equal(l.stats.seals, 3);
    if (r) assert.ok(l.stats.assists > 0);
    tapes.push({ hero: l.hero, frames: l.frames });
  }
}
assert.equal(gateAt(119), -1);

