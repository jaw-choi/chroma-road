// npm run check — 빌드된 dist/index.html을 "네트워크 없는 크롬 + file://"로 실제 실행해 검사한다.
// 1) ?selftest로 열어 콘솔의 SELFTEST 결과와 오류를 확인  2) 스크린샷을 dist/check.png에 저장
// npm run check -- --snap <이름> [--snap-at <ms>] : 통과하면 스크린샷을 docs/progress/img/<날짜-시각>_<이름>.png로 남긴다(진행 기록용).
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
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

/** until: 로그에 이 패턴이 나오면 바로 끝낸다(시나리오가 끝났으니 더 기다릴 필요 없음) */
function runChrome(extraFlags, timeoutMs, until = null) {
  const profile = mkdtempSync(join(tmpdir(), "chroma-check-"));
  return new Promise((done) => {
    const p = spawn(chrome, [...BASE_FLAGS, `--user-data-dir=${profile}`, ...extraFlags, url]);
    let log = "";
    p.stderr.on("data", (d) => {
      log += d;
      if (until && until.test(log)) setTimeout(() => p.kill(), 300);
    });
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
const log = await runChrome(["--enable-logging=stderr", "--v=0", "--remote-debugging-port=0"], 25000, /SELFTEST_SHOP /);
const errors = log.split("\n").filter((l) => /Uncaught|:ERROR:CONSOLE/.test(l));
const m = log.match(/SELFTEST (\{.*\})/);
if (!m) fail("SELFTEST 결과가 없습니다.\n" + errors.join("\n"));
const r = JSON.parse(m[1]);
const mf = log.match(/SELFTEST_FAIL (\{.*\})/);
const rf = mf ? JSON.parse(mf[1]) : {};
const share = (c) => (c ? c[0] / (c[0] + c[1] + c[2]) : 0);
const ms = log.match(/SELFTEST_SHOP (\{.*\})/);
const rs = ms ? JSON.parse(ms[1]) : {};

const checks = [
  ["오류 없음", errors.length === 0, errors.join(" | ")],
  ["맵 불러옴", String(r.map).includes("불러옴"), r.map],
  ["캐릭터 불러옴", typeof r.player === "number", `x=${r.player}`],
  ["캐릭터 이동", typeof r.player === "number" && r.player > 8, `x=${r.player}`],
  ["충돌 격자 불러옴", String(r.grid).startsWith("충돌 격자 2"), r.grid],
  ["점프함(시작 높이 +1.5m 이상)", r.maxY > 6 + 1.5, `maxY=${r.maxY}`],
  ["바닥에 착지해 있음", r.grounded === true && r.y >= 6, `y=${r.y}, grounded=${r.grounded}`],
  ["추락 재시작 없음(계단 구간)", r.respawns === 0, `respawns=${r.respawns}`],
  // 첫 시작은 튜토리얼: 캐논 멜로디 16음/루프(64m) × 튜토리얼 구간 약 59m
  ["악보 타일 생성(멜로디 음마다 1개)", r.tiles >= 12, `tiles=${r.tiles}, 빨/노/파=${r.tileColors}`],
  ["마디마다 활성 색 타일 보장", r.barsMissingActive === 0, `없는 마디 ${r.barsMissingActive}개`],
  ["활성 색 타일을 밟아 드럼 울림(자동 플레이)", r.stepHits > 0, `stepHits=${r.stepHits}`],
  // 시나리오: 2.4초 달린 뒤 x≈16.7(곡 3.6박)에서 멈춤 → 첫 두 마디는 연주, 셋째 마디(8박)부터 대기 루프
  ["앞으로 가면 곡 진행(2마디)", r.songBeat >= 7.99, `songBeat=${r.songBeat}`],
  // 같은 시나리오에서 연주된 마디는 0, 1, (대기 루프로 1 반복) → 활성 색은 1번 마디 색, 바뀐 횟수는 0번과 1번 색이 다르면 1
  ["활성 색 = 지금 마디의 색", r.activeColor === r.firstColors?.[1], `active=${r.activeColor}, 순서=${r.firstColors}`],
  ["색 전환 횟수가 순서표와 일치", r.colorChanges === (r.firstColors?.[0] !== r.firstColors?.[1] ? 1 : 0), `changes=${r.colorChanges}`],
  ["멈추면 곡이 8박에서 멈추고 대기 루프", r.heldBars >= 1 && r.songBeat <= 8.01, `songBeat=${r.songBeat}, heldBars=${r.heldBars}`],
  ["처음 시작은 튜토리얼, 안내가 행동에 따라 진행", r.stageId === "tutorial" && r.tutorialStep >= 2, `stage=${r.stageId}, 단계 ${r.tutorialStep}: ${r.tip}`],
  ["튜토리얼 타일은 골 앞에서 끝남", r.maxTileEnd <= r.goalX, `마지막 타일 끝 ${r.maxTileEnd}, 골 ${r.goalX}`],
  ["구덩이 위 다리 타일은 그 마디 활성 색", r.pitTilesOff === 0, `다리 타일 ${r.pitTiles}개, 어긋남 ${r.pitTilesOff}`],
  ["활성 색 타일을 밟으면 점수", r.score > 0 && r.combo > 0, `score=${r.score}, combo=${r.combo}, perfects=${r.perfects}, breaks=${r.breaks}`],
  ["유예 시간엔 실패선 0, 이후엔 오름", r.failLine === 0 && r.failLineAfter > 0, `failLine=${r.failLine}, 유예+20초=${r.failLineAfter}`],
  ["유예 시간 안에 실패하지 않음", r.stage === "play" && r.failures === 0, `stage=${r.stage}, failures=${r.failures}`],
  ["클리어하면 결과 화면과 공명석", rs.panelShown === true && rs.gained > 0, ms ? `panel=${rs.panelShown}, 공명석 +${rs.gained}` : "SELFTEST_SHOP 없음"],
  ["상점 구매가 저장됨(localStorage)", rs.storedRed === 1 && rs.storedStones === rs.afterBuy && rs.afterBuy < rs.gained, `빨강 Lv=${rs.storedRed}, 공명석 ${rs.gained}→${rs.afterBuy}, 저장 ${rs.storedStones}`],
  ["튜토리얼 클리어 → 다음 스테이지로", rs.hasNext && rs.stageAfter === "canon" && rs.colorsAfter?.reduce((a, b) => a + b, 0) >= 40 && rs.tutorialDone === true && rs.stage === "play" && rs.panelHidden, `next=${rs.hasNext}, stage=${rs.stageAfter}(타일 ${rs.colorsAfter?.reduce((a, b) => a + b, 0)}개), tutorialDone=${rs.tutorialDone}`],
  ["업그레이드 반영: 빨강 비율 증가, 활성 색 보장 유지", share(rs.colorsAfter) > share(rs.colorsBefore) && rs.barsMissingActive === 0, `빨/노/파 ${rs.colorsBefore}→${rs.colorsAfter}, 누락 마디 ${rs.barsMissingActive}`],
  ["실패선 아래면 실패 후 처음부터 재시작", rf.failures === 1 && rf.stage === "play" && rf.score === 0 && rf.breaks === 0 && rf.x < 10 && rf.songBeat < 4, mf ? `failures=${rf.failures}, stage=${rf.stage}, score=${rf.score}, x=${rf.x}, songBeat=${rf.songBeat}` : "SELFTEST_FAIL 없음"],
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

// 1-2) 플레이 봇(Node): 모든 스테이지를 음악에 맞춰 끝까지, 실패선 위로 통과하는지
const play = spawnSync("npm", ["run", "play", "--silent"], { encoding: "utf8", shell: true });
const playLast = (play.stdout || "").trim().split("\n").pop();
console.log(`${play.status === 0 ? "✓" : "✗"} 플레이 봇 전 스테이지 통과  (${play.status === 0 ? playLast : (play.stdout + play.stderr).slice(-800)})`);
ok &&= play.status === 0;

// 2) 스크린샷(가상 시간으로 빨리 감기, 오른쪽 이동 중인 장면)
const shot = resolve("dist/check.png");
// --snap-at <ms>: selftest 시나리오의 다른 시점을 찍고 싶을 때(예: 10300 = 클리어 결과 화면)
const atIdx = process.argv.indexOf("--snap-at");
const budget = atIdx > 0 ? Number(process.argv[atIdx + 1]) : 1300;
await runChrome([`--virtual-time-budget=${budget}`, "--window-size=1280,720", `--screenshot=${shot}`], 30000);
console.log(existsSync(shot) ? `✓ 스크린샷  (${shot})` : "✗ 스크린샷 실패");

if (!ok) fail("검사 실패");
console.log("모든 검사 통과");

const snapIdx = process.argv.indexOf("--snap");
if (snapIdx > 0 && existsSync(shot)) {
  const name = process.argv[snapIdx + 1] ?? "snap";
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  mkdirSync("docs/progress/img", { recursive: true });
  const dest = `docs/progress/img/${stamp}_${name}.png`;
  copyFileSync(shot, dest);
  console.log(`✓ 진행 기록 이미지  (${dest})`);
}
