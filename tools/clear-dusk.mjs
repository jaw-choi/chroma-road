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
    viewport: { width: 1024, height: 576 },
  });
  page.on("pageerror", (e) => console.log(e.message));
  await page.addInitScript(() => {
    let seed = 1234;
    Math.random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  await page.goto(pathToFileURL(resolve("dist/index.html")).href + "?selftest");
  await page.waitForSelector(".hero");
  await page.keyboard.press("2");
  for (let n = 0; n < 15; n++) {
    await page.keyboard.down("j");
    await page.keyboard.down("l");
    const s = await page.evaluate(() => window.arenaTest.step(95));
    await page.keyboard.up("j");
    await page.keyboard.up("l");
    console.log(
      n + 1,
      s.mode,
      s.kills,
      s.hp,
      Math.round(s.elapsed),
      s.rank.join(""),
    );
    assert.equal(s.wave, n);
    if (s.mode === "end") break;
    const opts = await page.locator(".pick b").allTextContents();
    const priority = [
      "흡혈",
      "불꽃",
      "질풍",
      "번개",
      "숲의",
      "별의",
      "서리",
      "잔상",
    ];
    const pick = priority
      .map((k) => opts.findIndex((o) => o.startsWith(k)))
      .find((i) => i >= 0);
    await page.keyboard.press(String(pick + 1));
  }
  await page.screenshot({ path: "dist/finish.png" });
  assert.match(await page.innerText("#overlay"), /지켜냈습니다/);
} finally {
  await browser.close();
}
