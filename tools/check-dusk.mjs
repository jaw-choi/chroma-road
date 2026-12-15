import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" }),
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1120, height: 630 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const url = pathToFileURL(resolve("dist/index.html")).href;
  const shot = (name) => page.screenshot({ path: "dist/" + name + ".png" });
  const step = (secs) => page.evaluate((t) => window.arenaTest.step(t), secs);
  const stage = (n) => page.evaluate((i) => window.arenaTest.stage(i), n);
  const key = page.keyboard;
  await page.goto(url + "?selftest");
  await page.waitForSelector(".hero");
  await shot("home");
  await key.press("1");
  await key.down("j");
  await step(2.6);
  await shot("check");
  const first = await step(15);
  assert.equal(first.mode, "gift");
  assert.equal(first.kills, 6);
  await key.up("j");
  await shot("gift");
  await key.press("2");
  const next = await step(0.3);
  assert.equal(next.wave, 1);
  assert.equal(
    next.rank.reduce((s, n) => s + n),
    1,
  );
  await key.down("d");
  await key.down("Space");
  await key.down("k");
  const move = await step(0.2);
  assert.ok(move.x > 2 && move.y > 0 && move.dashCD > 0);
  await key.up("Space");
  await key.up("d");
  await key.up("k");
  await key.press("Escape");
  assert.equal((await step(2)).elapsed, move.elapsed);
  await page.click("#home");
  await page.click(".hero:nth-child(2)");
  await key.down("j");
  assert.equal((await step(15)).mode, "gift");
  await key.up("j");
  await key.press("1");
  for (const n of [4, 5, 9, 10, 14]) {
    await stage(n);
    await key.down("j");
    await key.down("l");
    let state = await step(2.2);
    assert.ok(state.skillCD > 0);
    assert.equal(state.region, Math.floor(n / 5));
    await shot("arena" + n);
    state = await step(65);
    console.log("wave", n + 1, state.mode, state.hp, state.kills);
    assert.ok(state.spawned > 0);
    await key.up("j");
    await key.up("l");
    if (state.mode === "gift") await key.press("1");
    if (state.mode === "end") await key.press("r");
  }
  await stage(14);
  assert.equal((await step(80)).mode, "end");
  assert.match(await page.innerText("#overlay"), /쓰러졌습니다/);
  await key.press("r");
  assert.equal((await step(0.2)).wave, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline file, both heroes, combat, pause, upgrades, all maps, defeat, retry",
  );
} finally {
  await browser.close();
}
