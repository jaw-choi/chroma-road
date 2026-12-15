import {
  Loop,
  colors,
  FPS,
  LENGTH,
  gates,
  gateAt,
  target,
  limits,
  type Moments,
  type Tape,
  type Input,
} from "./game/echo";
import "./echo.css";
import * as T from "three";
import { Character } from "./actors/character";
import { Effects } from "./fx/effects";
import { loadSideMap } from "./world/sideMap";
import { ARENA as B } from "./data/balance";
import knight from "@pack/Icons/Thumbnail_character/소드맨_0.webp";
import witch from "@pack/Icons/Thumbnail_character/위치_0.webp";
import city from "@pack/Maps/evermore_side/map_evermore_side.glb?url";
import sands from "@pack/Maps/sands_side/map_sands_side.glb?url";
import forest from "@pack/Maps/witch_side/map_witch_side.glb?url";
import u0 from "@pack/Characters/nino_swordsman/nino_swordsman.glb?url";
import m0 from "@pack/Characters/nino_swordsman/nino_swordsman_anims.json";
import u1 from "@pack/Characters/nino_witch/nino_witch.glb?url";
import m1 from "@pack/Characters/nino_witch/nino_witch_anims.json";
import u2 from "@pack/Characters/imagen_peru/imagen_peru.glb?url";
import m2 from "@pack/Characters/imagen_peru/imagen_peru_anims.json";
import u3 from "@pack/Characters/imagen_cactaceae/imagen_cactaceae.glb?url";
import m3 from "@pack/Characters/imagen_cactaceae/imagen_cactaceae_anims.json";
import u4 from "@pack/Characters/imagen_piyo/imagen_piyo.glb?url";
import m4 from "@pack/Characters/imagen_piyo/imagen_piyo_anims.json";
import u5 from "@pack/Characters/imagen_kona/imagen_kona.glb?url";
import m5 from "@pack/Characters/imagen_kona/imagen_kona_anims.json";
import u6 from "@pack/Characters/imagen_cawcaw/imagen_cawcaw.glb?url";
import m6 from "@pack/Characters/imagen_cawcaw/imagen_cawcaw_anims.json";
import u7 from "@pack/Characters/imagen_reindeer/imagen_reindeer.glb?url";
import m7 from "@pack/Characters/imagen_reindeer/imagen_reindeer_anims.json";
import u8 from "@pack/Characters/imagen_relixx/imagen_relixx.glb?url";
import m8 from "@pack/Characters/imagen_relixx/imagen_relixx_anims.json";
import u9 from "@pack/Characters/imagen_greendeer/imagen_greendeer.glb?url";
import m9 from "@pack/Characters/imagen_greendeer/imagen_greendeer_anims.json";
const $ = (id: string) => document.getElementById(id)!;
const overlay = $("overlay"),
  hud = $("hud"),
  labels = $("labels"),
  controls = $("controls");
const meta = [m0, m1, m2, m3, m4, m5, m6, m7, m8, m9];
const urls = [u0, u1, u2, u3, u4, u5, u6, u7, u8, u9];
const names = [
  "검사",
  "마녀",
  "도도냥",
  "선인장늑대",
  "피요",
  "코나",
  "카우카우",
  "순록현자",
  "천사씨",
  "신록",
];
const regions = ["에버모어 성길", "시머링 샌즈", "마녀의 숲"];

const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(38, 16 / 9, 0.1, 300);
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
$("world").append(renderer.domElement);
function resize() {
  const w = $("game").clientWidth;
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.setSize(w, (w * 9) / 16);
}
resize();
window.addEventListener("resize", resize);
const sun = new T.DirectionalLight(0xffedcf, 1.65);
sun.position.set(5, 9, 6);
scene.add(new T.HemisphereLight(0xfffaff, 0xa79ba4, 2), sun);
const fx = new Effects(scene);
let maps: T.Group[] = [],
  models: Character[] = [];
let region = 0,
  ground = 6,
  center = 9;
const lane = 7.5;
const pos = (x: number, y = 0, z = 0) =>
  new T.Vector3(center + x, ground + y, lane + z);
function arena(r: number) {
  region = r;
  [center, ground] = B.centers[r];
  maps.forEach((map, i) => (map.visible = i === r));
  $("sky").style.background = [
    "linear-gradient(#4885be,#bfe9f2 60%,#fff5cd)",
    "linear-gradient(#9969a5,#ffc68a 55%,#ffefb9)",
    "radial-gradient(ellipse at 70% 42%,#6674b4,#202344 59%,#110f25)",
  ][r];
  cam.position.copy(pos(0, 4.1, 14.2));
  cam.lookAt(pos(0, 1.68));
  cam.updateMatrixWorld();
}
function place(el: HTMLElement, v: T.Vector3) {
  v.project(cam);
  el.style.left = 50 + 50 * v.x + "%";
  el.style.top = 50 - 50 * v.y + "%";
}
function label(cls: string, txt = "") {
  const el = document.createElement("div");
  el.className = cls;
  el.innerHTML = txt;
  labels.append(el);
  return el;
}
function pop(x: number, y: number, msg: string, color = "#fff4cd") {
  const el = label("pop", msg);
  el.style.color = color;
  place(el, pos(x, y, 0.5));
  el.onanimationend = () => el.remove();
}
let audio: AudioContext | undefined,
  muted = false;
function sound(
  freq: number,
  sec = 0.12,
  end = freq * 0.5,
  volume = 0.045,
  type: OscillatorType = "triangle",
) {
  if (muted || !audio || testing) return;
  const o = audio.createOscillator(),
    g = audio.createGain(),
    t = audio.currentTime;
  o.type = type;
  o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(end, t + sec);
  g.gain.value = volume;
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(t + sec);
}
function unlock() {
  audio ??= new AudioContext();
  void audio.resume();
}
const testing = location.search === "?selftest";
type Mode =
  | "loading"
  | "home"
  | "fight"
  | "pause"
  | "rewind"
  | "result"
  | "replay"
  | "victory";
let mode: Mode = "loading",
  hero = 0,
  tapes: Tape[] = [],
  loop: Loop,
  frame = 0,
  acc = 0,
  totalKills = 0,
  totalSync = 0;
let totals: { kills: number; sync: number }[] = [];
let replayReturn: Mode = "result",
  speed = 1,
  paused = false,
  archive: Loop[] = [],
  lastBattle: Loop;
const keys = new Set<string>(),
  portraits = [knight, witch];
function buttons() {
  controls.innerHTML = `<button id="mute">${muted ? "소리 끔" : "소리 켬"}　M</button>${mode === "fight" ? '<button id="stop">Ⅱ　Esc</button>' : ""}`;
  $("mute").onclick = () => {
    muted = !muted;
    buttons();
    sound(710);
  };
  if ($("stop")) $("stop").onclick = pause;
}
function panel(next: Mode, html = "") {
  mode = next;
  acc = 0;
  keys.clear();
  overlay.className = next;
  overlay.innerHTML = html;
  buttons();
  $("game").className = next;
}
function dial() {
  return `<svg viewBox="0 0 500 500" class="dial" fill="none" stroke="currentColor">
 <circle cx="250" cy="250" r="238" opacity=".32"/><circle cx="250" cy="250" r="218" stroke-dasharray="2 7" stroke-width="7"/>
 <circle cx="250" cy="250" r="184"/><circle cx="250" cy="250" r="178" opacity=".4"/>
 ${Array.from({ length: 60 }, (_, i) => `<path transform="rotate(${6 * i} 250 250)" d="M250 17v${i % 5 ? 10 : 26}" stroke-width="${i % 5 ? 1 : 3}"/>`).join("")}
 <path d="M250 30L377 250 250 470 123 250Z M30 250L250 123 470 250 250 377Z" opacity=".5"/>
 <path d="M250 65V250L110 320" stroke-width="5"/><circle cx="250" cy="250" r="12" fill="currentColor"/></svg>`;
}
function title() {
  clear();
  hud.innerHTML = "";
  arena(2);
  tapes = [];
  archive = [];
  totalKills = totalSync = 0;
  totals = [];
  panel(
    "home",
    `<div class="stars"></div><div class="banner">✧　 CHRONICLES　 /　 01</div><div class="art">${dial()}<div class="portraits"></div></div>
 <div class="intro"><div class="overline">시간의 군단　 /　 액션 로그라이트</div>
 <h1>ECHO<br><em>LEGION</em></h1>
 <p>20초 전의 내가 동료가 된다.<br>과거의 나와 인장을 깨우고, 열 번째 루프에서 보스를 쓰러뜨리세요.</p>
 <div class="roles">${portraits.map((src, i) => `<button class="role"><img src="${src}"><span><b>${names[i]}</b>${i ? "관통 마법 · 빙결" : "연속 베기 · 화염"}</span><kbd>${i + 1}</kbd></button>`).join("")}</div>
 <button class="launch" id="start">루프 시작　 <small>ENTER</small> <strong>→</strong></button></div>
 <div class="footer">3개 지역　 /　 지역당 10루프　 /　 1루프 20초</div>`,
  );
  document
    .querySelectorAll<HTMLElement>(".role")
    .forEach((el, i) => (el.onclick = () => select(i)));
  select(hero);
  $("start").onclick = () => start(hero);
}
function select(i: number) {
  hero = i;
  document
    .querySelectorAll(".role")
    .forEach((el, n) => el.classList.toggle("chosen", n === i));
  document.querySelector(".portraits")!.innerHTML = [0, 1, 2]
    .map(() => `<img src="${portraits[i]}">`)
    .join("");
}
function start(i: number) {
  unlock();
  hero = i;
  begin(0);
}
function pause() {
  if (mode === "pause") {
    panel("fight");
    return;
  }
  if (mode !== "fight") return;
  panel(
    "pause",
    `<div class="caption">TIME SUSPENDED</div><h2>시간 정지</h2>
 <p>빛나는 원 안에 들어가 인장을 켜세요. 분신도 인장을 켤 수 있습니다.<br>양쪽을 차례로 밟아도 됩니다. 한 쌍을 완성하면 체력이 15 회복됩니다.<br>과거의 나와 0.23초 안에 같은 적을 때리면 시간 공명이 발동합니다.<br>3루프부터 붉은 균열이 폭발합니다. 원 안에서 점프하면 적 전체에 반격합니다.</p>
 <p>A D 이동　·　Space 점프　·　J 연속 공격　·　K 회피　·　L 필살기</p>
 <div class="row"><button id="quit">처음으로</button><button id="retry">이번 루프 다시</button><button class="gold" id="continue">계속하기　Esc</button></div>`,
  );
  $("continue").onclick = pause;
  $("quit").onclick = title;
  $("retry").onclick = () => begin(region);
}
const group = new T.Group();
scene.add(group);
type Actor = {
  c: Character;
  tag: HTMLElement;
  shadow: T.Mesh;
  disposed: T.Material[];
};
let actors: Actor[] = [],
  foes = new Map<number, Actor>(),
  projectiles: T.Mesh[] = [],
  rings: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = [];
const circle = new T.CircleGeometry(1, 32),
  shade = new T.MeshBasicMaterial({
    color: 0x081127,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
const ball = new T.SphereGeometry(0.17, 10, 8),
  orb = [0xff4942, 0xaff8ff, 0xe3aaff].map(
    (color) => new T.MeshBasicMaterial({ color }),
  );
const ringGeometry = new T.RingGeometry(1.03, 1.15, 64);
function actor(id: number, tint: string | null, cls: string, txt: string) {
  const c = models[id].copy(),
    disposed: T.Material[] = [];
  if (tint)
    c.root.traverse((obj) => {
      const mesh = obj as T.Mesh;
      if (!mesh.isMesh) return;
      const colorize = (mat: T.Material) => {
        const m = mat.clone() as T.MeshStandardMaterial;
        m.color.set(tint);
        m.emissive?.set(tint).multiplyScalar(loop.bossRound ? 0.09 : 0.35);
        m.transparent = !loop.bossRound;
        m.opacity = loop.bossRound ? 1 : 0.51;
        m.depthWrite = loop.bossRound;
        disposed.push(m);
        return m;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(colorize)
        : colorize(mesh.material);
    });
  const shadow = new T.Mesh(circle, shade);
  shadow.rotation.x = -Math.PI / 2;
  group.add(c.root, shadow);
  const tag = label(cls, txt);
  if (tint) tag.style.color = tint;
  return { c, tag, shadow, disposed };
}
function release(a: Actor) {
  group.remove(a.c.root, a.shadow);
  a.tag.remove();
  a.disposed.forEach((m) => m.dispose());
  a.c.root.traverse((o) => {
    if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
  });
}
function clear() {
  actors.forEach(release);
  actors = [];
  foes.forEach(release);
  foes.clear();
  rings.forEach((r) => r.material.dispose());
  rings = [];
  projectiles = [];
  group.clear();
  labels.innerHTML = "";
  fx.update(10);
}
const rupture = new T.Group();
const hazard = new T.Mesh(
  circle,
  new T.MeshBasicMaterial({
    color: 0xff3020,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  }),
);
const rim = new T.Mesh(
  ringGeometry,
  new T.MeshBasicMaterial({
    color: 0xff7334,
    transparent: true,
    depthWrite: false,
  }),
);
hazard.rotation.x = rim.rotation.x = -Math.PI / 2;
rim.scale.setScalar(1.46);
rupture.add(hazard, rim);
function setScene() {
  clear();
  arena(loop.region);
  group.add(rupture);
  rupture.visible = false;
  actors = [
    ...loop.tapes.map((t, i) =>
      actor(t.hero, colors[i], "ghost", String(i + 1).padStart(2, "0")),
    ),
    actor(loop.hero, null, "you", "YOU ▾"),
  ];
  rings = gates.map((x, i) => {
    const ring = new T.Mesh(
      ringGeometry,
      new T.MeshBasicMaterial({
        color: 0xffc055,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos(x, 0.05, 0));
    group.add(ring);
    const marker = label("seal");
    marker.id = "seal" + i;
    place(marker, pos(x, 0.15, 1.25));
    return ring;
  });
}
function begin(r: number) {
  loop = new Loop(hero, r, tapes);
  frame = 0;
  panel("fight");
  setScene();
  buildHUD();
  sound(330, 0.38, 720);
}
function buildHUD() {
  hud.innerHTML = `<div class="plate">${names[loop.hero]}　<span id="health"></span><div class="bar"><div id="hp"></div></div><div id="resonance"></div></div>
 <div class="wave"><em>${regions[loop.region]}　 /　 LOOP ${String(loop.round + 1).padStart(2, "0")} · 10</em><span id="timer"></span> <span id="objective"></span></div>
 <div class="tip" id="tip"></div><div id="flash"></div>
 <div class="skills"><span><kbd>A D</kbd> 이동</span><span><kbd>Space</kbd> 점프</span><span><kbd>J</kbd> 연속 공격</span><span><kbd>K</kbd> <strong id="dash"></strong></span><span><kbd>L</kbd> <strong id="skill"></strong></span></div>
 <div id="track"><div class="tracksHead"><span>◆　행동 기록　 /　 ${loop.round} ECHO</span><span>│ 공격　 ◆ 필살기　 ━ 회피</span></div>
 <canvas id="lanes" width="1600" height="${Math.max(38, 18 * (loop.round + 1))}"></canvas><div id="needle"></div></div>`;
  drawTimeline();
}
let painted = 0;
function drawTimeline() {
  const canvas = $("lanes") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  const h = canvas.height / (loop.round + 1);
  painted = 0;
  [...loop.tapes, { frames: loop.frames }].forEach(({ frames }, i) => {
    ctx.fillStyle = "#ffffff20";
    ctx.fillRect(0, h * i + h * 0.45, 1600, 2);
    ctx.fillStyle = colors[i] && i < loop.round ? colors[i] : "#ffe08a";
    for (let t = 0; t < frames.length; t++) mark(ctx, t, frames[t], h, i);
  });
  painted = loop.frames.length;
}
function mark(
  ctx: CanvasRenderingContext2D,
  t: number,
  f: Tape["frames"][number],
  h: number,
  i: number,
) {
  const x = (t * 1600) / LENGTH,
    top = i * h;
  if (f.hit === 2) {
    ctx.fillRect(x, top, 9, h);
    ctx.fillStyle = "white";
    ctx.fillRect(x + 3, top + 1, 3, h - 2);
    ctx.fillStyle = i < loop.round ? colors[i] : "#ffe08a";
  } else if (f.hit) ctx.fillRect(x, top + 1, 3, h - 2);
  else if (f.dash) ctx.fillRect(x, top + h * 0.4, 2, 5);
  else if (t % 3 === 0) ctx.fillRect(x, top + h * (0.48 - f.x * 0.047), 3, 2);
}
function display(m: Moments, t: number) {
  const max = limits[loop.hero],
    w = gateAt(t),
    sealed = m.mask === 3;
  $("health").textContent = m.hp + " / " + max;
  $("hp").style.width = (m.hp / max) * 100 + "%";
  $("resonance").textContent =
    `시간 공명 ${m.stats.sync}　·　처치 ${m.stats.kills}`;
  $("timer").textContent = ((LENGTH - t - 1) / FPS).toFixed(1) + "s";
  $("objective").textContent =
    `인장 ${m.stats.seals >= target(loop.round) ? "✓ " + m.stats.seals : m.stats.seals + "/" + target(loop.round)}${loop.bossRound ? (m.stats.boss ? "　보스 ✓" : "　보스 처치") : ""}`;
  $("dash").textContent =
    m.dash > 0 ? (m.dash / FPS).toFixed(1) + "초" : "회피";
  $("skill").textContent =
    m.skill > 0
      ? (m.skill / FPS).toFixed(1) + "초"
      : loop.hero
        ? "빙결"
        : "화염";
  const tip = $("tip");
  tip.textContent =
    w >= 0
      ? sealed
        ? "인장 완성　+15 HP"
        : `${loop.round ? "양쪽 원을 켜세요 · 분신도 가능" : "A / D로 빛나는 원을 밟으세요"}　${((270 - ((t - 120) % 360)) / 60).toFixed(1)}초`
      : t < 120
        ? loop.bossRound
          ? "군단 실체화　·　인장 2쌍과 보스 처치"
          : loop.round
            ? "지난 행동을 분신이 재현합니다"
            : "J를 누른 채 이동하세요. 20초 후 분신이 따라 합니다."
        : t < 480
          ? "K로 회피　·　L로 주변 공격"
          : t < 840
            ? "분신과 같은 적을 함께 공격하면 시간 공명"
            : "다음 루프에 이 행동이 기록됩니다";
  tip.hidden = mode !== "fight" || (w < 0 && loop.round > 0 && t >= 120);
  const canvas = $("lanes") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  tip.classList.toggle("alarm", !!m.rift);
  if (m.rift && mode === "fight") {
    tip.hidden = false;
    tip.textContent =
      "균열 폭발 " +
      (m.rift.left / FPS).toFixed(1) +
      "초　·　밖으로 이동하거나 " +
      (m.rift.left <= 32 ? "지금 점프!" : "점프해 반격");
  }
  for (; painted < loop.frames.length; painted++)
    mark(
      ctx,
      painted,
      loop.frames[painted],
      canvas.height / (loop.round + 1),
      loop.round,
    );
  $("needle").style.left = (100 * t) / LENGTH + "%";
}
function paint(m: Moments, t: number) {
  rupture.visible = !!m.rift;
  if (m.rift) {
    rupture.position.copy(pos(m.rift.x, 0.075, 0.45));
    hazard.scale.setScalar(1.6 * (1 - m.rift.left / 72));
    rim.material.opacity = 0.72 + Math.sin(t * 0.35) * 0.27;
  }
  m.units.forEach((f, i) => {
    const a = actors[i],
      live = i === loop.round,
      z = live ? 0.45 : -0.3 - (i % 4) * 0.33;
    a.c.root.position.copy(pos(f.x, f.y, z));
    a.c.root.rotation.y = (f.dir * Math.PI) / 2;
    a.c.sample(f.pose, f.phase);
    a.shadow.position.copy(pos(f.x, 0.026, z));
    a.shadow.scale.set(0.55, 0.38, 1);
    place(a.tag, pos(f.x, f.y + 2.2, z));
    a.tag.hidden =
      !live && m.units.slice(i + 1).some((v) => Math.abs(v.x - f.x) < 0.72);
  });
  for (const [id, a] of foes)
    if (!m.enemies.some((e) => e.uid === id)) {
      release(a);
      foes.delete(id);
    }
  for (const e of m.enemies) {
    let a = foes.get(e.uid);
    if (!a) {
      a = actor(e.id, null, "mob", "<div></div><span></span>");
      foes.set(e.uid, a);
    }
    const prefix = meta[e.id].id.slice(7) + "_",
      height = e.boss ? 2.85 : 1.45;
    a.c.root.scale.setScalar(height / meta[e.id].height_m);
    a.c.root.rotation.y = (e.dir * Math.PI) / 2;
    a.c.root.position.copy(pos(e.x));
    a.shadow.position.copy(pos(e.x, 0.024));
    a.shadow.scale.set(height * 0.34, height * 0.22, 1);
    const attack = prefix + "attack",
      hit =
        meta[e.id].animations.find((a) => a.name === attack)?.hit_time_sec ??
        0.3;
    const striking = e.wind > 0 && e.wind <= hit * FPS;
    a.c.sample(
      striking ? attack : prefix + (e.run ? "run" : "idle"),
      striking ? hit - e.wind / FPS : t / FPS,
    );
    a.tag.className = e.wind > 0 ? "mob warn" : "mob";
    a.tag.style.width = e.boss ? "11cqw" : "4cqw";
    (a.tag.firstElementChild as HTMLElement).style.width =
      (100 * e.hp) / e.max + "%";
    a.tag.lastElementChild!.textContent =
      e.wind > 0
        ? "! 공격"
        : e.boss
          ? "♛ " + names[e.id]
          : e.stun > 0
            ? "❄"
            : "";
    place(a.tag, pos(e.x, height + 0.29));
  }
  for (let i = 0; i < Math.max(projectiles.length, m.shots.length); i++) {
    const b = m.shots[i];
    if (!projectiles[i]) {
      const mesh = new T.Mesh(ball, orb[0]);
      group.add(mesh);
      projectiles.push(mesh);
    }
    const mesh = projectiles[i];
    mesh.visible = !!b;
    if (b) {
      mesh.position.copy(pos(b.x, 1, 0.53));
      mesh.material = orb[b.owner < 0 ? 0 : b.owner === loop.round ? 1 : 2];
      mesh.scale.setScalar(b.owner < 0 ? 1.4 : 0.82);
    }
  }
  rings.forEach((ring, i) => {
    const el = $("seal" + i),
      on = !!(m.mask & (1 << i));
    ring.visible = gateAt(t) >= 0;
    el.hidden = !ring.visible;
    ring.material.color.set(on ? 0x4affda : 0xffcb43);
    ring.material.opacity = on ? 0.76 : 0.85 + 0.15 * Math.sin(t / 5);
    el.className = on ? "seal lit" : "seal";
    el.textContent = on ? "✓" : "◆ " + (i ? "오른쪽" : "왼쪽");
  });
  display(m, t);
}
function pulse(msg: string) {
  const el = $("flash");
  el.textContent = msg;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate(
    [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(-1.5cqw)" },
    ],
    { duration: 950, fill: "forwards" },
  );
}
function effects(m: Moments) {
  for (const { type, x, n, owner } of m.events) {
    const mine = owner === loop.round;
    switch (type) {
      case "warn":
        sound(240, 0.35, 460);
        break;
      case "rift":
        fx.spawn("swordsman_holy_blaze", pos(x, 0.9, 0.5), 3.7, {
          tint: 0xff5555,
        });
        sound(130, 0.36, 37, 0.09);
        break;
      case "counter":
        pulse("✦　균열 반격");
        fx.spawn("level_up", pos(x, 1.2), 3);
        sound(660, 0.35, 1320);
        break;
      case "jump":
        sound(250, 0.16, 500);
        break;
      case "dash":
        fx.spawn("dust_puff", pos(x, 0.2), 1.5);
        sound(420, 0.2, 60);
        break;
      case "damage":
        if (mine || loop.round < 3)
          pop(x, 2.2, String(n), mine ? "#ffeb9d" : "#7bfaff");
        if (mine) {
          sound(190, 0.09, 49, 0.05, "square");
          fx.spawn("hit_spark", pos(x, 1, 0.45), 1.3);
        }
        break;
      case "slash":
        fx.spawn("swordsman_slash_wide", pos(x, 1, 0.42), mine ? 2.7 : 1.75, {
          tint: mine ? 0xffffff : new T.Color(colors[owner]).getHex(),
        });
        if (mine) sound(320, 0.12, 60, 0.025, "sawtooth");
        break;
      case "blaze":
      case "ice":
        for (let i = mine ? -2 : 0; i <= (mine ? 2 : 0); i++)
          fx.spawn(
            type === "ice" ? "witch_ice_burst" : "swordsman_holy_blaze",
            pos(x + i * 1.75, 1, 0.35),
            mine ? 3.3 : 2,
          );
        if (mine) sound(100, 0.55, 800, 0.09);
        break;
      case "hurt":
        pop(x, 2.5, "−" + n, "#ff9080");
        sound(130, 0.3, 38, 0.09);
        $("game").classList.add("hurt");
        setTimeout(() => $("game").classList.remove("hurt"), 180);
        break;
      case "sync":
        fx.spawn("witch_magic_burst", pos(x, 1, 0.6), 2.6);
        pulse("✦　시간 공명　× " + m.stats.sync);
        sound(550, 0.32, 1100);
        break;
      case "death":
        fx.spawn("death_poof", pos(x, 0.75), 1.7);
        break;
      case "spawn":
      case "boss":
        fx.spawn("sparkle", pos(x, 0.7), 1.8);
        break;
      case "gate":
        fx.spawn("level_up", pos(x, 0.8), 2.1);
        sound(650, 0.4, 970);
        break;
      case "seal":
        pulse(n ? "분신 협력　+15 HP" : "인장 완성　+15 HP");
        sound(880, 0.6, 1320);
        break;
      case "swing":
        fx.spawn("dust_puff", pos(x, 0.4), 1.4, { tint: 0xff6252 });
    }
  }
}
function result() {
  const win = loop.won,
    s = loop.stats,
    final = win && loop.bossRound && loop.region === 2;
  if (final) {
    victory();
    return;
  }
  const why =
    loop.hp <= 0
      ? "체력이 소진됐습니다"
      : s.seals < target(loop.round)
        ? "시간 인장이 부족합니다"
        : "보스가 살아남았습니다";
  panel(
    "result",
    `<div class="caption">${win ? "ECHO SAVED" : "LOOP FAILED"}</div><h2>${win ? (loop.bossRound ? "지역을 지켜냈습니다" : "분신 " + String(loop.round + 1).padStart(2, "0") + " 기록 완료") : why}</h2>
 <p>인장 ${s.seals}회 (목표 ${target(loop.round)}회)　·　분신 협력 ${s.assists}　·　시간 공명 ${s.sync}　·　처치 ${s.kills}</p>
 <div class="recap"><canvas id="route" width="1080" height="125"></canvas></div>
 <p>${!win ? "이번 루프만 다시 도전합니다. 이전 분신은 그대로 남습니다." : loop.bossRound ? "다음 지역에서 새 군단을 만듭니다. 이전 보스전은 최종 기록에 남습니다." : loop.round === 8 ? "다음은 보스전입니다. 분신 9명과 인장 두 쌍을 켜고 보스를 처치하세요." : "분신은 같은 시각에 같은 길을 갑니다. 반대편 인장을 노려보세요."}</p>
 <div class="row"><button id="review">▷ 전투 다시 보기</button><button id="redo">이번 루프 재도전　R</button></div>
 ${win ? `<div class="next">${loop.bossRound ? regions[region + 1] : "루프 " + (loop.round + 2)}　·　다음 영웅 선택</div><div class="row"><button class="gold" id="sword">1　검사</button><button class="gold" id="mage">2　마녀</button></div>` : ""}
 <div class="row">${loop.round ? '<button id="undo">직전 분신 다시 기록</button>' : ""}<button id="back">처음으로</button></div>`,
  );
  const canvas = $("route") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#98afc8";
  ctx.font = "20px Arial";
  ctx.fillText("L", 8, 29);
  ctx.fillText("R", 8, 112);
  for (const [i, f] of loop.frames.entries()) {
    ctx.fillStyle = f.hit ? "#ffdf76" : "#60f8ec";
    ctx.fillRect(35 + (1030 * i) / LENGTH, 60 + f.x * 6, 3, f.hit ? 13 : 4);
  }
  $("review").onclick = () => review(loop);
  $("redo").onclick = () => begin(region);
  $("back").onclick = title;
  if ($("undo"))
    $("undo").onclick = () => {
      const prev = tapes.at(-1)!;
      hero = prev.hero;
      tapes = tapes.slice(0, -1);
      totalKills -= totals.at(-1)!.kills;
      totalSync -= totals.pop()!.sync;
      begin(region);
    };
  if (win) {
    $("sword").onclick = () => next(0);
    $("mage").onclick = () => next(1);
  }
}
function next(i: number) {
  if (!loop.won) return;
  totals.push(loop.stats);
  totalKills += loop.stats.kills;
  totalSync += loop.stats.sync;
  hero = i;
  if (loop.bossRound) {
    archive.push(loop);
    tapes = [];
    begin(region + 1);
  } else {
    tapes = [...tapes, { hero: loop.hero, frames: loop.frames }];
    begin(region);
  }
}
function victory() {
  panel(
    "victory",
    `<div class="caption">LEGION COMPLETE</div><h2>시간의 군단이 완성되었습니다</h2><p>30루프　·　${totalKills + loop.stats.kills} 처치　·　시간 공명 ${totalSync + loop.stats.sync}회</p><p>다시 볼 보스전을 선택하세요.</p><div class="row">${regions.map((r, i) => `<button class="watch">▷　${i + 1}. ${r}</button>`).join("")}</div><button class="gold" id="new">새 군단 시작</button>`,
  );
  document
    .querySelectorAll<HTMLElement>(".watch")
    .forEach((el, i) => (el.onclick = () => review(archive[i] ?? loop)));
  $("new").onclick = title;
}
function review(battle: Loop) {
  replayReturn = mode;
  lastBattle = loop;
  loop = battle;
  frame = 0;
  paused = false;
  speed = 1;
  panel("replay");
  setScene();
  buildHUD();
  controls.innerHTML =
    '<button id="play">Ⅱ</button><button id="speed">1×</button><button id="close">종료　Esc</button>';
  $("play").onclick = () => {
    paused = !paused;
    $("play").textContent = paused ? "▶" : "Ⅱ";
  };
  $("speed").onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    $("speed").textContent = speed + "×";
  };
  $("close").onclick = endReview;
  $("track").onclick = (e) => {
    const b = $("lanes").getBoundingClientRect();
    frame = Math.max(
      0,
      Math.min(
        loop.t - 1,
        Math.round(((e.clientX - b.left) / b.width) * LENGTH),
      ),
    );
    fx.update(10);
    paint(loop.history[frame], frame);
  };
  paint(loop.history[0], 0);
}
function endReview() {
  loop = lastBattle;
  setScene();
  buildHUD();
  paint(loop.history.at(-1)!, loop.t - 1);
  if (replayReturn === "victory") victory();
  else result();
}
const held = (...args: string[]) => args.some((k) => keys.has(k));
function input(): Input {
  const jump = held("Space", "KeyW", "ArrowUp");
  if (jump) for (const k of ["Space", "KeyW", "ArrowUp"]) keys.delete(k);
  return {
    move:
      Number(held("KeyD", "ArrowRight")) - Number(held("KeyA", "ArrowLeft")),
    hit: held("KeyJ", "KeyZ"),
    skill: held("KeyL", "KeyE"),
    dash: held("KeyK", "ShiftLeft", "ShiftRight"),
    jump,
  };
}
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(e.code))
    e.preventDefault();
  const i = e.key === "1" ? 0 : e.key === "2" ? 1 : -1;
  if (e.code === "KeyM") $("mute")?.click();
  else if (mode === "home") {
    if (i >= 0) select(i);
    else if (e.code === "Enter") {
      e.preventDefault();
      start(hero);
    }
  } else if (mode === "replay") {
    if (e.code === "Escape") endReview();
    else if (e.code === "Space") $("play").click();
  } else if (e.code === "Escape") pause();
  else if (mode === "result") {
    if (e.code === "KeyR") begin(region);
    else if (i >= 0) next(i);
  } else if (mode === "fight") keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  if (mode === "fight") pause();
});
function advance(dt: number, draw = true) {
  acc += dt * FPS * (mode === "replay" ? speed : 1);
  if (mode === "fight") {
    while (acc >= 1 && mode === "fight") {
      acc--;
      const m = loop.step(input());
      frame = loop.t - 1;
      if (draw) effects(m);
      if (!loop.hp || loop.t === LENGTH) {
        if (draw) paint(m, frame);
        if (loop.won) {
          panel("rewind");
          sound(1200, 1.4, 65, 0.09);
          fx.update(10);
          labels.querySelectorAll(".pop").forEach((el) => el.remove());
        } else result();
        return;
      }
    }
  } else if (mode === "rewind") {
    frame -= Math.floor(acc) * 14;
    acc %= 1;
    if (frame <= 0) {
      frame = 0;
      paint(loop.history[0], 0);
      result();
      return;
    }
  } else if (mode === "replay") {
    if (paused) {
      acc = 0;
      return;
    }
    while (acc >= 1) {
      acc--;
      if (++frame >= loop.t) {
        endReview();
        return;
      }
      if (draw) effects(loop.history[frame]);
    }
  } else {
    acc = 0;
    return;
  }
  fx.update(dt);
  if (draw && loop.history[frame]) paint(loop.history[frame], frame);
}
async function boot() {
  [maps, models] = await Promise.all([
    Promise.all([city, sands, forest].map(loadSideMap)),
    Promise.all(
      urls.map((url, i) => Character.load(url, meta[i].default_weapons)),
    ),
    fx.load(),
  ]);
  scene.add(...maps);
  title();
  if (testing) {
    Object.assign(window, {
      testLoop: {
        run() {
          while (loop.t < LENGTH && loop.hp > 0) {
            const i = loop.t,
              w = Math.max(0, Math.floor((i - 120) / 360)),
              dest = gates[(w + loop.round) % 2];
            const x = loop.frames.at(-1)?.x ?? 0;
            keys.clear();
            if (Math.abs(x - dest) > 0.1) keys.add(dest < x ? "KeyA" : "KeyD");
            keys.add("KeyJ");
            if (i % 410 === 95) keys.add("KeyL");
            if (loop.rift?.left === 23) keys.add("Space");
            advance(1 / 60, false);
          }
          if (mode === "rewind") advance(2, false);
          return { mode, round: loop.round, region, won: loop.won };
        },
        step(n: number) {
          advance(n, false);
          if (loop?.history[frame]) paint(loop.history[frame], frame);
          renderer.render(scene, cam);
          return {
            mode,
            t: loop?.t,
            frame,
            region,
            round: loop?.round,
            stats: loop?.stats,
            hp: loop?.hp,
            x: loop?.frames.at(-1)?.x,
            units: loop?.history[frame]?.units,
          };
        },
      },
    });
    renderer.render(scene, cam);
    return;
  }
  let last = performance.now();
  function animate(now: number) {
    const dt = Math.min(0.15, (now - last) / 1000);
    last = now;
    advance(dt);
    renderer.render(scene, cam);
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}
boot().catch((err) => {
  overlay.textContent = "불러오기 실패 · " + String(err);
  console.error(err);
});
