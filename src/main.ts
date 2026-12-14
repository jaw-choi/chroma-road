import * as THREE from "three";
import { Conductor } from "./audio/conductor";
import { CANON } from "./music/canon";
import { TRACKS, type TrackId } from "./music/types";
import { loadSideMap, type SideMapInfo } from "./world/sideMap";
import mapGlbUrl from "@pack/Maps/evermore_side/map_evermore_side.glb?url";
import mapJson from "@pack/Maps/evermore_side/map_evermore_side.json";

// 12/14 프로토타입: 성길 맵 GLB를 단일 HTML에 넣어 file://에서 표시하고, 캐논을 WebAudio로 연주한다.
const MAP = mapJson as unknown as SideMapInfo;
const TRACK_LABEL: Record<TrackId, string> = { bass: "베이스", chord: "화음", melody: "멜로디", drums: "드럼" };

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe3f2);
// 맵 json: 카메라는 +z 쪽에서 -z 방향을 본다(오른쪽 = +x). 플레이 줄은 z = lane_z.
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
const CAM_DIST = 26;
const CAM_PAN_SPEED = 25; // 프로토타입 확인용 ←→ 카메라 이동 속도(m/s)
let camX = MAP.spawn[0] + 10;
const keys = new Set<string>();
addEventListener("keydown", (e) => keys.add(e.key));
addEventListener("keyup", (e) => keys.delete(e.key));

let mapStatus = "맵 불러오는 중";
loadSideMap(mapGlbUrl)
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

async function begin() {
  document.getElementById("start")!.remove();
  conductor = new Conductor();
  await conductor.start(CANON);
}
document.getElementById("start")!.addEventListener("click", begin, { once: true });

addEventListener("keydown", (e) => {
  const i = Number(e.key) - 1;
  if (!conductor || !(i >= 0 && i < TRACKS.length)) return;
  const t = TRACKS[i];
  conductor.setLayer(t, !conductor.isLayerOn(t));
});

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;

  if (conductor) {
    for (const n of conductor.drainDue()) fired[n.track]++;
    const beat = Math.max(0, conductor.beat);
    const layers = TRACKS.map((t, i) => `${i + 1} ${TRACK_LABEL[t]} ${conductor!.isLayerOn(t) ? "켜짐" : "꺼짐"}`).join("   ");
    hud.textContent = `${CANON.title} — ${CANON.composer}  ·  ${CANON.bpm} BPM\n마디 ${Math.floor(beat / 4) + 1} · 박 ${Math.floor(beat % 4) + 1}\n${layers}\n숫자 키 1~4로 악기 켜기/끄기 · ←→ 카메라 이동\n${mapStatus}`;
  } else {
    hud.textContent = mapStatus;
  }

  const dir = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
  camX = THREE.MathUtils.clamp(camX + dir * CAM_PAN_SPEED * dt, 0, MAP.size_xyz[0]);
  const lane = MAP.side.lane_z;
  camera.position.set(camX, MAP.spawn[1] + 6, lane + CAM_DIST);
  camera.lookAt(camX, MAP.spawn[1] + 3, lane);
  renderer.render(scene, camera);
});

// 검증용: ?selftest 로 열면 클릭 없이 시작하고 6초 동안 음량을 재서 상태를 콘솔에 남긴다(헤드리스 크롬 확인용).
if (new URLSearchParams(location.search).has("selftest")) {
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
      console.log("SELFTEST " + JSON.stringify({ map: mapStatus, state: conductor!.ctx.state, beat: +conductor!.beat.toFixed(2), fired, peak: +peak.toFixed(3), rms: +rms.toFixed(4), hiss: +(hf / all).toFixed(4) }));
    }, 6000);
  });
}
