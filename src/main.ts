import * as THREE from "three";
import { Conductor } from "./audio/conductor";
import { CANON } from "./music/canon";
import { TRACKS, type TrackId } from "./music/types";

// 12/14 프로토타입: 단일 HTML에서 캐논을 WebAudio로 연주하고, 음 이벤트에 맞춰 트랙별 큐브가 반응하는지 확인한다.
// 색은 회사 블록표(blocks.json)의 red / yellow / blue 평균색.
const TRACK_COLOR: Record<TrackId, number> = {
  bass: 0xb2302b,
  chord: 0xf1c02d,
  melody: 0x3251b7,
  drums: 0xe8ebeb,
};
const TRACK_LABEL: Record<TrackId, string> = { bass: "베이스", chord: "화음", melody: "멜로디", drums: "드럼" };

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d1b26);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0, 1.5, 9);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 2.5));

const cubes = {} as Record<TrackId, THREE.Mesh>;
TRACKS.forEach((t, i) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshLambertMaterial({ color: TRACK_COLOR[t] }));
  mesh.position.x = (i - 1.5) * 2.2;
  scene.add(mesh);
  cubes[t] = mesh;
});
const pulse = Object.fromEntries(TRACKS.map((t) => [t, 0])) as Record<TrackId, number>;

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
    for (const n of conductor.drainDue()) {
      fired[n.track]++;
      if (conductor.isLayerOn(n.track)) pulse[n.track] = 1;
    }
    const beat = Math.max(0, conductor.beat);
    const layers = TRACKS.map((t, i) => `${i + 1} ${TRACK_LABEL[t]} ${conductor!.isLayerOn(t) ? "켜짐" : "꺼짐"}`).join("   ");
    hud.textContent = `${CANON.title} — ${CANON.composer}  ·  ${CANON.bpm} BPM\n마디 ${Math.floor(beat / 4) + 1} · 박 ${Math.floor(beat % 4) + 1}\n${layers}\n숫자 키 1~4로 악기 켜기/끄기`;
  }

  for (const t of TRACKS) {
    pulse[t] = Math.max(0, pulse[t] - dt * 4);
    const s = 1 + pulse[t] * 0.45;
    cubes[t].scale.setScalar(s);
    cubes[t].rotation.y += dt * 0.4;
    const mat = cubes[t].material as THREE.MeshLambertMaterial;
    mat.opacity = conductor && !conductor.isLayerOn(t) ? 0.25 : 1;
    mat.transparent = mat.opacity < 1;
  }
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
      console.log("SELFTEST " + JSON.stringify({ state: conductor!.ctx.state, beat: +conductor!.beat.toFixed(2), fired, peak: +peak.toFixed(3), rms: +rms.toFixed(4), hiss: +(hf / all).toFixed(4) }));
    }, 6000);
  });
}
