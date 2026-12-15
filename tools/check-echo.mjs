import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1152, height: 648 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const url = pathToFileURL(resolve("dist/index.html")).href;
  const shot = (name) => page.screenshot({ path: "dist/" + name + ".png" });
  const step = (n) => page.evaluate((n) => window.testLoop.step(n), n);
  const k = page.keyboard;
  await page.goto(url + "?selftest");
  await page.waitForSelector("#start");
  await shot("home");
  await k.press("Enter");
  await k.down("a");
  await k.down("j");
  await step(0.82);
  await k.up("a");
  const f = await step(2);
  await shot("check");
  await k.press("Escape");
  assert.equal((await step(2)).t, f.t);
  await k.press("Escape");
  await k.down("j");
  assert.equal((await step(18)).mode, "rewind");
  await step(0.55);
  await shot("reverse");
  assert.equal((await step(2)).mode, "result");
  await shot("result");
  await page.click("#review");
  await step(2.82);
  await k.press("Space");
  assert.equal((await step(1)).frame, 169);
  await k.press("Escape");
  await page.click("#mage");
  await k.up("j");
  await k.down("d");
  await k.down("j");
  await step(0.82);
  await k.up("d");
  const second = await step(2);
  assert.deepEqual(second.units[0], f.units[0]);
  assert.equal(second.stats.assists, 1);
  await shot("pair");
  await step(18);
  await step(2);
  await k.up("j");
  await k.press("r");
  assert.equal((await step(0.02)).round, 1);
  await k.press("Escape");
  await page.click("#quit");
  await k.press("2");
  await k.press("Enter");
  assert.equal((await step(21)).mode, "result");
  await page.waitForSelector("#redo");
  assert.equal(await page.locator("#mage").count(), 0);
  await page.click("#back");
  await k.press("1");
  await k.press("Enter");
  for (let i = 0; i < 30; i++) {
    const s = await page.evaluate(() => window.testLoop.run());
    assert.equal(s.won, true, JSON.stringify(s));
    assert.equal(s.region, Math.floor(i / 10));
    if (i < 29) await k.press(i % 2 ? "1" : "2");
  }
  await page.waitForSelector(".watch");
  await shot("victory");
  for (let i = 0; i < 3; i++) {
    await page.locator(".watch").nth(i).click();
    const replay = await step(1.7);
    assert.equal(replay.units.length, 10);
    assert.equal(replay.region, i);
    await shot("boss" + i);
    await page.click("#speed");
    await step(10);
    await page.waitForSelector(".watch");
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS file:// offline, seals, pause, rewind, replay, ghost identity, assist, retry, defeat",
  );
} finally {
  await browser.close();
}
