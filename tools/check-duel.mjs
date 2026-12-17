import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 1120, height: 630 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const url = pathToFileURL(resolve("dist/index.html")).href;
  const shot = (name) => p.screenshot({ path: "dist/" + name + ".png" });
  const step = (n) => p.evaluate((n) => window.testLoop.step(n), n);
  const k = p.keyboard;
  await p.goto(url + "?selftest");
  await p.waitForSelector("#start");
  await shot("home");
  await k.press("Enter");
  const first = await step(119 / 60);
  await k.press("c");
  const block = await step(4 / 60);
  assert.ok(block.units[1].parry);
  await shot("check");
  const reflect = await step(5 / 60);
  await p.evaluate(() => window.testLoop.renderImpact());
  await shot("parry");
  assert.equal(reflect.parries, 1);
  assert.equal(reflect.reflected, true);
  await k.press("Escape");
  assert.equal((await step(2)).t, reflect.t);
  await p.click("#quit");
  await k.press("Enter");
  await k.down("ArrowRight");
  const planted = await step(1 / 60);
  const planted2 = await step(2 / 60);
  assert.ok(
    Math.abs(planted.feet[0][0] - planted2.feet[0][0]) < 0.018,
    JSON.stringify([planted.feet, planted2.feet]),
  );
  assert.deepEqual(planted.visibleGear.sort(), [
    "weapon_shield",
    "weapon_sword",
  ]);
  assert.ok(Math.abs(planted.feet[0][1] - 0.061) < 0.02);
  await step(4 / 60);
  await shot("flight");
  const sprint = await step(5 / 60);
  assert.ok(Math.max(...sprint.feet.map((f) => f[1])) > 0.2);
  await shot("sprint");
  await step(71 / 60);
  await k.up("ArrowRight");
  let free = await step(0);
  for (let i = 0; i < 30 && free.units[1].stun > 0; i++) free = await step(2 / 60);
  await p.evaluate(() => window.testLoop.calm());
  await k.press("x");
  const q1 = await step(7 / 60);
  assert.equal(q1.units[1].chain, 1, JSON.stringify([q1.units[1], q1.units[0]]));
  assert.ok(q1.cooldown > 0);
  await shot("range");
  await k.press("x");
  await step(7 / 60);
  await k.press("x");
  const q2 = await step(12 / 60);
  assert.equal(q2.units[1].pose, "sword_b");
  const q3 = await step(28 / 60);
  assert.equal(q3.units[1].pose, "sword_c");
  assert.ok(Math.abs(q3.hip) <= 0.2);
  await shot("finisher");
  await step(8 / 60);
  await shot("strike");
  // 3rd hit launches: airborne and still hittable.
  const up = await step(12 / 60);
  assert.ok(up.units[0].down > 0 && up.units[0].y > 0.6, JSON.stringify(up.units[0]));
  assert.ok(!up.units[0].escape);
  await shot("air");
  // S relaunches the falling target (sword stays rooted), then X follows up.
  // Basic attacks root the swordsman, so the walk only starts once recovery ends.
  await k.down("ArrowRight");
  let near = await step(2 / 60);
  for (let i = 0; i < 40 && near.units[0].x - near.units[1].x > 2.4; i++) near = await step(2 / 60);
  await k.up("ArrowRight");
  assert.ok(near.units[0].x - near.units[1].x <= 2.4, "walk in after the finisher");
  await k.press("s");
  const lifted = await step(20 / 60);
  assert.ok(lifted.enemyHP < up.enemyHP, "S hits the juggled target " + JSON.stringify([up.enemyHP, lifted.enemyHP, up.units, lifted.units]));
  await shot("launch");
  await k.press("x");
  const juggle = await step(30 / 60);
  assert.ok(juggle.enemyHP < lifted.enemyHP, "air combo " + JSON.stringify([lifted.enemyHP, juggle.enemyHP, lifted.units, juggle.units, juggle.cooldown]));
  let rise = juggle;
  for (let i = 0; i < 40 && (rise.units[0].down > 0 || rise.units[0].escape); i++) rise = await step(4 / 60);
  assert.equal(rise.units[0].down, 0);
  await k.press("z");
  assert.ok((await step(1 / 60)).units[1].dash, "Z backstep");
  await step(0.6);
  await k.press("d");
  const heavy = await step(0.2);
  assert.equal(heavy.units[1].move, "heavy");
  await shot("heavy");
  await step(2.0);
  await k.press("f");
  assert.ok((await step(0.1)).units[1].ultimate);
  await shot("ultimate");
  await step(1.5);
  const z0 = (await step(0)).units[1].z;
  await k.down("ArrowDown");
  const deep = await step(0.4);
  await k.up("ArrowDown");
  assert.ok(deep.units[1].z > z0 + 0.5, "↓ moves toward the camera");
  const walkX = (await step(0)).units[1].x;
  await k.press("ArrowLeft");
  await k.down("ArrowLeft");
  const run = await step(0.3);
  await k.up("ArrowLeft");
  assert.ok(run.units[1].sprint, "double-tap ← runs " + JSON.stringify(run.units[1]) + JSON.stringify(run.cooldown));
  assert.ok(walkX - run.units[1].x > 0.098 * 18 * 1.4, "running is faster than walking");
  await step(0.2);
  await k.press("Space");
  assert.ok((await step(0.15)).units[1].y > 0);
  await k.press("x");
  const slam = await step(3 / 60);
  assert.equal(slam.units[1].air, "slam");
  await step(0.4);
  assert.equal((await step(0.2)).units[1].y, 0);
  await k.press("Escape");
  await p.click("#quit");
  // Witch: staff only, S raises an ice pillar from range, D drops a meteor on the mark.
  await k.press("2");
  await k.press("Enter");
  assert.deepEqual((await step(0)).visibleGear, ["weapon_staff"]);
  await step(0.1);
  await k.down("ArrowRight");
  let mage = await step(2 / 60);
  for (let i = 0; i < 60 && mage.units[0].x - mage.units[1].x > 4.8; i++) mage = await step(2 / 60);
  await k.up("ArrowRight");
  await p.evaluate(() => window.testLoop.calm());
  for (let i = 0; i < 30 && mage.units[1].stun > 0; i++) mage = await step(2 / 60);
  const before = mage.enemyHP;
  await k.press("s");
  await step(16 / 60);
  for (let i = 0; i < 6; i++) {
    mage = await step(1 / 60);
    await p.evaluate(() => window.testLoop.renderImpact());
    if (i === 4) await shot("pillar");
  }
  assert.ok(mage.units[0].down > 0 && mage.enemyHP < before, "ice pillar launches");
  await step(2.2);
  await p.evaluate(() => window.testLoop.calm());
  await k.press("d");
  for (let i = 0; i < 25; i++) {
    if (i === 14) await shot("meteor_fall");
    mage = await step(1 / 60);
    await p.evaluate(() => window.testLoop.renderImpact());
  }
  assert.equal(mage.units[1].move, "heavy");
  await shot("meteor_mark");
  for (let i = 0; i < 20; i++) {
    mage = await step(1 / 60);
    await p.evaluate(() => window.testLoop.renderImpact());
    if (i === 17) await shot("meteor");
  }
  await k.press("Escape");
  await p.click("#quit");
  await k.press("1");
  await k.press("Enter");
  // Hitting an attacker up close reads COUNTER; D then throws the target away.
  const opening = () => p.locator(".pop.opening").allTextContents();
  await k.down("ArrowRight");
  let duel = await step(0.5);
  for (let i = 0; i < 60 && duel.units[0].x - duel.units[1].x > 1.9; i++) duel = await step(2 / 60);
  await k.up("ArrowRight");
  for (let i = 0; i < 200 && (duel.units[1].stun > 0 || duel.units[0].wind < 16); i++) duel = await step(1 / 60);
  await k.press("x");
  for (let i = 0; i < 14 && !(await opening()).length; i++) {
    await step(1 / 60);
    await p.evaluate(() => window.testLoop.renderImpact());
  }
  assert.deepEqual(await opening(), ["COUNTER!"]);
  await shot("counter");
  assert.ok(await p.locator(".wake:visible").count(), "wake-up gauge shows over a struck fighter");
  await step(0.8);
  await p.evaluate(() => window.testLoop.calm());
  const thrown = (await step(0)).units[0].x;
  await k.press("d");
  for (let i = 0; i < 44; i++) {
    duel = await step(1 / 60);
    await p.evaluate(() => window.testLoop.renderImpact());
    if (i === 40) await shot("blowback");
  }
  assert.ok(duel.units[0].down > 0 && Math.abs(duel.units[0].x - thrown) > 1.5, "D throws the target " + duel.units[0].x + " from " + thrown);
  // The saved win below must replay exactly, so it runs in a fresh duel without calm().
  await k.press("Escape");
  await p.click("#quit");
  await k.press("Enter");
  let win;
  await k.down("ArrowRight");
  for (let i = 0; i < 115; i++) {
    await k.press("x");
    win = await step(0.3);
    if (win.mode !== "fight") break;
  }
  await k.up("ArrowRight");
  // A large verdict comes first, then the rewind, then the result.
  assert.equal(win.mode, "verdict");
  assert.equal(await p.locator(".verdictBanner.win b").textContent(), "승리");
  await p.waitForTimeout(350);
  await shot("win");
  assert.equal((await step(1.5)).mode, "rewind");
  await step(2);
  assert.equal(await p.locator(".outcome.win").textContent(), "승리");
  await shot("result");
  assert.ok(await p.locator(".learned").count());
  await p.locator(".learned").first().click();
  assert.ok((await step(0.1)).frame > 6);
  await k.press("Escape");
  await p.click("#review");
  assert.equal((await step(0.5)).frame, 30);
  await k.press("Space");
  assert.equal((await step(1)).frame, 30);
  await k.press("ArrowRight");
  assert.equal((await step(0)).frame, 90);
  await k.press("Shift+ArrowLeft");
  assert.equal((await step(0)).frame, 89);
  await k.press("End");
  assert.equal((await step(0)).frame, win.t - 1);
  const track = await p.locator("#track").boundingBox();
  await p.mouse.click(track.x + track.width / 2, track.y + track.height / 2);
  assert.ok(Math.abs((await step(0)).frame - win.t / 2) < 2);
  await p.selectOption("#moments", { index: 1 });
  await shot("replay");
  await k.press("Escape");
  await p.reload();
  await p.waitForSelector("#resume");
  await shot("resume");
  await k.press("c");
  await p.waitForSelector("#review");
  assert.ok(await p.locator(".learned").count());
  await k.press("2"); // no hero change between duels
  assert.equal((await step(0)).mode, "result");
  await p.click("#next");
  const second = await step(1.35);
  assert.equal(second.start, first.opponentStart);
  assert.equal(second.opponentStart, first.start);
  await shot("duel");
  await p.evaluate(() => window.testLoop.calm());
  for (let i = 0; i < 30 && (await step(0)).units[1].stun > 0; i++) await step(2 / 60);
  // A rewinds to the faint echo: it is visible while ready and hides on cooldown.
  // Two seconds of history before the first echo; walk so the echo trails behind.
  await k.down("ArrowLeft");
  await step(1.2);
  await k.up("ArrowLeft");
  for (let i = 0; i < 30 && (await step(0)).units[1].stun > 0; i++) await step(2 / 60);
  assert.ok((await step(0)).echo, "rewind echo shows the return spot");
  await shot("echo");
  await k.press("a");
  assert.ok(!(await step(0.1)).echo, "echo hides while rewind recharges");
  await shot("time");
  const loss = await step(36);
  assert.ok(!loss.won);
  assert.equal(loss.mode, "verdict");
  assert.equal(await p.locator(".verdictBanner.lose b").textContent(), "패배");
  await p.waitForTimeout(350);
  await shot("lose");
  assert.equal((await step(1.5)).mode, "result");
  assert.equal(await p.locator(".outcome.lose").textContent(), "패배");
  assert.match(await p.locator(".report header").textContent(), /SYNC \d+%/);
  await shot("loss");
  await k.press("Enter");
  await k.down("ArrowLeft");
  await k.press("x");
  const retry = await step(1.35);
  assert.equal(retry.round, 1);
  assert.ok(retry.x < second.x);
  await shot("rematch");
  await p.evaluate(() => window.testLoop.finalFixture());
  await step(2.8);
  await shot("assist");
  await k.press("f");
  let end = await step(0.65);
  if (end.mode === "fight") {
    for (let i = 0; i < 24 && end.mode === "fight"; i++) {
      await k.press("x");
      end = await step(0.3);
    }
  }
  assert.equal(end.mode, "verdict");
  await k.press("Enter");
  assert.equal((await step(1 / 60)).mode, "rewind");
  assert.equal((await step(2)).mode, "victory");
  assert.equal(await p.locator("#collection option").count(), 12);
  await shot("ending");
  // Debug: ` shows the button, N skips to the next duel all the way to the ending.
  await p.evaluate(() => localStorage.clear());
  await p.goto(url + "?selftest");
  await p.waitForSelector("#start");
  await k.press("Enter");
  assert.equal(await p.locator("#skip").count(), 0);
  await k.press("Backquote");
  await p.click("#skip");
  let jump = await step(1 / 60);
  assert.equal(jump.round, 1);
  for (let r = 2; r < 12; r++) {
    await k.press("n");
    jump = await step(2 / 60);
    assert.equal(jump.round, r);
  }
  await shot("skip");
  await k.press("n");
  await step(1 / 60);
  await step(1.5);
  assert.equal((await step(2)).mode, "victory");
  await p.evaluate(() => localStorage.clear());
  await p.goto(url);
  await p.waitForSelector("#start");
  await k.press("Enter");
  await p.waitForFunction(() =>
    document.querySelector("#timer")?.textContent?.endsWith("s"),
  );
  await k.press("Escape");
  await p.waitForSelector("#continue");
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline Chrome: parry, reflection, pause, win, recorded replay, position swap, defeat and rematch",
  );
} finally {
  await browser.close();
}
