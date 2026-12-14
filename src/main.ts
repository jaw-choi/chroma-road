import * as THREE from "three";
import { Conductor } from "./audio/conductor";
import { CANON } from "./music/canon";
import { TRACKS, type TrackId } from "./music/types";
import { loadSideMap, type SideMapInfo } from "./world/sideMap";
import { Character } from "./actors/character";
import { CAMERA, SCORE_MAP, STEP_DRUM } from "./data/balance";
import { buildScoreTiles, buildTileMeshes, TilePlatforms, type ScoreTile } from "./world/scoreTiles";
import { KICK, SNARE } from "./music/types";
import blockAtlasUrl from "@pack/Maps/blocks/block_atlas.png?url";
import { PlatformerBody } from "./actors/platformer";
import { LaneGrid } from "./world/voxel";
import witchGlbUrl from "@pack/Characters/nino_witch/nino_witch.glb?url";
import witchAnims from "@pack/Characters/nino_witch/nino_witch_anims.json";
import mapGlbUrl from "@pack/Maps/evermore_side/map_evermore_side.glb?url";
import mapJson from "@pack/Maps/evermore_side/map_evermore_side.json";
import mapVoxelsUrl from "@pack/Maps/evermore_side/map_evermore_side_voxels.bin.gz?url";

// 12/14 프로토타입: 성길 맵 + 위치 캐릭터(←→ 이동, Space/↑ 점프, 복셀 충돌, 추락 시 재시작)를 단일 HTML에서 표시하고,
// 캐논을 WebAudio로 연주한다. 캐논 악보를 맵 위에 색 타일로 펼치고, 타일을 밟으면 박자 격자에 맞춰 드럼이 울린다.
// 곡은 플레이어 위치로 진행된다: 멈추면 드럼·베이스 대기 루프, 앞서 가면 마디 경계에서 템포 기어(1.0/1.25/1.5배).
// (활성 색 규칙은 다음 단계)
const MAP = mapJson as unknown as SideMapInfo;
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

const FACE_RIGHT = MAP.spawn[3]; // 맵 json의 시작 방향(+x를 봄)
let player: Character | null = null;
let body: PlatformerBody | null = null;
let respawns = 0;
let maxY = MAP.spawn[1];
const keys = new Set<string>();
let jumpQueued = false; // 다음 물리 갱신에서 '새로 누름'으로 처리
const isJumpKey = (k: string) => k === " " || k === "ArrowUp";
addEventListener("keydown", (e) => {
  if (isJumpKey(e.key) && !e.repeat) jumpQueued = true;
  keys.add(e.key);
});
addEventListener("keyup", (e) => keys.delete(e.key));

let gridStatus = "충돌 격자 불러오는 중";
/** 악보 첫 박이 놓이는 x. 플레이어 위치 → 곡의 박 위치 변환 기준 */
const SCORE_START_X = MAP.spawn[0] + SCORE_MAP.startOffset;
let tiles: ScoreTile[] = [];
let stepHits = 0;
let onGridHits = 0; // 격자에 0.03초 이내로 맞춘 착지 수
const gridReady = LaneGrid.load(mapVoxelsUrl, MAP.size_xyz, MAP.side.lane_z)
  .then((grid) => {
    tiles = buildScoreTiles(CANON, grid, SCORE_START_X, MAP.side.goal_x - SCORE_MAP.endMargin);
    body = new PlatformerBody(MAP.spawn[0], MAP.spawn[1], grid, new TilePlatforms(tiles));
    gridStatus = `충돌 격자 ${grid.width}×${grid.height}`;
    return buildTileMeshes(tiles, blockAtlasUrl).then((g) => scene.add(g));
  })
  .catch((err) => {
    gridStatus = `충돌 격자 실패: ${err}`;
    console.error(err);
  });

let mapStatus = "맵 불러오는 중";
const mapReady = loadSideMap(mapGlbUrl)
  .then((map) => {
    scene.add(map);
    let meshes = 0;
    map.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    mapStatus = `맵 ${MAP.side.name} 불러옴 (메시 ${meshes}개)`;
  })
  .catch((err) => {
    mapStatus = `맵 불러오기 실패: ${err}`;
    console.error(err);
  });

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

// 리소스를 모두 불러온 뒤에만 시작할 수 있다. 위치 정보 없이 곡이 시작되면 첫 마디가 대기 루프로 흘러가기 때문.
const startEl = document.getElementById("start")!;
const ready = Promise.all([gridReady, mapReady, characterReady]).then(() => {
  startEl.textContent = "클릭해서 시작";
  startEl.addEventListener("click", begin, { once: true });
});

async function begin() {
  await ready;
  startEl.remove();
  conductor = new Conductor();
  conductor.progressOf = () => (body ? (body.x - SCORE_START_X) / SCORE_MAP.metersPerBeat : -Infinity);
  await conductor.start(CANON);
}

addEventListener("keydown", (e) => {
  const i = Number(e.key) - 1;
  if (!conductor || !(i >= 0 && i < TRACKS.length)) return;
  const t = TRACKS[i];
  conductor.setLayer(t, !conductor.isLayerOn(t));
});

/** 타일 색에 따라 드럼을 울린다: 빨강 = 킥, 노랑 = 스네어, 파랑 = 그 음 높이의 탐(한 옥타브 아래) */
function playStep(t: ScoreTile) {
  const c = conductor!;
  const off = c.hit(
    (time, out) => {
      if (t.color === "red") c.synth.drum(KICK, time, out);
      else if (t.color === "yellow") c.synth.drum(SNARE, time, out);
      else c.synth.tom(t.midi - 12, time, out);
    },
    STEP_DRUM.gridPerBeat,
    STEP_DRUM.maxDelaySec,
  );
  stepHits++;
  if (off <= 0.03) onGridHits++;
}

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;

  if (conductor) {
    for (const n of conductor.drainDue()) fired[n.track]++;
    const beat = Math.max(0, conductor.beat);
    const layers = TRACKS.map((t, i) => `${i + 1} ${TRACK_LABEL[t]} ${conductor!.isLayerOn(t) ? "켜짐" : "꺼짐"}`).join("   ");
    hud.textContent = `${CANON.title} — ${CANON.composer}  ·  ${CANON.bpm} BPM × ${conductor.gear}\n마디 ${Math.floor(beat / 4) + 1} · 박 ${Math.floor(beat % 4) + 1}${conductor.holding ? " · 대기 루프(앞으로 가면 곡이 진행)" : ""}\n${layers}\n숫자 키 1~4로 악기 켜기/끄기 · ←→ 이동 · Space/↑ 점프\n${mapStatus} · ${gridStatus} · 재시작 ${respawns}회\n악보 타일 ${tiles.length}개 · 밟은 타일 ${stepHits}개 (정박 ${onGridHits})`;
  } else {
    hud.textContent = `${mapStatus} · ${gridStatus}`;
  }

  if (player && body) {
    const move = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
    const jumpHeld = keys.has(" ") || keys.has("ArrowUp");
    // 프레임이 길어져도 벽을 뚫지 않게 물리는 1/60초 이하로 나눠 돌린다.
    const steps = Math.min(8, Math.ceil(dt / (1 / 60)));
    let landed: ScoreTile | null = null;
    for (let i = 0; i < steps; i++) {
      body.update(dt / steps, { move, jumpHeld, jumpPressed: jumpQueued });
      jumpQueued = false;
      if (body.justLanded && body.standingOn) landed = body.standingOn;
    }
    if (landed && conductor) playStep(landed);
    if (body.y < MAP.side.kill_y) {
      body.teleport(MAP.spawn[0], MAP.spawn[1]); // 체크포인트는 다음 단계
      respawns++;
    }
    maxY = Math.max(maxY, body.y);
    player.root.position.set(body.x, body.y, MAP.side.lane_z);
    player.root.rotation.y = body.facing > 0 ? FACE_RIGHT : -FACE_RIGHT;
    player.play(!body.grounded ? "jump_air" : move !== 0 ? "run" : "idle");
    player.update(dt);
  }
  const px = body?.x ?? MAP.spawn[0];
  const py = body?.y ?? MAP.spawn[1];
  camX += (px - camX) * Math.min(1, CAMERA.followRate * dt);
  camY += (py - camY) * Math.min(1, CAMERA.followRate * dt);
  const lane = MAP.side.lane_z;
  camera.position.set(camX, camY + CAMERA.height, lane + CAMERA.distance);
  camera.lookAt(camX, camY + 1, lane);
  renderer.render(scene, camera);
});

// 검증용: ?selftest 로 열면 클릭 없이 시작하고 6초 동안 음량을 재서 상태를 콘솔에 남긴다(헤드리스 크롬 확인용).
// 시작 시각은 리소스 로딩이 끝난 뒤(begin 안의 await ready)부터 센다.
if (new URLSearchParams(location.search).has("selftest")) {
  // 로딩이 끝나면 1.8초 동안 오른쪽으로 달리며 0.5초마다 점프한다(첫 악보 타일 x=10). 그 뒤 멈춰서
  // 곡이 2마디(8박)에서 대기 루프로 바뀌는지 본다(84 BPM 한 마디 = 2.86초, 결과는 6.5초에 기록).
  ready.then(() => {
    keys.add("ArrowRight");
    const hop = setInterval(() => {
      jumpQueued = true;
      keys.add(" ");
      setTimeout(() => keys.delete(" "), 250);
    }, 500);
    setTimeout(() => {
      keys.delete("ArrowRight");
      clearInterval(hop);
    }, 1800);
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
      console.log("SELFTEST " + JSON.stringify({ map: mapStatus, player: player && body ? +body.x.toFixed(2) : "없음", y: body ? +body.y.toFixed(2) : null, maxY: +maxY.toFixed(2), grounded: body?.grounded ?? null, respawns, grid: gridStatus, tiles: tiles.length, stepHits, songBeat: +conductor!.beat.toFixed(2), heldBars: conductor!.heldBars, gear: conductor!.gear, state: conductor!.ctx.state, beat: +conductor!.beat.toFixed(2), fired, peak: +peak.toFixed(3), rms: +rms.toFixed(4), hiss: +(hf / all).toFixed(4) }));
    }, 6500);
  });
}
