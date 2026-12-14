// npm run check — 빌드된 dist/index.html을 "네트워크 없는 크롬 + file://"로 실제 실행해 검사한다.
// 1) ?selftest로 열어 콘솔의 SELFTEST 결과와 오류를 확인  2) 스크린샷을 dist/check.png에 저장
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
].filter(Boolean);
const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chrome) fail("크롬을 찾지 못했습니다. CHROME_PATH 환경 변수로 경로를 지정하세요.");

const html = resolve("dist/index.html");
if (!existsSync(html)) fail("dist/index.html이 없습니다. 먼저 빌드하세요.");
const url = pathToFileURL(html).href + "?selftest";

const BASE_FLAGS = [
  "--headless=new",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--autoplay-policy=no-user-gesture-required",
  "--host-resolver-rules=MAP * ~NOTFOUND", // 오프라인 흉내: 모든 외부 주소 차단
];

function runChrome(extraFlags, timeoutMs) {
  const profile = mkdtempSync(join(tmpdir(), "chroma-check-"));
  return new Promise((done) => {
    const p = spawn(chrome, [...BASE_FLAGS, `--user-data-dir=${profile}`, ...extraFlags, url]);
    let log = "";
    p.stderr.on("data", (d) => (log += d));
    p.stdout.on("data", (d) => (log += d));
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.on("exit", () => {
      clearTimeout(timer);
      // 크롬이 종료 직후에도 파일을 잡고 있을 수 있다. 임시 폴더라 못 지워도 검사에는 영향이 없다.
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {}
      done(log);
    });
  });
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

// 1) 실제 시간으로 실행(오디오 시계가 흘러야 하므로 가상 시간을 쓰지 않음)
const log = await runChrome(["--enable-logging=stderr", "--v=0", "--remote-debugging-port=0"], 11000);
const errors = log.split("\n").filter((l) => /Uncaught|:ERROR:CONSOLE/.test(l));
const m = log.match(/SELFTEST (\{.*\})/);
if (!m) fail("SELFTEST 결과가 없습니다.\n" + errors.join("\n"));
const r = JSON.parse(m[1]);

const checks = [
  ["오류 없음", errors.length === 0, errors.join(" | ")],
  ["맵 불러옴", String(r.map).includes("불러옴"), r.map],
  ["캐릭터 불러옴", typeof r.player === "number", `x=${r.player}`],
  ["캐릭터 이동", typeof r.player === "number" && r.player > 4, `x=${r.player}`],
  ["충돌 격자 불러옴", String(r.grid).startsWith("충돌 격자 2"), r.grid],
  ["점프함(시작 높이 +1.5m 이상)", r.maxY > 6 + 1.5, `maxY=${r.maxY}`],
  ["바닥에 착지해 있음", r.grounded === true && r.y >= 6, `y=${r.y}, grounded=${r.grounded}`],
  ["추락 재시작 없음(계단 구간)", r.respawns === 0, `respawns=${r.respawns}`],
  ["오디오 실행 중", r.state === "running", r.state],
  ["음 이벤트 발생", Object.values(r.fired).every((n) => n > 0), JSON.stringify(r.fired)],
  ["소리 남", r.rms > 0.01, `rms=${r.rms}`],
  ["클리핑 없음(피크 < 0.95)", r.peak < 0.95, `peak=${r.peak}`],
];
let ok = true;
for (const [name, pass, detail] of checks) {
  console.log(`${pass ? "✓" : "✗"} ${name}  (${detail})`);
  ok &&= pass;
}

// 2) 스크린샷(가상 시간으로 빨리 감기, 오른쪽 이동 중인 장면)
const shot = resolve("dist/check.png");
await runChrome(["--virtual-time-budget=1300", "--window-size=1280,720", `--screenshot=${shot}`], 30000);
console.log(existsSync(shot) ? `✓ 스크린샷  (${shot})` : "✗ 스크린샷 실패");

if (!ok) fail("검사 실패");
console.log("모든 검사 통과");
