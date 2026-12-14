// npm run check — 빌드된 dist/index.html을 "네트워크 없는 크롬 + file://"로 실제 실행해 검사한다.
// 1) ?selftest로 열어 콘솔의 SELFTEST 결과와 오류를 확인  2) 스크린샷을 dist/check.png에 저장
// npm run check -- --snap <이름> [--snap-at <ms>] [--snap-view <스테이지id,x>] : 통과하면 스크린샷을 docs/progress/img/<날짜-시각>_<이름>.png로 남긴다(진행 기록용).
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

const BASE_FLAGS = [
  "--headless=new",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--autoplay-policy=no-user-gesture-required",
  "--host-resolver-rules=MAP * ~NOTFOUND", // 오프라인 흉내: 모든 외부 주소 차단
];

/** 크롬 개발자 프로토콜(CDP)로 지금 화면을 PNG로 저장한다(실제 시간 실행 중에 찍기 위해) */
async function captureScreenshot(port, file) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = pages.find((t) => t.type === "page");
  if (!page) throw new Error("페이지 대상 없음");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, ng) => {
    ws.onerror = ng;
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png" } }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id !== 1) return;
      if (msg.result) writeFileSync(file, Buffer.from(msg.result.data, "base64"));
      ws.close();
      msg.result ? ok() : ng(new Error(JSON.stringify(msg.error)));
    };
  });
}

/**
 * until: 로그에 이 패턴이 나오면 끝낸다(시나리오가 끝났으니 더 기다릴 필요 없음).
 * shots: 실행 시작 후 atMs에 화면을 file로 저장(가상 시간 스크린샷은 큰 HTML에서 로딩이 멈춘 화면을 찍어 실제 시간으로 바꿈).
 */
function runChrome(extraFlags, timeoutMs, until = null, query = "?selftest", shots = []) {
  const profile = mkdtempSync(join(tmpdir(), "chroma-check-"));
  return new Promise((done) => {
    const p = spawn(chrome, [...BASE_FLAGS, `--user-data-dir=${profile}`, ...extraFlags, pathToFileURL(html).href + query]);
    let log = "";
    let shotsStarted = false;
    const shotJobs = [];
    const finish = () => Promise.allSettled(shotJobs).then(() => setTimeout(() => p.kill(), 300));
    p.stderr.on("data", (d) => {
      log += d;
      const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log)?.[1];
      if (port && !shotsStarted) {
        shotsStarted = true;
        for (const s of shots) shotJobs.push(new Promise((r) => setTimeout(r, s.atMs)).then(() => captureScreenshot(port, s.file)).catch((e) => console.error(`스크린샷 실패: ${e}`)));
      }
      if (until && until.test(log)) finish();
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

// 1) 실제 시간으로 실행(오디오 시계가 흘러야 하므로 가상 시간을 쓰지 않음). 같은 실행에서 스크린샷도 찍는다.
// --snap-at <ms>: 실행 시작 후 몇 ms에 찍을지(기본 4500 = 튜토리얼을 달리는 장면, 약 13000 = 결과 화면, 약 15000 = 스테이지 3)
const shot = resolve("dist/check.png");
rmSync(shot, { force: true });
const atIdx = process.argv.indexOf("--snap-at");
const shotAt = atIdx > 0 ? Number(process.argv[atIdx + 1]) : 4500;
const log = await runChrome(["--enable-logging=stderr", "--v=0", "--remote-debugging-port=0", "--window-size=1280,720"], 30000, /SELFTEST_ENCORE /, "?selftest", [{ atMs: shotAt, file: shot }]);
// 테스트 모드(?test): 유예 시간이 지나도 실패하지 않는지(스테이지 2를 바로 열어 가만히 서 있기)
const viewLog = await runChrome(["--enable-logging=stderr", "--v=0"], 40000, /SELFTEST_VIEW /, "?view=offenbach,8&test");
// 음량 검사는 따로(게임을 시작하지 않는 ?audiotest)
const audioLog = await runChrome(["--enable-logging=stderr", "--v=0", "--remote-debugging-port=0"], 40000, /SELFTEST_AUDIO /, "?audiotest");
const errors = log.split("\n").filter((l) => /Uncaught|:ERROR:CONSOLE/.test(l));
const m = log.match(/SELFTEST (\{.*\})/);
if (!m) fail("SELFTEST 결과가 없습니다.\n" + errors.join("\n"));
const r = JSON.parse(m[1]);
const mf = log.match(/SELFTEST_FAIL (\{.*\})/);
const rf = mf ? JSON.parse(mf[1]) : {};
const share = (c) => (c ? c[0] / (c[0] + c[1] + c[2]) : 0);
const ma = audioLog.match(/SELFTEST_AUDIO (\[.*\])/);
const songsAudio = ma ? JSON.parse(ma[1]) : [];
const me = log.match(/SELFTEST_ENCORE (\{.*\})/);
const re = me ? JSON.parse(me[1]) : {};
const mm = log.match(/SELFTEST_MAP (\{.*\})/);
const rm = mm ? JSON.parse(mm[1]) : {};
const ms = log.match(/SELFTEST_SHOP (\{.*\})/);
const rs = ms ? JSON.parse(ms[1]) : {};

const mv = viewLog.match(/SELFTEST_VIEW (\{.*\})/);
const rv = mv ? JSON.parse(mv[1]) : {};
const checks = [
  ["오류 없음", errors.length === 0, errors.join(" | ")],
  ["로딩 5초 이내(클릭해서 시작까지)", r.loadMs > 0 && r.loadMs < 5000, `${r.loadMs}ms`],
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
  ["박자 시각화(활성 타일 박마다 번쩍, HUD 박자 점)", r.maxFlash > 1.3 && r.beatHud, `최대 밝기 ×${r.maxFlash}, 박자 점=${r.beatHud}`],
  ["타이밍 표시(다음 음 링)", r.guideShown > 30, `링 표시 ${r.guideShown}프레임`],
  ["완주 루트 보장(튜토리얼): 봇이 필수 타일을 놓치지 않고 떨어지지 않음", r.routeInfo?.missed === 0 && r.routeInfo?.falls === 0, JSON.stringify(r.routeInfo)],
  ["경로 안내 별(봇 경로에 반 박마다, 곡보다 1마디 앞까지 보임, 먹으면 점수)", r.starsTotal > 20 && r.starsShown > 30 && r.starsGot > 0, `별 ${r.starsTotal}개, 보인 프레임 ${r.starsShown}, 먹은 별 ${r.starsGot}`],
  ["멜로디는 밟아야 울림(자동 연주 꺼짐, 밟을 때마다 그 음)", r.autoMelody === false && r.stepNotes === r.stepHits && r.stepNotes > 0, `autoMelody=${r.autoMelody}, 음 ${r.stepNotes}/밟음 ${r.stepHits}`],
  // 시나리오: x≈15.5(곡 3박)까지 달린 뒤 멈춤 → 첫 두 마디는 연주, 셋째 마디(8박)부터 대기 루프
  ["앞으로 가면 곡 진행(첫 마디를 넘음)", r.songBeat > 4, `songBeat=${r.songBeat}`],
  // 같은 시나리오에서 연주된 마디는 0, 1, (대기 루프로 1 반복) → 활성 색은 1번 마디 색, 바뀐 횟수는 0번과 1번 색이 다르면 1
  ["활성 색 = 지금 마디의 색", r.activeColor === r.firstColors?.[1], `active=${r.activeColor}, 순서=${r.firstColors}`],
  ["색 전환 횟수가 순서표와 일치", r.colorChanges === (r.firstColors?.[0] !== r.firstColors?.[1] ? 1 : 0), `changes=${r.colorChanges}`],
  ["멈추면 곡이 느려지고(템포 < 1) 8박을 넘지 않음, 더 멀어지면 대기 루프", r.songBeat <= 8.01 && (r.heldBars >= 1 || r.gear < 1), `songBeat=${r.songBeat}, 템포 ×${r.gear?.toFixed?.(2)}, heldBars=${r.heldBars}`],
  ["처음 시작은 튜토리얼, 안내가 행동에 따라 진행", r.stageId === "tutorial" && r.tutorialStep >= 2, `stage=${r.stageId}, 단계 ${r.tutorialStep}: ${r.tip}`],
  ["튜토리얼 타일은 골 앞에서 끝남", r.maxTileEnd <= r.goalX, `마지막 타일 끝 ${r.maxTileEnd}, 골 ${r.goalX}`],
  ["구덩이 위 다리 타일은 그 마디 활성 색", r.pitTilesOff === 0, `다리 타일 ${r.pitTiles}개, 어긋남 ${r.pitTilesOff}`],
  ["활성 색 타일을 밟으면 점수", r.score > 0 && r.combo > 0, `score=${r.score}, combo=${r.combo}, perfects=${r.perfects}, breaks=${r.breaks}`],
  ["유예 시간엔 실패선 0, 이후엔 오름", r.failLine === 0 && r.failLineAfter > 0, `failLine=${r.failLine}, 유예+20초=${r.failLineAfter}`],
  ["유예 시간 안에 실패하지 않음", r.stage === "play" && r.failures === 0, `stage=${r.stage}, failures=${r.failures}`],
  ["클리어하면 결과 화면과 공명석", rs.panelShown === true && rs.gained > 0, ms ? `panel=${rs.panelShown}, 공명석 +${rs.gained}` : "SELFTEST_SHOP 없음"],
  ["상점 구매가 저장됨(localStorage)", rs.storedRed === 1 && rs.storedStones === rs.afterBuy && rs.afterBuy < rs.gained, `빨강 Lv=${rs.storedRed}, 공명석 ${rs.gained}→${rs.afterBuy}, 저장 ${rs.storedStones}`],
  ["튜토리얼 클리어 → 다음 스테이지로", rs.hasNext && rs.stageAfter === "mozart" && rs.colorsAfter?.reduce((a, b) => a + b, 0) >= 40 && rs.tutorialDone === true && rs.stage === "play" && rs.panelHidden, `next=${rs.hasNext}, stage=${rs.stageAfter}(타일 ${rs.colorsAfter?.reduce((a, b) => a + b, 0)}개), tutorialDone=${rs.tutorialDone}`],
  ["업그레이드 반영: 빨강 비율 증가, 활성 색 보장 유지", share(rs.colorsAfter) > share(rs.colorsBefore) && rs.barsMissingActive === 0, `빨/노/파 ${rs.colorsBefore}→${rs.colorsAfter}, 누락 마디 ${rs.barsMissingActive}`],
  ["모든 곡 음량: 피크 < 0.95, 소리 남(오프라인 렌더링, 1.5배)", songsAudio.length >= 4 && songsAudio.every((x) => x.peak < 0.95 && x.rms > 0.01), songsAudio.map((x) => `${x.id} ${x.peak}/${x.rms}`).join(", ") || "SELFTEST_AUDIO 없음"],
  ["스테이지 3 앙코르로 맵 전환(밤의 숲, 그리그 ×1.25)", rm.stageId === "grieg-encore" && rm.bpm === 130 && rm.mapId === "witch" && String(rm.mapStatus).includes("마녀의 숲") && rm.night === true && rm.song === "grieg" && rm.tiles >= 40 && rm.barsMissingActive === 0 && rm.bodyX < 6, mm ? `${rm.stageId} ${rm.bpm}BPM, ${rm.mapStatus}, 밤=${rm.night}, 곡=${rm.song}, 타일 ${rm.tiles}, 누락 마디 ${rm.barsMissingActive}, x=${rm.bodyX}` : "SELFTEST_MAP 없음"],
  ["앙코르 클리어: 공명석 2배, 앙코르 다시 버튼, 마지막 스테이지라 다음 없음", re.stage === "cleared" && re.gained > 0 && re.gained === re.expected && String(re.encoreButton).includes("앙코르 다시") && re.nextButton === false, me ? `공명석 +${re.gained}(기대 ${re.expected}), 버튼 "${re.encoreButton}", 다음=${re.nextButton}` : "SELFTEST_ENCORE 없음"],
  ["실패선 아래면 실패 후 처음부터 재시작", rf.failures === 1 && rf.stage === "play" && rf.score === 0 && rf.breaks === 0 && rf.x < 10 && rf.songBeat < 4, mf ? `failures=${rf.failures}, stage=${rf.stage}, score=${rf.score}, x=${rf.x}, songBeat=${rf.songBeat}` : "SELFTEST_FAIL 없음"],
  // 팩 이펙트: 자동 플레이 점프마다 jump_ring(fx_events의 jump_start), 활성 타일 착지마다 hit_spark
  ["점프·착지 이펙트(팩 VFX 시트)", r.fxSpawned >= r.stepHits + 1, `이펙트 ${r.fxSpawned}개, 밟은 타일 ${r.stepHits}`],
  // 클리어 연출: witch_cast_a의 fx_events(손 빛 → 타격 시점 마법탄 → 끝에서 폭발) 3개, 이어서 엄지
  ["클리어 연출(주문 이펙트 3개 → 엄지 동작)", re.fxClear >= 3 && re.celebrated === true, me ? `이펙트 ${re.fxClear}개, 엄지=${re.celebrated}` : "SELFTEST_ENCORE 없음"],
  ["점수 팝업(밟은 타일마다 +점수)", r.popCount >= r.stepHits && r.stepHits > 0, `팝업 ${r.popCount}개, 밟은 타일 ${r.stepHits}`],
  ["HUD: 지금 색 표시, 디버그 정보는 ?debug에서만", r.hudColor === true && r.hudDebug === false, `색 칩=${r.hudColor}, 디버그=${r.hudDebug}`],
  // 악기 레이어 보상: 위험(실패선 근처) = 화음 빠짐·어두움, 콤보 8+ = 밝음, 유예 시간엔 위험 없음, 위험이 쾌조보다 먼저
  ["분위기 규칙(위험/보통/쾌조)", JSON.stringify(r.moodSamples) === JSON.stringify(["danger", "normal", "hot", "normal", "danger"]) && r.mood === "normal" && r.chordOn === true, `표본 ${r.moodSamples}, 지금 ${r.mood}, 화음=${r.chordOn}`],
  ["재시작하면 분위기 보통, 화음 다시 켜짐", rf.mood === "normal" && rf.chordOn === true, mf ? `mood=${rf.mood}, 화음=${rf.chordOn}` : "SELFTEST_FAIL 없음"],
  ["스테이지 3: 세 색 동작이 켜지고 파랑 기둥, 연습 구간은 파랑", rm.pillars > 0 && JSON.stringify(rm.mechanics) === JSON.stringify(["red", "yellow", "blue"]) && rm.practice?.every((c) => c === "blue"), mm ? `기둥 ${rm.pillars}개, 동작 ${rm.mechanics}, 연습 ${rm.practice}` : "SELFTEST_MAP 없음"],
  ["테스트 모드(?test): 실패선 0, 유예 뒤에도 실패·위험 연출 없음", rv.stageId === "offenbach" && rv.stage === "play" && rv.failures === 0 && rv.failLine === 0 && rv.runTime > 11.4 && rv.mood !== "danger", mv ? `${rv.stageId} ${rv.runTime}초, stage=${rv.stage}, 실패 ${rv.failures}, 실패선 ${rv.failLine}, ${rv.mood}` : "SELFTEST_VIEW 없음"],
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
const play = spawnSync("npm run play --silent", { encoding: "utf8", shell: true });
const playLast = (play.stdout || "").trim().split("\n").pop();
console.log(`${play.status === 0 ? "✓" : "✗"} 플레이 봇 전 스테이지 통과  (${play.status === 0 ? playLast : (play.stdout + play.stderr).slice(-800)})`);
ok &&= play.status === 0;

// 1-2b) 자동 박자 맞춤: 놓치거나 떨어져도 곡이 몇 마디 안에 플레이어 위치로 다시 맞는지
const sync = spawnSync("npm run sync --silent", { encoding: "utf8", shell: true });
const syncLast = (sync.stdout || "").trim().split("\n").pop();
console.log(`${sync.status === 0 ? "✓" : "✗"} 엇박 복구(시나리오)  (${sync.status === 0 ? syncLast : (sync.stdout + sync.stderr).slice(-800)})`);
ok &&= sync.status === 0;

// 1-3) 밸런스 시뮬레이터: 스테이지별 실패선이 목표 통과율(실수 2번 ≥85%, 4번 ≤20%) 안인지
const sim = spawnSync("npm run sim --silent", { encoding: "utf8", shell: true });
const simLines = (sim.stdout || "").trim().split("\n");
console.log(`${sim.status === 0 ? "✓" : "✗"} 실패선 밸런스(시뮬레이터)  (${sim.status === 0 ? simLines.filter((l) => /배율/.test(l)).map((l) => l.split("|")[1]?.trim()).join(" / ") : (sim.stdout + sim.stderr).slice(-800)})`);
ok &&= sim.status === 0;

console.log(existsSync(shot) ? `✓ 스크린샷  (${shot})` : "✗ 스크린샷 실패");

if (!ok) fail("검사 실패");
console.log("모든 검사 통과");

const snapIdx = process.argv.indexOf("--snap");
// --snap-view <스테이지id,x>: 진행 기록 이미지를 자가 검사 대신 ?view=로 연 장면(그 스테이지의 x 위치)에서 찍는다
const viewIdx = process.argv.indexOf("--snap-view");
if (snapIdx > 0 && viewIdx > 0) {
  rmSync(shot, { force: true });
  await runChrome(["--remote-debugging-port=0", "--window-size=1280,720"], shotAt + 3000, null, `?view=${process.argv[viewIdx + 1]}`, [{ atMs: shotAt, file: shot }]);
}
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
