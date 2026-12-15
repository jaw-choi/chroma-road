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
  await k.down("d");
  await k.down("j");
  const first = await step(0.5);
  assert.equal(first.round, 0);
  await shot("check");
  await k.press("Escape");
  assert.equal((await step(2)).t, first.t);
  await k.press("Escape");
  await k.up("j");
  await k.up("d");
  await k.down("d");
  await k.down("j");
  await step(56 / 60);
  await k.up("d");
  const win = await step(10);
  assert.equal(win.mode, "rewind");
  await step(2);
  await k.up("j");
  await shot("result");
  await p.click("#review");
  assert.equal((await step(0.5)).frame, 30);
  await k.press("Space");
  assert.equal((await step(1)).frame, 30);
  await k.press("Escape");
  await p.click("#sword");
  const second = await step(0.5);
  assert.equal(second.start, first.opponentStart);
  assert.equal(second.opponentStart, first.start);
  assert.deepEqual(second.units[0], first.units[1]);
  await shot("duel");
  const loss = await step(20);
  assert.equal(loss.hp, 0);
  assert.equal(loss.mode, "result");
  await shot("loss");
  await k.press("r");
  await k.down("j");
  const retry = await step(0.5);
  assert.deepEqual(retry.units[0], second.units[0]);
  await step(0.85);
  await k.down("l");
  const better = await step(10);
  assert.ok(better.won);
  await k.up("l");
  await k.up("j");
  await step(2);
  await p.click("#mage");
  const third = await step(0.5);
  assert.equal(third.round, 2);
  assert.equal(third.start, first.start);
  assert.deepEqual(third.units[0], retry.units[1]);
  await shot("third");
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline Chrome: monster victory, swap sides, exact replay, defeat, rematch and new opponent",
  );
} finally {
  await browser.close();
}
