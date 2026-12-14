import * as THREE from "three";
import { Conductor, measureSong } from "./audio/conductor";
import { TRACKS, type TrackId } from "./music/types";
import { loadSideMap, type SideMapInfo } from "./world/sideMap";
import { Character } from "./actors/character";
import { Effects } from "./fx/effects";
import { MOVES, STAR } from "./data/balance";
import { fixRoute, type Star } from "./game/routeBot";
import { BEAT_FX, CAMERA, COLOR_RULE, FAIL_LINE, PLAYER, PROGRESSION, SCORE, SCORE_MAP, STEP_DRUM } from "./data/balance";
import { failLineAt, HAND_LABEL, ScoreKeeper } from "./game/scoring";
import { buy, canBuy, colorWeights, loadSave, scoreRules, stonesFor, storeSave, upgradeCost, UPGRADES, type UpgradeId } from "./game/save";
import { ENCORE, RESPAWN_BACK, RESULT_DELAY_SEC, SHOP, TEST_MODE_DEFAULT } from "./data/balance";
import { ENCORES, STAGES } from "./game/stages";
import { advanceTutorial, MOVE_TIPS, TUTORIAL_STEPS } from "./game/tutorial";
import { moodOf, type Mood } from "./game/mood";
import { MAPS, type MapId } from "./world/maps";
import { alsoColor, buildScoreTiles, buildTileMeshes, metersPerBeat, TilePlatforms, type ScoreTile, type TileColor, type TileMeshes } from "./world/scoreTiles";
import { makeColorSchedule, stageSchedule } from "./game/colorSchedule";
import { KICK, SNARE } from "./music/types";
import blockAtlasUrl from "@pack/Maps/blocks/block_atlas.png?url";
import { PlatformerBody } from "./actors/platformer";
import { LaneGrid } from "./world/voxel";
import witchGlbUrl from "@pack/Characters/nino_witch/nino_witch.glb?url";
import witchAnims from "@pack/Characters/nino_witch/nino_witch_anims.json";
import evermoreGlb from "@pack/Maps/evermore_side/map_evermore_side.glb?url";
import evermoreVoxels from "@pack/Maps/evermore_side/map_evermore_side_voxels.bin.gz?url";
import sandsGlb from "@pack/Maps/sands_side/map_sands_side.glb?url";
import sandsVoxels from "@pack/Maps/sands_side/map_sands_side_voxels.bin.gz?url";
import witchMapGlb from "@pack/Maps/witch_side/map_witch_side.glb?url";
import witchMapVoxels from "@pack/Maps/witch_side/map_witch_side_voxels.bin.gz?url";

// 12/14 프로토타입: 성길 맵 + 위치 캐릭터(←→ 이동, Space/↑ 점프, 복셀 충돌, 추락 시 재시작)를 단일 HTML에서 표시하고,
// 캐논을 WebAudio로 연주한다. 멜로디 음마다 타일을 하나 깔고(높이 = 음높이, 색 = 확률표), 밟으면 그 멜로디 음과 색 드럼이 울린다.
// 곡은 플레이어 위치로 진행된다: 멈추면 드럼·베이스 대기 루프, 앞서 가면 마디 경계에서 템포 기어(1.0/1.25/1.5배).
// 마디마다 활성 색(가중치 랜덤) 하나만 밟을 수 있고, 마디 마지막 박에 다음 색이 깜빡여 예고한다.
// 활성 색 타일을 밟으면 점수(콤보·족보·Perfect 배수), 놓치거나 떨어지면 벌점. 시간에 따라 오르는 실패선보다 낮아지면 처음부터.
const MAP_ASSETS: Record<MapId, { glb: string; voxels: string }> = {
  evermore: { glb: evermoreGlb, voxels: evermoreVoxels },
  sands: { glb: sandsGlb, voxels: sandsVoxels },
  witch: { glb: witchMapGlb, voxels: witchMapVoxels },
};
let MAP: SideMapInfo = MAPS.evermore; // 지금 스테이지의 맵(loadMap이 바꾼다)
const TRACK_LABEL: Record<TrackId, string> = { bass: "베이스", chord: "화음", melody: "멜로디", drums: "드럼" };

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe3f2);
// 맵 json: 카메라는 +z 쪽에서 -z 방향을 본다(오른쪽 = +x). 플레이 줄은 z = lane_z.
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
let camX = MAP.spawn[0];
let camY = MAP.spawn[1];
// 맵은 unlit이라 조명이 필요 없고, 캐릭터(Standard 재질)만 이 조명을 받는다.
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(-5, 10, 8);
scene.add(sun);
const fx = new Effects(scene);
const TILE_TINT: Record<TileColor, number> = { red: 0xff8a7a, yellow: 0xffe27a, blue: 0x8ac4ff };
/** 동작의 타격 시점(초, 팩 애니 표의 hit_time_sec) */
const hitTime = (name: string) => witchAnims.animations.find((a) => a.name === name)?.hit_time_sec ?? 0;
const clipSec = (name: string) => witchAnims.animations.find((a) => a.name === name)?.duration_sec ?? 0;
let celebrated = false;
let lastSafeX = MAP.spawn[0]; // 마지막으로 지면(타일 아님)에 서 있던 x. 구덩이 목록 밖에서 떨어지면 여기서 다시 시작
const moveCount = { bounce: 0, dash: 0, wall: 0 }; // 검증용: 색 동작을 쓴 횟수 // 클리어 연출(주문 → 엄지)을 엄지까지 넘겼는지

const FACE_RIGHT = MAP.spawn[3]; // 맵 json의 시작 방향(+x를 봄)
let player: Character | null = null;
let body: PlatformerBody | null = null;
let respawns = 0;
let maxY = MAP.spawn[1];
const keys = new Set<string>();
let jumpQueued = false; // 다음 물리 갱신에서 '새로 누름'으로 처리
let dashQueued = false;
const isJumpKey = (k: string) => k === " " || k === "ArrowUp";
const isDashKey = (k: string) => k === "Shift" || k === "x" || k === "X";
addEventListener("keydown", (e) => {
  if (isJumpKey(e.key) && !e.repeat) jumpQueued = true;
  if (isDashKey(e.key) && !e.repeat) dashQueued = true;
  keys.add(e.key);
});
addEventListener("keyup", (e) => keys.delete(e.key));

let gridStatus = "충돌 격자 불러오는 중";
/** 악보 첫 박이 놓이는 x. 플레이어 위치 → 곡의 박 위치 변환 기준 */
const scoreStartX = () => MAP.spawn[0] + SCORE_MAP.startOffset;
let tiles: ScoreTile[] = [];
let stepHits = 0;
let maxFlash = 1; // 검증용: 박 펄스로 타일이 가장 밝아진 배율
let stepNotes = 0; // 밟아서 울린 멜로디 음 수
let platforms: TilePlatforms | null = null;
let tileMeshes: TileMeshes | null = null;
const COLOR_SCHEDULE_BARS = 64;
const save = loadSave();
let colorSchedule = makeColorSchedule(COLOR_SCHEDULE_BARS, colorWeights(save), COLOR_RULE.seed);
const COLOR_LABEL: Record<TileColor, string> = { red: "빨강", yellow: "노랑", blue: "파랑" };
let activeColor: TileColor | null = null;
let prevColor: TileColor | null = null; // 직전 마디의 활성 색(마디 경계 여유용)
let colorChanges = 0;
let onGridHits = 0; // 격자에 0.03초 이내로 맞춘 착지 수
let keeper = new ScoreKeeper(scoreRules(save));
let stageIdx = save.tutorialDone ? 1 : 0; // 처음이면 튜토리얼부터
let encoreMode = false; // 클리어한 스테이지를 앙코르(템포 1.25배, 공명석 2배)로 하는 중
const curStage = () => (encoreMode ? ENCORES[STAGES[stageIdx].id] : STAGES[stageIdx]);
const goalX = () => curStage().goalX ?? MAP.side.goal_x;
/** 이번 스테이지의 실패선(스테이지 배율 반영) */
const stageFail = () => ({ ...FAIL_LINE, rate: FAIL_LINE.rate * curStage().failScale, accel: FAIL_LINE.accel * curStage().failScale });
let tutorialStep = 0;
let falls = 0;
const scored = new Set<number>(); // 점수를 받은 타일(같은 타일을 거듭 밟아 점수를 벌지 못하게)
let nextToResolve = 0; // 아직 지나치지 않은 첫 타일(tiles는 x 순서)
let runStart = 0; // 이번 시도의 시작 시각(AudioContext 초). 실패선은 이때부터 오른다
let stage: "play" | "failed" | "cleared" = "play";
let failures = 0;
let laneGrid: LaneGrid | null = null;
let tilesWeightsKey = ""; // 지금 타일을 만든 스테이지와 가중치. 바뀌면 다시 만든다

// 골 표시: 반투명 빛기둥
const goalBeam = new THREE.Mesh(new THREE.BoxGeometry(1, 14, 1), new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.45, depthWrite: false }));
scene.add(goalBeam);

// 타이밍 표시: 다음 음 링 — 다음에 밟을 활성 색 타일 위에서 줄어들어, 그 음의 박에 타일 크기가 된다
const guideRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
guideRing.renderOrder = 10;
scene.add(guideRing);
let guideShown = 0; // 검증용: 다음 음 링을 보인 프레임 수

/** 다음 음 링을 옮긴다 */
function updateGuide() {
  guideRing.visible = false;
  if (!conductor || conductor.songBar < 0 || stage !== "play" || !activeColor) return;
  const beat = conductor.beat;
  const z = MAP.side.lane_z + 0.6; // 타일 앞쪽(카메라 쪽)
  // 다음 음: 아직 점수를 안 받았고, 그 마디의 활성 색이고, 박이 아직 안 지난(반 박 여유) 첫 타일
  const B = PROGRESSION.beatsPerBar;
  let next: ScoreTile | null = null;
  for (const t of tiles) {
    if (scored.has(t.id) || t.beat < beat - 0.5) continue;
    if (t.color !== colorSchedule[Math.floor(t.beat / B) % COLOR_SCHEDULE_BARS]) continue;
    if (!next || t.beat < next.beat) next = t;
  }
  if (!next || next.beat - beat > BEAT_FX.guideBeats) return;
  const k = Math.max(0, next.beat - beat) / BEAT_FX.guideBeats; // 1 → 0
  guideRing.visible = true;
  guideRing.position.set(next.x0 + next.len / 2, next.y + 1.05, z);
  guideRing.scale.setScalar(1 + k * (BEAT_FX.guideScale - 1));
  const mat = guideRing.material as THREE.MeshBasicMaterial;
  mat.color.setHex(TILE_TINT[next.color]);
  mat.opacity = 0.35 + 0.6 * (1 - k);
  guideShown++;
}

// 경로 안내 별: 봇(src/game/routeBot.ts)이 곡에 맞춰 이 코스를 달린 길에 반 박마다 하나. 곡 위치보다 1마디 앞까지만
// 박에 맞춰 하나씩 나타나서, 따라가면 다음 타일에 박자 맞춰 닿는다. 먹으면 반짝 소리 + 작은 점수(놓쳐도 벌점 없음)
let stars: Star[] = [];
let routeInfo = { missed: -1, falls: -1, recolored: 0 }; // 검증용: 완주 루트 보정 결과
const starGot = new Set<number>();
let starMesh: THREE.InstancedMesh | null = null;
let starsShown = 0; // 검증용: 별이 하나라도 보인 프레임 수
const starGeo = (() => {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.18 : 0.42;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(sh);
})();
const starMat = new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, depthWrite: false, side: THREE.DoubleSide });

function rebuildStars() {
  if (starMesh) scene.remove(starMesh);
  starMesh = new THREE.InstancedMesh(starGeo, starMat, Math.max(1, stars.length));
  starMesh.renderOrder = 9;
  starMesh.frustumCulled = false;
  scene.add(starMesh);
}

const starM = new THREE.Matrix4();
const starQ = new THREE.Quaternion();
const starS = new THREE.Vector3();
const starP = new THREE.Vector3();
const ZAXIS = new THREE.Vector3(0, 0, 1);
function updateStars(timeSec: number) {
  if (!starMesh) return;
  const playing = !!conductor && conductor.songBar >= 0 && stage === "play";
  const beat = playing ? conductor!.beat : -Infinity;
  const z = MAP.side.lane_z + 0.6;
  let shown = 0;
  for (let i = 0; i < stars.length; i++) {
    const st = stars[i];
    // 나타나기: 곡 위치 + showAheadBeats에 닿으면 반 박 동안 커진다(살짝 튀어 오름)
    const a = playing && !starGot.has(i) && st.x > (body?.x ?? 0) - 3 ? THREE.MathUtils.clamp((beat + STAR.showAheadBeats - st.beat) / 0.5, 0, 1) : 0;
    if (a > 0 && body && Math.hypot(st.x - body.x, st.y - (body.y + PLAYER.height / 2)) < STAR.pickRadius) {
      starGot.add(i);
      keeper.bonus(STAR.points);
      conductor!.hit((time, out) => conductor!.synth.chime(time, out), STEP_DRUM.gridPerBeat, STEP_DRUM.maxDelaySec);
      fx.spawn("sparkle", new THREE.Vector3(st.x, st.y, z), 1, { dur: 0.4 });
    }
    const sc = starGot.has(i) ? 0 : a < 1 ? a * 1.25 : 1 + 0.12 * Math.sin(timeSec * 6 + i);
    if (sc > 0) shown++;
    starQ.setFromAxisAngle(ZAXIS, timeSec * 1.5 + i);
    starM.compose(starP.set(st.x, st.y, z), starQ, starS.setScalar(Math.max(sc, 1e-4)));
    starMesh.setMatrixAt(i, starM);
  }
  starMesh.instanceMatrix.needsUpdate = true;
  if (shown) starsShown++;
}

/** 저장된 업그레이드의 색 가중치로 활성 색 순서와 타일 색을 (다시) 뽑는다 */
async function rebuildTiles() {
  const w = colorWeights(save);
  const key = curStage().id + JSON.stringify(w);
  if (!laneGrid || key === tilesWeightsKey) return;
  tilesWeightsKey = key;
  colorSchedule = stageSchedule(COLOR_SCHEDULE_BARS, w, COLOR_RULE.seed, curStage().moves, MOVES.practiceBars);
  tiles = buildScoreTiles(curStage().song, laneGrid, scoreStartX(), goalX() - SCORE_MAP.endMargin, colorSchedule, w, curStage().moves);
  // 완주 루트 보장: 봇이 필수 타일을 순서대로 밟아 보고, 이어서 못 밟는 타일은 색을 바꾼다. 그 루트가 별 경로
  const route = fixRoute(curStage(), { grid: laneGrid, tiles, schedule: colorSchedule, startX: scoreStartX(), goalX: goalX() });
  stars = route.stars;
  routeInfo = { missed: route.missed.length, falls: route.result.falls, recolored: route.recolored };
  platforms!.mechanics = new Set(curStage().moves);
  goalBeam.position.set(goalX(), (laneGrid.groundTop(Math.floor(goalX())) ?? 6) + 7, MAP.side.lane_z);
  platforms!.tiles = tiles;
  const m = await buildTileMeshes(tiles, blockAtlasUrl);
  if (tileMeshes) {
    scene.remove(tileMeshes.group);
    tileMeshes.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const mat of Object.values(tileMeshes.materials)) { mat.map?.dispose(); mat.dispose(); }
  }
  tileMeshes = m;
  scene.add(m.group);
  rebuildStars();
}

let mapStatus = "맵 불러오는 중";
let mapId: MapId | null = null;
let mapGroup: THREE.Group | null = null;
const mapCache = new Map<MapId, Promise<{ group: THREE.Group; grid: LaneGrid }>>();

/** 스테이지의 맵(화면 GLB + 충돌 격자)으로 바꾼다. 한 번 불러온 맵은 다시 쓴다. */
async function loadMap(id: MapId) {
  if (id === mapId) return;
  if (!mapCache.has(id)) {
    const info = MAPS[id];
    mapCache.set(id, Promise.all([loadSideMap(MAP_ASSETS[id].glb), LaneGrid.load(MAP_ASSETS[id].voxels, info.size_xyz, info.side.lane_z)]).then(([group, grid]) => ({ group, grid })));
  }
  try {
    const { group, grid } = await mapCache.get(id)!;
    if (mapGroup) scene.remove(mapGroup);
    scene.add(group);
    mapGroup = group;
    mapId = id;
    MAP = MAPS[id];
    laneGrid = grid;
    platforms ??= new TilePlatforms([]);
    body = new PlatformerBody(MAP.spawn[0], MAP.spawn[1], grid, platforms);
    scene.background = new THREE.Color(MAP.night ? 0x1c2340 : 0xbfe3f2);
    tilesWeightsKey = ""; // 맵이 바뀌면 타일을 다시 깐다
    let meshes = 0;
    group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    mapStatus = `맵 ${MAP.side.name} 불러옴 (메시 ${meshes}개)`;
    gridStatus = `충돌 격자 ${grid.width}×${grid.height}`;
  } catch (err) {
    mapStatus = `맵 불러오기 실패: ${err}`;
    console.error(err);
  }
}

const characterReady = Character.load(witchGlbUrl, witchAnims.default_weapons)
  .then((c) => {
    player = c;
    c.root.position.set(MAP.spawn[0], MAP.spawn[1], MAP.side.lane_z);
    c.root.rotation.y = FACE_RIGHT;
    c.play("idle");
    scene.add(c.root);
  })
  .catch((err) => console.error(err));

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

let conductor: Conductor | null = null;
const fired = Object.fromEntries(TRACKS.map((t) => [t, 0])) as Record<TrackId, number>;
const hud = document.getElementById("hud")!;
const banner = document.getElementById("banner")!;
const meterScore = document.getElementById("meter-score")!;
const meterFail = document.getElementById("meter-fail")!;
const panel = document.getElementById("panel")!;
const tip = document.getElementById("tip")!;
const debugHud = new URLSearchParams(location.search).has("debug");
/** 테스트 모드: 실패선이 0이라 실패하지 않는다. 골까지 가기만 하면 클리어(스테이지·동작 확인용).
 * ?test로 켜고, 개발 중엔 기본으로 켜져 있다(TEST_MODE_DEFAULT). ?real이나 자가 검사(?selftest)는 실제 규칙 */
const query = new URLSearchParams(location.search);
const testMode = query.has("test") || (TEST_MODE_DEFAULT && !query.has("real") && !query.has("selftest"));
let popCount = 0; // 검증용: 띄운 점수 팝업 수

/** 플레이어 머리 위에 떠올랐다 사라지는 글자(점수, Perfect, 족보, 실수) */
function popup(text: string, cls: string) {
  if (!body) return;
  const p = new THREE.Vector3(body.x, body.y + 2.2, MAP.side.lane_z).project(camera);
  const el = document.createElement("div");
  el.className = `pop ${cls}`;
  el.textContent = text;
  el.style.left = `${((p.x + 1) / 2) * innerWidth}px`;
  el.style.top = `${((1 - p.y) / 2) * innerHeight}px`;
  el.addEventListener("animationend", () => el.remove());
  document.body.appendChild(el);
  popCount++;
}

const runTime = () => (conductor ? conductor.ctx.currentTime - runStart : 0);
const failLineNow = () => (testMode ? 0 : failLineAt(runTime(), stageFail()));

// 리소스를 모두 불러온 뒤에만 시작할 수 있다. 위치 정보 없이 곡이 시작되면 첫 마디가 대기 루프로 흘러가기 때문.
const startEl = document.getElementById("start")!;
let loadMs = 0; // 페이지를 연 뒤 시작할 수 있게 되기까지(ms)
const ready = Promise.all([loadMap(curStage().map).then(rebuildTiles), characterReady, fx.load()]).then(() => {
  loadMs = Math.round(performance.now());
  startEl.textContent = "클릭해서 시작";
  startEl.addEventListener("click", begin, { once: true });
});

async function begin() {
  await ready;
  startEl.remove();
  conductor = new Conductor();
  conductor.autoMelody = false; // 멜로디는 타일을 밟아야 울린다
  conductor.progressOf = () => (body ? (body.x - scoreStartX()) / metersPerBeat(curStage().song) : -Infinity);
  await startRun();
}

/** 시도 하나를 처음부터 시작한다(첫 시작과 실패 후 재시작 공용) */
async function startRun() {
  panel.hidden = true;
  await loadMap(curStage().map);
  await rebuildTiles();
  keeper = new ScoreKeeper(scoreRules(save));
  scored.clear();
  starGot.clear();
  nextToResolve = 0;
  stage = "play";
  banner.textContent = "";
  tutorialStep = 0;
  falls = 0;
  celebrated = false;
  lastSafeX = MAP.spawn[0];
  mood = "danger"; // 다음 줄이 화음을 반드시 다시 켜게
  setMood("normal");
  player?.release();
  body!.teleport(MAP.spawn[0], MAP.spawn[1]);
  await conductor!.start(curStage().song);
  runStart = conductor!.ctx.currentTime;
}

/** 점수가 실패선 아래로 내려가면 실패 화면을 잠깐 보여 주고 곡과 위치를 처음부터 다시 시작한다 */
function checkStage() {
  if (!conductor || !body || stage !== "play") return;
  if (body.x >= goalX()) {
    stage = "cleared";
    const line = failLineNow();
    const gained = stonesFor(keeper.score, line) * (curStage().encore ? ENCORE.stoneMult : 1);
    save.stones += gained;
    save.clears++;
    save.best = Math.max(save.best, keeper.score);
    if (curStage().tutorial) save.tutorialDone = true;
    storeSave(save);
    // 클리어 연출: 골을 향해 주문(witch_cast_a, fx_events 규칙대로 빛 → 타격 시점에 마법탄 → 폭발) 뒤 엄지
    player?.playFor("witch_cast_a", clipSec("witch_cast_a"));
    fx.playEvent("witch_cast_a", body.x, body.y, MAP.side.lane_z, body.facing, hitTime("witch_cast_a"));
    setTimeout(() => showResult(line, gained), RESULT_DELAY_SEC * 1000);
    return;
  }
  const line = failLineNow();
  if (keeper.score >= line) return;
  stage = "failed";
  failures++;
  conductor.stop();
  banner.textContent = `실패 — 점수 ${keeper.score}점이 실패선 ${Math.ceil(line)}점 아래로 내려갔다\n곡에 맞춰 활성 색 타일을 밟아 점수를 쌓자`;
  setTimeout(startRun, FAIL_LINE.restartDelaySec * 1000);
}

const UPGRADE_LABEL: Record<UpgradeId, string> = {
  red: "빨강이 더 자주 나옴",
  yellow: "노랑이 더 자주 나옴",
  blue: "파랑이 더 자주 나옴",
  combo: `콤보 배수 증가폭 +${SHOP.comboStepUp}`,
  penalty: `실수 벌점 −${Math.round(SHOP.penaltyShareDown * 100)}%p`,
};

/** 결과 화면과 상점: 공명석으로 확률과 규칙을 업그레이드하고 다시 도전한다 */
function showResult(line: number, gained: number) {
  const h = keeper.hands;
  const rows = UPGRADES.map((u) => {
    const lv = save.levels[u];
    const max = SHOP.items[u].max;
    const label = lv >= max ? "최대" : `공명석 ${upgradeCost(save, u)}개`;
    return `<button id="buy-${u}" ${canBuy(save, u) ? "" : "disabled"}>${UPGRADE_LABEL[u]} <small>Lv ${lv}/${max} · ${label}</small></button>`;
  }).join("");
  const next = STAGES[stageIdx + 1];
  panel.innerHTML = `<h2>${curStage().title} 클리어!</h2>
    <p>점수 <b>${keeper.score}</b> (실패선 ${Math.ceil(line)}) · Perfect ${keeper.perfects} · 실수 ${keeper.breaks}<br>
    화음 ${h.chord} · 아르페지오 ${h.arpeggio} · 코다 ${h.coda}</p>
    <p>공명석 <b>+${gained}</b> (보유 ${save.stones}) — 실패선을 넘긴 점수 ${SHOP.pointsPerStone}점마다 1개${curStage().encore ? ` × 앙코르 ${ENCORE.stoneMult}배` : ""}</p>
    <div class="shop">${rows}</div>
    ${next ? `<button id="next">다음: ${next.title}</button>` : ""}
    ${curStage().tutorial ? "" : `<button id="encore">앙코르${curStage().encore ? " 다시" : ""} — 템포 ×${ENCORE.tempo}, 공명석 ×${ENCORE.stoneMult}</button>`}
    <button id="retry">다시 하기</button>`;
  panel.hidden = false;
  for (const u of UPGRADES) {
    document.getElementById(`buy-${u}`)!.addEventListener("click", () => {
      if (!buy(save, u)) return;
      storeSave(save);
      showResult(line, gained);
    });
  }
  document.getElementById("retry")!.addEventListener("click", () => void startRun());
  document.getElementById("next")?.addEventListener("click", () => {
    stageIdx++;
    encoreMode = false;
    void startRun();
  });
  document.getElementById("encore")?.addEventListener("click", () => {
    encoreMode = true;
    void startRun();
  });
}

/** 필수 타일(그 마디의 활성 색)이 지금 밟히는 색인데 밟지 않고 지나치면 놓친 것(벌점). 다른 마디 타일, 이미 밟은 타일, 지금 비활성인 색은 괜찮다 */
function resolvePassedTiles() {
  if (!body || stage !== "play") return;
  const back = body.x - PLAYER.width / 2;
  while (nextToResolve < tiles.length && tiles[nextToResolve].x0 + tiles[nextToResolve].len < back) {
    const t = tiles[nextToResolve++];
    const required = t.color === colorSchedule[Math.floor(t.beat / PROGRESSION.beatsPerBar) % COLOR_SCHEDULE_BARS];
    if (!scored.has(t.id) && required && platforms?.lit(t)) popup(`놓침 −${keeper.breakCombo()}`, "miss");
  }
}

/** 튜토리얼 안내 문구: 행동을 하면 다음 단계로 */
function updateTutorial() {
  const learn = curStage().moves[curStage().moves.length - 1];
  if (!curStage().tutorial && learn && stage === "play" && conductor && conductor.songBar <= MOVES.practiceBars) {
    tip.textContent = MOVE_TIPS[learn]; // 연습 구간(과 그다음 마디)에서 새 동작 안내
    return;
  }
  if (!curStage().tutorial || stage !== "play" || !body) {
    tip.textContent = "";
    return;
  }
  const secondPit = MAP.side.pits[1];
  tutorialStep = advanceTutorial(tutorialStep, { ran: body.x - MAP.spawn[0], stepHits, colorChanges, runTime: runTime(), falls, pastBridge: body.x > secondPit[1] + 1 });
  tip.textContent = TUTORIAL_STEPS[tutorialStep].text;
}

addEventListener("keydown", (e) => {
  const i = Number(e.key) - 1;
  if (!conductor || !(i >= 0 && i < TRACKS.length)) return;
  const t = TRACKS[i];
  conductor.setLayer(t, !conductor.isLayerOn(t));
});

/** 지금 마디의 활성 색을 발판 판정과 타일 불투명도에 반영하고, 마디 끝에는 다음 색을 깜빡여 예고한다. */
function updateActiveColor(timeSec: number) {
  if (!conductor || !platforms || !tileMeshes || conductor.songBar < 0) return;
  const next = colorSchedule[conductor.songBar % COLOR_SCHEDULE_BARS];
  if (activeColor && next !== activeColor) {
    colorChanges++;
    prevColor = activeColor;
  }
  activeColor = next;
  platforms.active = next;

  const upcoming = colorSchedule[conductor.upcomingSongBar % COLOR_SCHEDULE_BARS];
  // 마디 경계 여유: 예고 중에는 다음 색도, 바뀐 직후에는 이전 색도 밟힌다
  platforms.also = alsoColor(conductor.beatInBar, next, upcoming, prevColor ?? next);
  platforms.prev = prevColor;
  const warning = conductor.beatInBar >= PROGRESSION.beatsPerBar - COLOR_RULE.warnBeats && upcoming !== next;
  const grace = platforms.also !== null && !warning;
  const blinkOn = Math.sin(timeSec * Math.PI * 2 * COLOR_RULE.warnBlinkHz) > 0;
  for (const c of ["red", "yellow", "blue"] as TileColor[]) {
    const mat = tileMeshes.materials[c];
    mat.opacity = c === next ? 1 : warning && c === upcoming && blinkOn ? 0.75 : grace && c === prevColor ? 0.6 : COLOR_RULE.inactiveOpacity;
    mat.color.setScalar(c === next ? 1 + BEAT_FX.tileFlash * beatPulse() : 1);
    maxFlash = Math.max(maxFlash, mat.color.r);
    mat.depthWrite = mat.opacity >= 1;
  }
}

/** 박 순간 1 → 다음 박 직전 0 가까이 줄어드는 값(곡 시작 전 0) */
function beatPulse() {
  if (!conductor || conductor.songBar < 0) return 0;
  return Math.exp(-(conductor.beatInBar % 1) * BEAT_FX.decay);
}

/** HUD 박자 점: 마디의 몇 번째 박인지 */
function beatDots() {
  const b = conductor && conductor.songBar >= 0 ? Math.floor(conductor.beatInBar) : -1;
  return `<span class="beats">${Array.from({ length: PROGRESSION.beatsPerBar }, (_, i) => `<i class="${i === b ? "on" : ""}${i === 0 ? " one" : ""}"></i>`).join("")}</span>`;
}

/** 검증용: 타일이 있는 마디 중 그 마디의 활성 색 타일이 하나도 없는 마디 수(보장 규칙상 0이어야 함) */
function barsMissingActive() {
  const bars = new Set(tiles.map((t) => Math.floor(t.beat / PROGRESSION.beatsPerBar)));
  return [...bars].filter((b) => !tiles.some((t) => Math.floor(t.beat / PROGRESSION.beatsPerBar) === b && t.color === colorSchedule[b % COLOR_SCHEDULE_BARS])).length;
}

/** 밟은 타일의 멜로디 음을 울리고, 색에 따라 드럼을 더한다: 빨강 = 킥, 노랑 = 스네어, 파랑 = 그 음 높이의 탐(한 옥타브 아래) */
function playStep(t: ScoreTile) {
  const c = conductor!;
  const perfectOff = c.gridOffset(SCORE.perfectGridPerBeat);
  const off = c.hit(
    (time, out) => {
      c.synth.play("melody", t.midi, time, STEP_DRUM.noteSec, c.out("melody"));
      stepNotes++;
      if (t.color === "red") c.synth.drum(KICK, time, out);
      else if (t.color === "yellow") c.synth.drum(SNARE, time, out);
      else c.synth.tom(t.midi - 12, time, out);
    },
    STEP_DRUM.gridPerBeat,
    STEP_DRUM.maxDelaySec,
  );
  stepHits++;
  if (off <= 0.03) onGridHits++;
  if (stage !== "play" || scored.has(t.id)) return;
  scored.add(t.id);
  const r = keeper.land(t.color, perfectOff);
  const b = body!;
  const z = MAP.side.lane_z;
  fx.spawn("hit_spark", new THREE.Vector3(b.x, b.y + 0.2, z), 1.2, { tint: TILE_TINT[t.color] });
  if (r.perfect) fx.spawn("sparkle", new THREE.Vector3(b.x, b.y + 0.9, z), 1.6, { dur: 0.6 });
  if (r.hand) fx.spawn("level_up", new THREE.Vector3(b.x, b.y + 0.9, z), 2.4);
  popup(`+${r.points}`, `pts ${t.color}`);
  if (r.perfect) popup("Perfect", "perfect");
  if (r.hand) popup(HAND_LABEL[r.hand], "hand");
}

let mood: Mood = "normal";
/** 악기 레이어 보상: 실패선이 가까우면 화음이 빠지고 화면이 어두워지며, 콤보가 이어지면 밝아진다 */
function setMood(next: Mood) {
  if (next === mood) return;
  mood = next;
  conductor?.setLayer("chord", next !== "danger");
  document.body.classList.toggle("danger", next === "danger");
  document.body.classList.toggle("hot", next === "hot");
}

/** 점수 막대: 초록 = 내 점수, 빨간 선 = 실패선 */
function updateMeter() {
  const line = failLineNow();
  const full = Math.max(200, keeper.score, line) * 1.25;
  meterScore.style.width = `${(Math.max(0, keeper.score) / full) * 100}%`;
  meterFail.style.left = `${(line / full) * 100}%`;
}

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;

  if (conductor) {
    for (const n of conductor.drainDue()) fired[n.track]++;
    const beat = Math.max(0, conductor.beat);
    const layers = TRACKS.map((t, i) => `${i + 1} ${TRACK_LABEL[t]} ${conductor!.isLayerOn(t) ? "켜짐" : "꺼짐"}`).join("   ");
    const st = curStage();
    const chip = activeColor ? `<span class="chip ${activeColor}">${COLOR_LABEL[activeColor]}</span>` : "-";
    const debug = debugHud
      ? `<pre>마디 ${Math.floor(beat / 4) + 1} · 박 ${Math.floor(beat % 4) + 1} · ${st.song.bpm} BPM × ${conductor.gear.toFixed(2)}\n${layers}\n${mapStatus} · ${gridStatus} · 재시작 ${respawns}회\n악보 타일 ${tiles.length}개 · 밟은 타일 ${stepHits}개 (정박 ${onGridHits})\n실수 ${keeper.breaks} · 실패 ${failures}회 · 이펙트 ${fx.active}개</pre>`
      : "";
    hud.innerHTML = `${testMode ? '<span class="chip yellow">테스트 모드</span> ' : ""}<b>${st.title}</b> · ${st.song.title} — ${st.song.composer}${Math.abs(conductor.gear - 1) >= 0.05 ? ` · 템포 ×${conductor.gear.toFixed(2)}` : ""}<br>${beatDots()} 지금 색 ${chip} · 점수 <b>${keeper.score}</b> · 콤보 ${keeper.combo} · 실패선 ${Math.ceil(failLineNow())} · 공명석 ${save.stones}<br><small>←→ 이동 · Space/↑ 점프${st.moves.includes("yellow") ? ` · Shift/X 대시${body?.dashCharge ? " (충전됨)" : ""}` : ""} · 1~4 악기 켜기/끄기${conductor.holding ? " · 대기 중: 앞으로 가면 곡이 이어집니다" : ""}</small>${debug}`;
    hud.hidden = !panel.hidden; // 결과 화면과 겹치지 않게
    updateMeter();
  } else {
    hud.textContent = debugHud ? `${mapStatus} · ${gridStatus}` : "";
  }

  updateActiveColor(now / 1000);
  updateGuide();
  updateStars(now / 1000);

  if (player && body) {
    const canMove = stage !== "cleared"; // 클리어 연출 중에는 멈춘다
    const move = canMove ? (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0) : 0;
    const jumpHeld = canMove && (keys.has(" ") || keys.has("ArrowUp"));
    if (!canMove) jumpQueued = dashQueued = false;
    // 프레임이 길어져도 벽을 뚫지 않게 물리는 1/60초 이하로 나눠 돌린다.
    const steps = Math.min(8, Math.ceil(dt / (1 / 60)));
    const hits: ScoreTile[] = [];
    let jumped = false, touched = false, bounced = false, dashed = false, wallJumped = false;
    const chargeBefore = body.dashCharge;
    for (let i = 0; i < steps; i++) {
      body.update(dt / steps, { move, jumpHeld, jumpPressed: jumpQueued, dashPressed: dashQueued });
      jumpQueued = dashQueued = false;
      if (body.justJumped) jumped = true;
      if (body.justLanded) touched = true;
      if (body.justBounced) bounced = true;
      if (body.justDashed) dashed = true;
      if (body.justWallJumped) wallJumped = true;
      if (body.hitTile) hits.push(body.hitTile);
    }
    const z = MAP.side.lane_z;
    const feet = new THREE.Vector3(body.x, body.y, z);
    if (wallJumped) {
      moveCount.wall++;
      fx.spawn("dust_puff", feet.clone().add(new THREE.Vector3(-body.facing * 0.4, 0.8, 0)), 1);
    } else if (jumped) {
      // 팩 fx_events: jump_start → 발밑에 눕힌 jump_ring
      player.playFor("jump_start", 0.2);
      fx.playEvent("jump_start", body.x, body.y, z, body.facing);
    }
    if (bounced) {
      moveCount.bounce++;
      fx.playEvent("jump_start", body.x, body.y, z, body.facing); // 튕김도 발밑 고리
    }
    if (dashed) {
      moveCount.dash++;
      fx.spawn("dust_puff", feet.clone().add(new THREE.Vector3(-body.facing * 0.6, 0.9, 0)), 1.4);
      fx.spawn("witch_cast_glow", feet.clone().add(new THREE.Vector3(0, 0.9, 0)), 1.2, { dur: MOVES.dashSec });
    }
    if (body.dashCharge > chargeBefore) fx.spawn("witch_cast_glow", feet.clone().add(new THREE.Vector3(0, 1.1, 0)), 0.9, { dur: 0.35, tint: 0xffe27a });
    if (touched && !body.standingOn) {
      player.playFor("jump_land", 0.15);
      fx.spawn("dust_puff", new THREE.Vector3(body.x, body.y + 0.3, z), 1);
    }
    if (conductor) for (const h of hits) playStep(h);
    if (body.y < MAP.side.kill_y) {
      // 빠진 구덩이 바로 앞에서 다시 시작(맵 json의 구덩이 목록)
      const pit = MAP.side.pits.find(([a, b]) => body!.x >= a - 1 && body!.x <= b + 1);
      const rx = pit ? pit[0] - RESPAWN_BACK : lastSafeX; // 목록에 없는 곳이면 마지막으로 서 있던 지면(처음으로 돌려보내지 않음)
      body.teleport(rx, laneGrid?.groundTop(Math.floor(rx)) ?? MAP.spawn[1]);
      fx.spawn("death_poof", new THREE.Vector3(body.x, body.y + 0.9, MAP.side.lane_z), 2);
      respawns++;
      falls++;
      if (stage === "play") popup(`추락 −${keeper.breakCombo()}`, "miss");
    }
    if (body.grounded && !body.standingOn && laneGrid?.groundTop(Math.floor(body.x)) !== null) lastSafeX = body.x;
    resolvePassedTiles();
    checkStage();
    if (stage === "play" && conductor) setMood(moodOf(keeper.score, failLineNow(), keeper.combo, testMode ? 0 : runTime())); // 테스트 모드는 위험 없음(유예 시간 취급)
    updateTutorial();
    maxY = Math.max(maxY, body.y);
    player.root.position.set(body.x, body.y, MAP.side.lane_z);
    player.root.rotation.y = body.facing > 0 ? FACE_RIGHT : -FACE_RIGHT;
    if (stage === "cleared") {
      if (!celebrated && !player.busy) {
        player.playFor("witch_thumbs_up", Infinity);
        celebrated = true;
      }
    } else player.play(!body.grounded ? (body.wallSide !== 0 ? "witch_float" : "jump_air") : move !== 0 ? "run" : "idle");
    player.update(dt);
  }
  const px = body?.x ?? MAP.spawn[0];
  const py = body?.y ?? MAP.spawn[1];
  // 맵 밖(허공)이 보이지 않게 카메라 x를 맵 안으로 제한한다(플레이 줄 평면에서 보이는 폭 기준)
  const halfW = CAMERA.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const tx = THREE.MathUtils.clamp(px + CAMERA.lookAhead, halfW, Math.max(halfW, MAP.size_xyz[0] - halfW));
  if (Math.abs(tx - camX) > CAMERA.snapDistance) [camX, camY] = [tx, py]; // 처음부터 다시 시작처럼 멀리 옮겨지면 바로 따라간다
  camX += (tx - camX) * Math.min(1, CAMERA.followRate * dt);
  camY += (py - camY) * Math.min(1, CAMERA.followRate * dt);
  const lane = MAP.side.lane_z;
  const bump = stage === "play" ? BEAT_FX.camBump * beatPulse() * (conductor && Math.floor(conductor.beatInBar) === 0 ? 1 : 0.5) : 0;
  camera.position.set(camX, camY + CAMERA.height - bump, lane + CAMERA.distance);
  camera.lookAt(camX, camY + 1 - bump, lane);
  fx.update(dt);
  renderer.render(scene, camera);
});

// 기록용: ?view=<스테이지id>,<x> 로 열면 그 스테이지를 바로 시작하고 x 위치에 캐릭터를 세운다(진행 기록 스크린샷)
const view = new URLSearchParams(location.search).get("view");
if (view) {
  const [id, x] = view.split(",");
  const encore = id.endsWith("-encore");
  stageIdx = Math.max(0, STAGES.findIndex((st) => st.id === id.replace("-encore", "")));
  encoreMode = encore;
  ready.then(begin).then(() => {
    const vx = Number(x);
    body!.teleport(vx, laneGrid!.groundTop(Math.floor(vx)) ?? body!.y);
    [camX, camY] = [vx, body!.y];
    // 검증용: 테스트 모드면 유예 시간이 지나도(점수 0이어도) 실패하지 않는지 남긴다
    if (testMode) setTimeout(() => console.log("SELFTEST_VIEW " + JSON.stringify({ stage, failures, failLine: failLineNow(), runTime: +runTime().toFixed(1), stageId: curStage().id, mood })), (FAIL_LINE.graceSec + 3) * 1000);
  });
}

// 검증용: ?audiotest 로 열면 게임을 시작하지 않고 모든 곡을 오프라인으로 렌더링해 음량을 잰다
// (가장 빠른 1.5배 기어 = 음이 가장 많이 겹침. 게임 시나리오와 따로 돌려 타이밍을 흐트리지 않는다)
if (new URLSearchParams(location.search).has("audiotest")) {
  Promise.all(STAGES.map((st) => measureSong(st.song, 1.5).then((m) => ({ id: st.song.id, peak: +m.peak.toFixed(3), rms: +m.rms.toFixed(4) }))))
    .then((songs) => console.log("SELFTEST_AUDIO " + JSON.stringify(songs)))
    .catch((e) => console.error("SELFTEST_AUDIO 실패", e));
}

// 검증용: ?selftest 로 열면 클릭 없이 시작하고 6초 동안 음량을 재서 상태를 콘솔에 남긴다(헤드리스 크롬 확인용).
// 시작 시각은 리소스 로딩이 끝난 뒤(begin 안의 await ready)부터 센다.
if (new URLSearchParams(location.search).has("selftest")) {
  // 로딩이 끝나면 x=15.5(곡 3박 위치)까지 오른쪽으로 달린다(시간이 아니라 위치로 멈춰야 메인 스레드가 바빠도 결과가 같다).
  // 간단한 자동 플레이: 바닥에 있을 때 0.4~1.8m 앞에 활성 색 타일이 시작되면 점프한다(보장 규칙상 첫 마디 구간
  // x=10~17에 첫 마디 색 타일이 있다). 그 뒤 멈춰서 곡이 2마디(8박)에서 대기 루프로 바뀌는지 본다
  // (셋째 마디를 정하는 8박 시점에 플레이어가 4박보다 뒤 → 대기. 84 BPM 한 마디 = 2.86초, 결과는 6.5초에 기록).
  ready.then(() => {
    keys.add("ArrowRight");
    const bot = setInterval(() => {
      if (body && body.x >= 15.5) {
        keys.delete("ArrowRight");
        clearInterval(bot);
        return;
      }
      if (!body?.grounded || !activeColor) return;
      const ahead = tiles.find((t) => t.color === activeColor && t.x0 - body!.x >= 0.4 && t.x0 - body!.x <= 1.8);
      if (!ahead) return;
      jumpQueued = true;
      keys.add(" ");
      setTimeout(() => keys.delete(" "), 300);
    }, 16);
  });
  begin().then(() => {
    const analyser = conductor!.ctx.createAnalyser();
    conductor!.output.connect(analyser);
    // 피크(1을 넘으면 클리핑 = 찢어지는 잡음)와 평균 음량을 6초 동안 잰다.
    // hiss: 6kHz 이상 에너지 비율(쉬익 하는 잡음의 양).
    const buf = new Float32Array(analyser.fftSize);
    const spec = new Float32Array(analyser.frequencyBinCount);
    const hfBin = Math.floor((6000 / (conductor!.ctx.sampleRate / 2)) * spec.length);
    let peak = 0, sumSq = 0, count = 0, hf = 0, all = 0;
    const probe = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sumSq += v * v; }
      count += buf.length;
      analyser.getFloatFrequencyData(spec);
      spec.forEach((db, i) => { const p = Math.pow(10, db / 10); all += p; if (i >= hfBin) hf += p; });
    }, 20);
    setTimeout(() => {
      clearInterval(probe);
      const rms = Math.sqrt(sumSq / count);
      console.log("SELFTEST " + JSON.stringify({ loadMs, map: mapStatus, player: player && body ? +body.x.toFixed(2) : "없음", y: body ? +body.y.toFixed(2) : null, maxY: +maxY.toFixed(2), grounded: body?.grounded ?? null, respawns, grid: gridStatus, tiles: tiles.length, stepHits, stepNotes, autoMelody: conductor!.autoMelody, maxFlash: +maxFlash.toFixed(2), beatHud: !!hud.querySelector(".beats i.on"), guideShown, starsTotal: stars.length, routeInfo, starsShown, starsGot: starGot.size, score: keeper.score, combo: keeper.combo, breaks: keeper.breaks, perfects: keeper.perfects, failLine: +failLineNow().toFixed(1), failLineAfter: +failLineAt(FAIL_LINE.graceSec + 20, stageFail()).toFixed(1), stageId: curStage().id, tutorialStep, tip: tip.textContent, goalX: goalX(), maxTileEnd: Math.max(...tiles.map((t) => t.x0 + t.len)), pitTiles: tiles.filter((t) => t.overPit).length, pitTilesOff: tiles.filter((t) => t.overPit && t.color !== colorSchedule[Math.floor(t.beat / PROGRESSION.beatsPerBar) % COLOR_SCHEDULE_BARS]).length, stage, failures, fxSpawned: fx.spawned, popCount, mood, chordOn: conductor!.isLayerOn("chord"), moodSamples: [moodOf(100, 90, 0, 30), moodOf(200, 90, 0, 30), moodOf(200, 90, 10, 30), moodOf(0, 0, 0, 5), moodOf(100, 90, 10, 30)], hudDebug: hud.textContent.includes("충돌 격자"), hudColor: !!hud.querySelector(".chip"), songBeat: +conductor!.beat.toFixed(2), barsMissingActive: barsMissingActive(), tileColors: ["red", "yellow", "blue"].map((c) => tiles.filter((t) => t.color === c).length), activeColor, colorChanges, firstColors: colorSchedule.slice(0, 3), heldBars: conductor!.heldBars, gear: conductor!.gear, state: conductor!.ctx.state, beat: +conductor!.beat.toFixed(2), fired, peak: +peak.toFixed(3), rms: +rms.toFixed(4), hiss: +(hf / all).toFixed(4) }));
      // 실패 경로: 실패선 시계를 60초 앞당겨 점수가 실패선 아래로 내려가게 하고, 재시작 뒤 상태를 남긴다.
      runStart -= 60;
      setTimeout(() => {
        console.log("SELFTEST_FAIL " + JSON.stringify({ chordOn: conductor!.isLayerOn("chord"), mood, failures, stage, score: keeper.score, breaks: keeper.breaks, x: +body!.x.toFixed(2), songBeat: +conductor!.beat.toFixed(2), state: conductor!.ctx.state }));
        // 상점 경로: 점수를 채우고 골로 보내 클리어 → 빨강 업그레이드 구매 → 다시 하기 → 타일 색 분포 확인
        const colorsBefore = ["red", "yellow", "blue"].map((c) => tiles.filter((t) => t.color === c).length);
        keeper.score = 1500;
        nextToResolve = tiles.length; // 순간 이동으로 건너뛴 타일을 놓친 것으로 치지 않게
        body!.teleport(goalX() + 0.5, laneGrid!.groundTop(Math.floor(goalX() + 0.5)) ?? body!.y);
        setTimeout(() => {
          const gained = save.stones;
          const panelShown = !panel.hidden;
          (document.getElementById("buy-red") as HTMLButtonElement | null)?.click();
          const afterBuy = save.stones;
          const hasNext = !!document.getElementById("next");
          (document.getElementById("next") as HTMLButtonElement | null)?.click();
          setTimeout(() => {
            const stored = JSON.parse(localStorage.getItem("chroma-road-save-v1") ?? "null");
            console.log("SELFTEST_SHOP " + JSON.stringify({ hasNext, stageAfter: curStage().id, tutorialDone: stored?.tutorialDone, panelShown, gained, afterBuy, storedRed: stored?.levels?.red, storedStones: stored?.stones, colorsBefore, colorsAfter: ["red", "yellow", "blue"].map((c) => tiles.filter((t) => t.color === c).length), stage, panelHidden: panel.hidden, barsMissingActive: barsMissingActive() }));
            // 맵 전환: 스테이지 3(밤의 숲)으로 바로 넘어가 맵·배경·타일이 바뀌는지
            stageIdx = STAGES.length - 1;
            encoreMode = true;
            void startRun().then(() => {
              console.log("SELFTEST_MAP " + JSON.stringify({ pillars: tiles.filter((t) => t.pillar).length, mechanics: [...platforms!.mechanics], practice: colorSchedule.slice(0, MOVES.practiceBars), stageId: curStage().id, mapId, mapStatus, night: (scene.background as THREE.Color).getHex() === 0x1c2340, tiles: tiles.length, barsMissingActive: barsMissingActive(), bodyX: +body!.x.toFixed(1), song: curStage().song.id, bpm: curStage().song.bpm }));
              // 앙코르 강제 클리어: 공명석이 2배로 들어오는지, 결과 화면에 앙코르 다시 버튼이 있는지
              const before = save.stones;
              const fxBefore = fx.spawned;
              keeper.score = 2500;
              nextToResolve = tiles.length;
              body!.teleport(goalX() + 0.5, laneGrid!.groundTop(Math.floor(goalX() + 0.5)) ?? body!.y);
              setTimeout(() => {
                const line = failLineNow();
                console.log("SELFTEST_ENCORE " + JSON.stringify({ stage, gained: save.stones - before, expected: stonesFor(2500, line) * ENCORE.stoneMult, encoreButton: document.getElementById("encore")?.textContent ?? null, nextButton: !!document.getElementById("next"), fxClear: fx.spawned - fxBefore, celebrated }));
              }, RESULT_DELAY_SEC * 1000 + 400); // 결과 화면이 뜬 뒤, 클리어 연출(주문 타격 0.375초 + 마법탄 비행 0.67초 → 폭발)이 끝난 뒤

            });
          }, 700);
        }, RESULT_DELAY_SEC * 1000 + 300); // 결과 화면이 뜬 뒤
      }, (FAIL_LINE.restartDelaySec + 0.8) * 1000);
    }, 6500);
  });
}
