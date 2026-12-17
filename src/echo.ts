import {
  createDuel,
  encode,
  parseSave,
  restore,
  snapshot,
  type SavedWin,
} from "./game/checkpoint";
import { chapter, chapters, chapterTips, challenger } from "./game/campaign";
import { copies, describe, habits } from "./game/imitation";
import {
  Duel,
  powers,
  REWIND,
  WITCH,
  details,
  CD,
  zone,
  shotWidth,
  boltDepth,
  type Zone,
  FPS,
  ROUNDS,
  type Moments,
  type Frame,
  type Input,
} from "./game/duel";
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

const $ = (id: string) => document.getElementById(id)!;
const overlay = $("overlay"),
  hud = $("hud"),
  labels = $("labels"),
  controls = $("controls");
const meta = [m0, m1, m2];
const urls = [u0, u1, u2];
const names = ["검사", "마녀", "도도냥"];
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
// Effects spawned from duel events follow the depth of the fighter that caused them.
let eventDepth = 0;
const pos = (x: number, y = 0, z = 0) =>
  new T.Vector3(center + x, ground + y, lane + eventDepth + z);
function arena(r: number) {
  region = r;
  [center, ground] = B.centers[r];
  maps.forEach((map, i) => (map.visible = i === r));
  $("sky").style.background = [
    "linear-gradient(#4885be,#bfe9f2 60%,#fff5cd)",
    "linear-gradient(#9969a5,#ffc68a 55%,#ffefb9)",
    "radial-gradient(ellipse at 70% 42%,#6674b4,#202344 59%,#110f25)",
  ][r];
  cam.position.copy(pos(0, 7.2, 13.6));
  cam.lookAt(pos(0, 1.1, -0.4));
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
  return el;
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
  | "verdict"
  | "rewind"
  | "result"
  | "replay"
  | "victory";

const defeats = Array(ROUNDS).fill(0);
let mode: Mode = "loading",
  hero = 0,
  loop: Duel,
  frame = 0,
  acc = 0;
let speed = 1,
  paused = false,
  archive: Duel[] = [],
  lastBattle: Duel;
const keys = new Set<string>(),
  portraits = [knight, witch];
// Debug: the ` key shows a button that wins the current duel and opens the next one.
let debug = false,
  skipping = false;
function skip() {
  if (mode === "fight") skipping = true;
  else if (mode === "result" && loop.won) next();
  else if (mode === "result") begin(loop.round);
}
function buttons() {
  controls.innerHTML = `<button id="mute">${muted ? "소리 끔" : "소리 켬"}　M</button>${mode === "fight" ? '<button id="stop">Ⅱ　Esc</button>' : ""}${debug ? '<button id="skip">DEBUG　다음 결투　N</button>' : ""}`;
  if ($("skip")) $("skip").onclick = skip;
  $("mute").onclick = () => {
    muted = !muted;
    buttons();
    sound(710);
  };
  if ($("stop")) $("stop").onclick = pause;
}
const taps = new Map<string, number>();
function panel(next: Mode, html = "") {
  mode = next;
  taps.clear();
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
  archive = [];
  defeats.fill(0);
  fixture = false;
  if (!records.length)
    try {
      const raw = localStorage.getItem(saveKey);
      if (raw) records = parseSave(raw);
    } catch {
      saveMessage = "저장 기록을 불러오지 못했습니다";
    }
  panel(
    "home",
    `<div class="stars"></div><div class="banner">✧　 MIRROR ARENA　 /　 01</div><div class="art">${dial()}<div class="portraits"></div></div>
 <div class="intro"><div class="overline">과거의 나와 벌이는 1 대 1 결투</div>
 <h1>ECHO<br><em>DUEL</em></h1>
 <p>내가 즐겨 쓰는 연계를 다음 상대가 배웁니다.<br>과거의 나를 넘어, 모든 기억이 합쳐진 메아리 군주를 쓰러뜨리세요.</p>
 <div class="roles">${portraits.map((src, i) => `<button class="role"><img src="${src}"><span><b>${names[i]}</b>${i ? "원거리 · 빙결" : "연속 베기 · 화염"}</span><kbd>${i + 1}</kbd></button>`).join("")}</div>
 <button class="launch" id="start">${records.length ? "새 여정 시작" : "첫 결투 시작"}　 <small>ENTER</small> <strong>→</strong></button>
 ${records.length ? `<button id="resume">${records.length === ROUNDS ? "엔딩과 기록 보기" : "이어하기"}　·　${records.length}전 승리　 <kbd>C</kbd></button>` : ""}</div>
 <div class="footer">${ROUNDS}번의 결투　 /　 마지막은 최종 보스 메아리 군주　 /　 결투당 최대 36초　 /　 고른 영웅으로 끝까지 싸웁니다</div>`,
  );
  document
    .querySelectorAll<HTMLElement>(".role")
    .forEach((el, i) => (el.onclick = () => select(i)));
  select(hero);
  $("start").onclick = () => start(hero);
  if ($("resume")) $("resume").onclick = resume;
}
function select(i: number) {
  hero = i;
  document
    .querySelectorAll(".role")
    .forEach((el, n) => el.classList.toggle("chosen", n === i));
  document.querySelector(".portraits")!.innerHTML = [0, 1]
    .map(() => `<img src="${portraits[i]}">`)
    .join("");
}
function start(i: number) {
  if (records.length && !$("start").dataset.confirm) {
    $("start").dataset.confirm = "yes";
    $("start").textContent = "첫 승리 시 기존 저장 교체 · 다시 눌러 시작";
    return;
  }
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
 <p>36초 안에 상대 체력을 0으로 만드세요. 동시 처치와 시간 초과는 패배입니다.<br>상대가 간파를 예고하면 연계를 끊고 패링이 끝난 뒤 공격하세요. 성공하면 BREAK가 발동합니다.<br>X를 세 번 누르면 3타째에 상대가 떠오릅니다(에어본). 떠 있거나 쓰러진 상대도 맞습니다. 머리 위 노란 게이지가 가득 차면 일어나며 잠시 무적입니다. 흰색으로 줄어드는 동안은 물러나세요.<br>맞은 쪽은 경직 동안 움직일 수 없습니다.<br>C로 패링하면 공격자가 경직되고 마법탄은 반사됩니다. 세 번 연속 헛치면 방어가 무너집니다.<br>패링이나 백스텝으로 피한 뒤 다음 공격 피해가 80% 증가합니다.<br>가까이에서 공격 중인 상대를 치면 COUNTER(+35%), 점프한 상대를 치면 AIR HIT(+40%), 등을 보인 상대를 치면 BACK ATTACK(+40%)이고 더 높이 뜹니다. S는 점프한 상대에게도 닿습니다.<br>A · ${powers[0]}　${details[0]}　·　쿨타임 ${CD.time / FPS}초${loop.past ? "　/　상대도 되감기를 씁니다" : ""}</p>
 <p>← → ↑ ↓ 이동　·　← → 두 번 달리기　·　Space 점프　·　X 공격(공중: 내려 공격)　·　Z 백스텝　·　C 패링　·　S 띄우기　·　D 강공격　·　F 필살기　(마녀는 S 얼음 기둥 · D 운석)</p>
 <div class="row"><button id="quit">처음으로</button><button id="retry">재도전</button><button class="gold" id="continue">계속하기　Esc</button></div>`,
  );
  $("continue").onclick = pause;
  $("quit").onclick = title;
  $("retry").onclick = () => begin(loop.round);
}
const group = new T.Group();
scene.add(group);
type Actor = {
  c: Character;
  tag: HTMLElement;
  shadow: T.Mesh;
  shield: HTMLElement;
  gauge: HTMLElement;
  disposed: T.MeshStandardMaterial[];
};

let actors: Actor[] = [],
  projectiles: T.Mesh[] = [];
const circle = new T.CircleGeometry(1, 32),
  shade = new T.MeshBasicMaterial({
    color: 0x081127,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!,
    g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.28, "#ffffffe0");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}
const glow = glowTexture(),
  halos = [0xff3518, 0x21ebff, 0xffbd21].map(
    (color) =>
      new T.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
  );
const ball = new T.SphereGeometry(0.17, 10, 8),
  orb = [0xff5948, 0xb7ffff, 0xffec84].map(
    (color) => new T.MeshBasicMaterial({ color }),
  );
function actor(id: number, tint: string | null, cls: string, txt: string) {
  const c = models[id].copy(),
    disposed: T.MeshStandardMaterial[] = [];
  c.root.traverse((obj) => {
    const mesh = obj as T.Mesh;
    if (!mesh.isMesh) return;
    const colorize = (mat: T.Material) => {
      const m = mat.clone() as T.MeshStandardMaterial;
      if (tint) m.color.set(tint);
      m.emissive?.set(tint ?? 0).multiplyScalar(0.19);
      m.transparent = false;
      m.opacity = 1;
      m.depthWrite = true;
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
  return { c, tag, shadow, disposed, shield: label("parryShield"), gauge: label("wake", "<i></i>") };
}
function release(a: Actor) {
  group.remove(a.c.root, a.shadow);
  a.tag.remove();
  a.shield.remove();
  a.gauge.remove();
  a.disposed.forEach((m) => m.dispose());
  a.c.root.traverse((o) => {
    if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
  });
}
function clear() {
  freeze = 0;
  $("world")
    .getAnimations()
    .forEach((a) => a.cancel());
  actors.forEach(release);
  actors = [];

  projectiles = [];
  group.clear();
  labels.innerHTML = "";
  fx.update(10);
}
// Draw every material variant once behind the loading screen: compiling a shader
// on first use froze the fight for about half a second.
function warmUp() {
  clear();
  arena(0);
  maps.forEach((map) => (map.visible = true));
  for (const [i, id] of [0, 1, 2, 0, 1, 2].entries()) {
    const a = actor(id, null, "you", "");
    a.c.root.position.copy(pos((i % 3) * 2 - 2, 0, i < 3 ? 0 : 1.5));
    if (i > 2)
      for (const m of a.disposed) {
        m.transparent = true;
        m.opacity = 0.24;
        m.depthWrite = false;
      }
    a.shadow.position.copy(a.c.root.position);
    actors.push(a);
  }
  for (const material of [...orb, ...halos]) {
    const o =
      material instanceof T.SpriteMaterial
        ? new T.Sprite(material)
        : new T.Mesh(ball, material);
    o.position.copy(pos(0, 1));
    group.add(o);
  }
  fx.warm(pos(0, 1));
  renderer.render(scene, cam);
  // Disposing the last user of a program deletes it, so keep these materials.
  actors.forEach((a) => (a.disposed.length = 0));
  clear();
}
function setScene() {
  clear();
  arena(loop.region);
  actors = [
    actor(
      loop.enemyHero,
      loop.boss ? "#b25cff" : loop.past ? "#ff6864" : null,
      "rival",
      foeName(),
    ),
    actor(loop.hero, null, "you", "나 ▼"),
  ];
  actors.push(
    actor(loop.enemyHero, "#ef91ff", "rival", "되감기"),
    actor(loop.hero, "#67fff5", "you", "되감기"),
  );
  if (loop.partner)
    actors.push(actor(loop.partner.hero, "#db75ff", "rival", "협공"));
  for (const a of actors.slice(2)) {
    a.shadow.visible = a.c.root.visible = false;
    a.tag.hidden = a.shield.hidden = a.gauge.hidden = true;
    for (const m of a.disposed) {
      m.transparent = true;
      // Rewind echoes (2, 3) stay faint; the boss's assist (4) is a real attacker.
      m.opacity = a === actors[4] ? 0.46 : 0.24;
      m.depthWrite = false;
    }
  }
  if (!loop.past) actors[0].c.root.scale.setScalar(1.6 / meta[2].height_m);
  if (loop.boss) actors[0].c.root.scale.multiplyScalar(BOSS_SCALE);
  actors[2].c.root.scale.copy(actors[0].c.root.scale);
}
const BOSS_SCALE = 1.45;
const foeName = () =>
  loop.boss ? "메아리 군주" : loop.past ? "과거의 나" : "도도냥";
const saveKey = "echo-duel.v1" + (testing ? ".test" : "");
let records: SavedWin[] = [],
  commands: number[] = [],
  seed = 0,
  saveMessage = "",
  fixture = false;
function saveVictory() {
  if (fixture) return;
  records = records.slice(0, loop.round);
  records.push(snapshot(loop, seed, commands));
  try {
    localStorage.setItem(saveKey, JSON.stringify(records));
    saveMessage = "✓　" + records.length + "전까지 저장됨";
  } catch {
    saveMessage = "저장 공간을 사용할 수 없습니다 · 현재 창에서만 유지됩니다";
  }
}
function resume() {
  unlock();
  try {
    const wins = restore(records);
    loop = wins.pop()!;
    archive = wins;
    hero = loop.hero;
    for (const d of [...wins, loop]) defeats[d.round] = d.losses;
    frame = loop.t - 1;
    setScene();
    buildHUD();
    paint(loop.history[frame], frame);
    result();
  } catch {
    $("resume").textContent = "이 기록을 복구할 수 없습니다";
  }
}
function begin(round: number) {
  seed = Math.floor(Math.random() * 4294967296);
  commands = [];
  loop = createDuel(archive, hero, 0, defeats[round], seed);
  frame = 0;
  panel("fight");
  setScene();
  buildHUD();
  sound(330, 0.38, 720);
}
function buildHUD() {
  const right = loop.start > 0;
  hud.innerHTML = `<canvas id="ranges" width="1920" height="1080"></canvas><div class="duelBar live ${right ? "right" : ""}"><strong>나　/　${names[loop.hero]}</strong><span id="health"></span><div class="bar"><i></i><div id="hp"></div></div></div>
 <div class="duelBar past ${right ? "" : "right"}"><strong>${loop.boss ? "최종 보스　/　메아리 군주" : loop.past ? "과거의 나　/　" + names[loop.enemyHero] : "도도냥　/　첫 상대"} <em id="sync"></em></strong><span id="enemyHealth"></span><div class="bar"><i></i><div id="enemyHP"></div></div></div>
 <div class="wave"><em>${chapters[chapter(loop.round)]}　 ·　 ${loop.round + 1} / ${ROUNDS}</em><span id="timer"></span></div>
 <div class="tip" id="tip"></div><div id="flash"></div><div id="combo"></div>
 <div class="skills"><div class="walk"><kbd>←→↑↓</kbd> 이동　<kbd>Space</kbd> 점프</div>
 ${[
   ["X", "공격", "attack"],
   ["Z", "백스텝", "dash"],
   ["C", "패링", "parry"],
   ["S", loop.hero ? "얼음 기둥" : "띄우기", "launch"],
   ["D", loop.hero ? "운석" : "강공격", "heavy"],
   ["F", "필살기", "skill"],
   ["A", powers[loop.ability], "time"],
 ]
   .map(
     ([key, name, id]) =>
       `<div class="action" id="${id}Slot"><kbd>${key}</kbd><span>${name}</span><strong id="${id}"></strong><i></i></div>`,
   )
   .join("")}</div>
 <div id="track"><div class="tracksHead"><span>${loop.past ? "<strong>● 과거의 나</strong>　 /　 " : ""}● 내 기록</span><span>│ 공격　 ◆ 필살기　 ━ 백스텝　 <b>━ 패링</b></span></div>
 <canvas id="lanes" width="1600" height="${loop.past ? 52 : 28}"></canvas><div id="needle"></div></div>`;
  drawTimeline();
}
let painted = 0;
/** The strongest habits a past self took over, with the recorded rate */
const rate = (r: { hits: number; total: number }) => Math.round((100 * r.hits) / Math.max(1, r.total));
const learnt = (tape: NonNullable<Duel["past"]>) =>
  (tape.memory ?? [])
    .filter((r) => r.trained)
    .sort((a, b) => rate(b) - rate(a))
    .slice(0, 3)
    .map((r) => `${r.name} ${rate(r)}%`)
    .join("　·　");
const span = () => (mode === "replay" ? Math.max(1, loop.t - 1) : loop.length);
const clockText = (t: number) => (t / FPS).toFixed(2) + "초";

function drawTimeline() {
  const canvas = $("lanes") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  const h = 26;
  ctx.fillStyle = "#ffffff20";
  ctx.fillRect(0, canvas.height - 13, 1600, 2);
  if (loop.past) {
    ctx.fillRect(0, 13, 1600, 2);
    ctx.fillStyle = "#ff6c73";
    for (let t = 0; t < loop.history.length; t++)
      mark(ctx, t, loop.history[t].units[0], h, 0);
  }
  ctx.fillStyle = "#65fff0";
  for (let t = 0; t < loop.frames.length; t++)
    mark(ctx, t, loop.frames[t], h, loop.past ? 1 : 0);
  painted = loop.frames.length;
}
function mark(
  ctx: CanvasRenderingContext2D,
  t: number,
  f: Frame,
  h: number,
  i: number,
) {
  const x = (t * 1599) / span(),
    top = i * h;
  if (f.parry) {
    ctx.fillStyle = "#ffcf56";
    ctx.fillRect(x, top + h * 0.4, 2, 8);
    ctx.fillStyle = i === 0 && loop.past ? "#ff6c73" : "#65fff0";
  } else if (f.hit === 2) {
    ctx.fillRect(x, top, 9, h);
    ctx.fillStyle = "white";
    ctx.fillRect(x + 3, top + 1, 3, h - 2);
    ctx.fillStyle = i === 0 && loop.past ? "#ff6c73" : "#65fff0";
  } else if (f.hit) ctx.fillRect(x, top + 1, 3, h - 2);
  else if (f.dash) ctx.fillRect(x, top + h * 0.4, 2, 5);
  else if (t % 3 === 0) ctx.fillRect(x, top + h * (0.48 - f.x * 0.047), 3, 2);
}

function display(m: Moments, t: number) {
  $("sync").textContent = m.sync === undefined ? "" : `SYNC ${m.sync}%`;
  $("combo").textContent = m.combo >= 3 ? m.combo + " HIT" : "";
  $("parry").classList.toggle("goldText", m.units[1].parry);
  $("health").textContent = m.hp + " / " + loop.maxHp;
  $("hp").style.width = (m.hp / loop.maxHp) * 100 + "%";
  $("enemyHealth").textContent = m.enemyHP + " / " + loop.maxEnemy;
  $("enemyHP").style.width = (m.enemyHP / loop.maxEnemy) * 100 + "%";
  for (const id of ["hp", "enemyHP"]) {
    const fill = $(id),
      bar = fill.parentElement!;
    bar.style.setProperty("--life", fill.style.width);
    bar.classList.toggle("critical", parseFloat(fill.style.width) <= 25);
  }
  const left = loop.length - t - 1;
  $("timer").textContent =
    mode === "replay"
      ? clockText(t) + " / " + clockText(loop.t - 1)
      : (Math.ceil(left / 6) / 10).toFixed(1) + "s";
  $("timer").classList.toggle("urgent", mode === "fight" && left <= 300);
  if (mode === "fight" && m.units[1].down > 0)
    $("combo").textContent = m.units[1].escape
      ? "기상 · 무적"
      : m.units[1].y > 0
        ? "공중 · 피격 중"
        : "다운 · 피격 중";
  $("timeSlot").title = details[loop.ability];
  if (mode === "replay") $("track").setAttribute("aria-valuenow", String(t));

  const f = m.units[1];
  function cooldown(id: string, ticks: number, total: number, ready: string) {
    const slot = $(id + "Slot");
    slot.classList.toggle("cooling", ticks > 0);
    slot.style.setProperty(
      "--fill",
      (ticks > 0 ? Math.max(0, 1 - ticks / Math.max(1, total)) : 1) * 100 + "%",
    );
    $(id).textContent =
      ticks > 0 ? (Math.ceil((ticks * 10) / FPS) / 10).toFixed(1) + "s" : ready;
  }
  cooldown(
    "attack",
    m.attackCD,
    m.attackTotal,
    f.chain && f.chain < 3 ? f.chain + 1 + "타" : "준비",
  );
  cooldown("parry", m.parryCD, CD.parry, "준비");
  cooldown("dash", m.dash, CD.dash, "준비");
  cooldown("skill", m.skill, CD.skill, "준비");
  cooldown("launch", m.launchCD, CD.launch, "준비");
  cooldown("heavy", m.heavyCD, CD.heavy, "준비");
  // Rewind needs two seconds of history, then recharges on its cooldown.
  cooldown("time", m.spent[1] ? m.timeCD : Math.max(0, REWIND - 1 - t), m.spent[1] ? CD.time : REWIND, "준비");
  $("attackSlot").dataset.chain = String(f.chain);
  $("attackSlot").querySelector("span")!.textContent = f.chain
    ? f.chain + "타" + (m.queued ? " ›" : "")
    : "공격";
  const tip = $("tip");
  tip.textContent =
    m.bonus > 0
      ? "반격 준비　·　다음 타격 ×1.8"
      : !loop.past
        ? t < 220
          ? "← → ↑ ↓ 이동, ← → 두 번 달리기　·　X 세 번: 3타째에 상대가 떠오릅니다"
          : t < 420
            ? loop.hero === 0
              ? "S 띄우기 → 떠 있는 상대에게 X 연타로 공중 콤보　·　D 강공격은 상대를 멀리 날립니다"
              : "S 얼음 기둥으로 띄우고 X로 이어 맞히기　·　D 운석은 느리지만 강합니다"
            : t < 620
              ? "맞기 직전 C로 패링, Z로 백스텝. 맞는 동안에는 움직일 수 없습니다."
              : t < 800
                ? "머리 위 노란 게이지가 차면 상대가 무적으로 일어납니다　·　차기 전에 몰아치고, 흰색이면 빠지세요"
                : "바닥의 청록색은 내 공격 범위, 붉은색은 상대 범위　·　↑ ↓로 비켜서면 피합니다"
        : t < 300
          ? `상대가 익힌 습관　·　${learnt(loop.past) || describe(loop.past.style)}`
          : t < 420
            ? "공격이 닿기 직전 C로 패링하세요"
            : "";
  if (!m.bonus && loop.past && t < 130)
    tip.textContent = chapterTips[chapter(loop.round)];
  if (m.frozen.some(Boolean))
    tip.textContent =
      (m.frozen[1] ? "내 시간 정지" : "상대 시간 정지") +
      "　·　" +
      (Math.max(...m.frozen) / 60).toFixed(1) +
      "초";
  else if (!m.bonus && !m.spent[1] && !loop.past && t >= 120 && t < 255)
    tip.textContent =
      "A · 되감기　/　희미한 잔상 자리(2초 전)로 위치와 체력이 돌아갑니다";
  if (!m.frozen.some(Boolean) && m.bonus > 0)
    tip.textContent =
      "반격 ×1.8　·　" + (Math.ceil(m.bonus / 6) / 10).toFixed(1) + "초";
  tip.hidden = !tip.textContent || mode !== "fight";
  const canvas = $("lanes") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  for (; painted < loop.frames.length; painted++) {
    if (loop.past) {
      ctx.fillStyle = "#ff6c73";
      mark(ctx, painted, loop.history[painted].units[0], 26, 0);
    }
    ctx.fillStyle = "#65fff0";
    mark(ctx, painted, loop.frames[painted], 26, loop.past ? 1 : 0);
  }
  $("needle").style.left = (100 * t) / span() + "%";
}

// Project the same bounds used by contact checks onto the fighting lane.
function drawRanges(m: Moments) {
  const canvas = $("ranges") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  const w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  function project(x: number, y: number, z = 0) {
    const v = pos(x, y, z).project(cam);
    return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2];
  }
  // Hit boxes are drawn on the floor so their depth (front-back) is readable.
  function floor(
    left: number,
    right: number,
    z: number,
    half: number,
    color: string,
    active: boolean,
  ) {
    const corners = [
      project(left, 0.03, z - half),
      project(right, 0.03, z - half),
      project(right, 0.03, z + half),
      project(left, 0.03, z + half),
    ];
    ctx.save();
    ctx.beginPath();
    corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = color + (active ? "5c" : "26");
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#071126aa";
    ctx.lineWidth = active ? 7 : 5;
    ctx.stroke();
    if (!active) ctx.setLineDash([14, 7]);
    ctx.strokeStyle = color;
    ctx.lineWidth = active ? 4 : 2.5;
    if (active) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
    }
    ctx.stroke();
    ctx.restore();
  }
  function outline(box: Zone, color: string, active: boolean) {
    floor(box.left, box.right, box.z ?? 0, box.half ?? 0.6, color, active);
  }
  function trajectory(f: Frame, hero: number, color: string) {
    const end = f.x + f.dir * (hero === 2 ? 13.225 : 14.625);
    floor(
      Math.min(f.x, end),
      Math.max(f.x, end),
      f.z ?? 0,
      boltDepth,
      color,
      false,
    );
    const [x, y] = project(f.x, f.y + 1, f.z ?? 0),
      [to] = project(end, f.y + 1, f.z ?? 0);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.83;
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(to, y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let px = x + f.dir * 65; (to - px) * f.dir > 0; px += f.dir * 135) {
      ctx.beginPath();
      ctx.moveTo(px - 9 * f.dir, y - 8);
      ctx.lineTo(px, y);
      ctx.lineTo(px - 9 * f.dir, y + 8);
      ctx.stroke();
    }
    ctx.restore();
  }
  m.units.forEach((f, i) => {
    if (f.down || (!f.wind && !f.hit) || f.air === "dive" || (f.move === "heavy" && f.aim)) return;
    const hero = i ? loop.hero : loop.enemyHero;
    const box = zone(f, hero);
    const ranged =
      (hero === 1 && !f.ultimate && !f.move) ||
      (hero === 2 && (m.units[1].x - f.x) * f.dir >= 2.3);
    if (ranged) return trajectory(f, hero, i ? "#79fff2" : "#ff9599");
    outline(
      box,
      i ? (f.chain === 3 ? "#ffe06c" : "#59fff1") : "#ff6269",
      !!f.hit || f.wind <= 4,
    );
  });
  for (const b of m.meteors)
    outline(zone(b.frame, 1), b.owner ? "#59fff1" : "#ff6269", b.ticks <= 4);
  if (m.assist && loop.partner)
    if (loop.partner.hero === 1 && !m.assist.ultimate && !m.assist.move)
      trajectory(m.assist, 1, "#e8a4ff");
    else
      outline(zone(m.assist, loop.partner.hero), "#e8a4ff", m.assist.wind < 6);
  for (const b of m.shots)
    floor(
      b.x - shotWidth,
      b.x + shotWidth,
      b.z ?? 0,
      boltDepth,
      b.reflected || b.finisher ? "#ffe95c" : b.owner ? "#62fff2" : "#ff605e",
      true,
    );
}
function paint(m: Moments, t: number) {
  drawRanges(m);
  m.units.forEach((f, i) => {
    const a = actors[i],
      z = f.z ?? 0;
    a.c.root.position.copy(pos(f.x, f.y, z));
    a.c.root.rotation.y = f.yaw ?? (f.dir * Math.PI) / 2;
    a.c.sampleDuel(f);
    const fade =
      !!f.escape && (reduced.matches || Math.floor(t / 7) % 2 === 0);

    a.tag.classList.toggle("invulnerable", !!f.escape);
    a.shield.hidden = !f.parry;
    if (f.parry) place(a.shield, pos(f.x, f.y + 1, z + 0.34));
    for (const material of a.disposed) {
      if (material.transparent !== fade) {
        material.transparent = fade;
        material.opacity = fade ? 0.32 : 1;
        material.depthWrite = !fade;
        material.needsUpdate = true;
      }
      const em = material.emissive;
      if (!em) continue;
      if (f.flash > 0)
        em.set(i ? 0xffbbae : 0xfff1c4).multiplyScalar(f.flash * 0.27);
      else if (f.parry) em.set(0xffc341).multiplyScalar(0.38);
      else em.set(!i && loop.past ? 0xff6864 : 0).multiplyScalar(0.19);
    }
    a.shadow.position.copy(pos(f.x, 0.026, z));
    a.shadow.scale.set(0.55, 0.38, 1).multiplyScalar(!i && loop.boss ? BOSS_SCALE : 1);
    const overlap = Math.abs(m.units[0].x - m.units[1].x) < 1.25 && Math.abs((m.units[0].z ?? 0) - (m.units[1].z ?? 0)) < 0.9;
    place(a.tag, pos(f.x, f.y + 2.22 + (!i && overlap ? 0.58 : 0), z));
    // Yellow: fills as a combo lands; white: protected, drains until it can be hit again.
    a.gauge.hidden = !f.gauge;
    if (f.gauge) {
      a.gauge.classList.toggle("safe", !!f.escape);
      (a.gauge.firstElementChild as HTMLElement).style.width = f.gauge * 100 + "%";
      place(a.gauge, pos(f.x, f.y + 2.22 + (!i && overlap ? 0.58 : 0), z));
    }
    if (!i) {
      a.tag.textContent = m.wind
        ? "!　" + (m.wind / FPS).toFixed(1) + "s"
        : f.guard
          ? "회피"
          : foeName();
      a.tag.classList.toggle("warn", !!m.wind);
    } else a.tag.textContent = f.guard ? "회피" : m.bonus ? "반격 ▼" : "나 ▼";
    if (!i && m.phaseTwo && !m.wind) a.tag.textContent = "초월 · 각성";
    if (f.down || f.escape)
      a.tag.textContent = f.escape ? "기상 · 무적" : f.y > 0 ? "공중" : "다운";
    else if (f.parry) a.tag.textContent = "◇ 패링";
    else if (f.stun > 14) a.tag.textContent = "경직";
    a.tag.classList.toggle("ready", f.parry);
  });
  if (actors[4]) {
    const a = actors[4],
      f = m.assist;
    a.tag.hidden = !f;
    a.c.root.visible = !!f;
    if (f) {
      a.tag.textContent = "협공 · " + (f.wind / FPS).toFixed(1) + "초";
      a.c.sampleDuel(f);
      a.c.root.position.copy(pos(f.x, f.y, (f.z ?? 0) - 0.48));
      a.c.root.rotation.y = (f.dir * Math.PI) / 2;
      place(a.tag, pos(f.x, f.y + 3.05, f.z ?? 0));
    }
  }
  // Rewind echoes replay where each side stood two seconds ago: A returns there.
  m.ghosts.forEach((f, i) => {
    const a = actors[2 + i];
    a.c.root.visible = !!f;
    if (f) {
      a.c.sampleDuel(f);
      a.c.root.position.copy(pos(f.x, f.y, f.z ?? 0));
      a.c.root.rotation.y = (f.dir * Math.PI) / 2;
    }
  });
  for (let i = 0; i < Math.max(projectiles.length, m.shots.length); i++) {
    const b = m.shots[i];
    if (!projectiles[i]) {
      const mesh = new T.Mesh(ball, orb[0]);
      const trail = new T.Sprite(halos[0]);
      mesh.add(trail);
      group.add(mesh);
      projectiles.push(mesh);
    }
    const mesh = projectiles[i];
    mesh.visible = !!b;
    if (b) {
      mesh.position.copy(pos(b.x, b.y, b.z ?? 0));
      const index = b.reflected || b.finisher ? 2 : b.owner;
      mesh.material = orb[index];
      const trail = mesh.children[0] as T.Sprite;
      trail.material = halos[index];
      trail.scale.set(b.reflected ? 2.3 : 1.5, 0.78, 1);
      trail.position.x = -b.dir * 0.23;
      mesh.scale.setScalar(b.finisher ? 1.75 : b.owner ? 1 : 1.34);
    }
  }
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
let freeze = 0;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
function impact(x: number, y: number, force: number, parry = false) {
  if (mode === "fight")
    freeze = Math.max(freeze, parry ? 0.092 : force === 2 ? 0.072 : 0.038);
  const ring = label("impact" + (parry ? " goldRing" : ""));
  place(ring, pos(x, y, 0.6));
  ring.onanimationend = () => ring.remove();
  if (!reduced.matches) {
    const d = force * 3;
    $("world")
      .getAnimations()
      .forEach((a) => a.cancel());
    $("world").animate(
      [0, -1, 0.6, -0.36, 0.19, 0].map((k) => ({
        transform:
          "scale(1.017) translate(" + d * k + "px," + d * k * 0.58 + "px)",
      })),
      { duration: force === 2 ? 185 : 115 },
    );
  }
  sound(force === 2 ? 155 : 208, 0.14, 36, 0.095);
  if (!audio || muted || testing) return;
  const buf = audio.createBuffer(
      1,
      Math.floor(audio.sampleRate * 0.085),
      audio.sampleRate,
    ),
    data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++)
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
  const src = audio.createBufferSource(),
    g = audio.createGain(),
    filter = audio.createBiquadFilter();
  src.buffer = buf;
  filter.type = "lowpass";
  filter.frequency.value = parry ? 7800 : 2400;
  g.gain.value = 0.12 * force;
  src.connect(filter).connect(g).connect(audio.destination);
  src.start();
}
function effects(m: Moments) {
  const heavy = m.events.some((e) => e.type === "heavy");
  for (const { type, x, n, owner } of m.events) {
    const mine = owner === 1;
    const hitTarget = type === "damage" || type === "hurt";
    eventDepth =
      type === "splash" || type === "pillar" || type.startsWith("meteor") ? n : (m.units[hitTarget ? 1 - owner : owner]?.z ?? 0);
    switch (type) {
      case "airStart":
        sound(n ? 520 : 300, 0.14, n ? 900 : 140, 0.03);
        break;
      case "slam":
        fx.spawn("swordsman_slash_wide", pos(x, 0.35, 0.2), 3.1, {
          dur: 0.24,
          tint: mine ? 0xffffff : 0xff5252,
        });
        fx.spawn("dust_puff", pos(x, 0.15), 3.2);
        impact(x, 0.4, 1);
        sound(90, 0.32, 40, 0.08);
        break;
      case "dive":
        fx.spawn("witch_cast_glow", pos(x, m.units[owner].y + 0.7), 1.4, {
          dur: 0.18,
          tint: mine ? 0x72fff4 : 0xff818b,
        });
        sound(mine ? 860 : 450, 0.16, 240);
        break;
      case "splash":
        fx.spawn("dust_puff", pos(x, 0.1), 1.4, {
          tint: owner ? 0x72fff4 : 0xff818b,
        });
        break;
      case "summon":
        pulse("메아리 군주　·　두 번째 잔상을 불러냅니다");
        fx.spawn("witch_magic_burst", pos(x, 1), 4, { tint: 0xd98bff });
        sound(160, 0.6, 620);
        break;
      case "awaken":
        pulse(loop.boss ? "메아리 군주 각성　·　마지막 단계" : "초월　·　모든 기억이 깨어납니다");
        fx.spawn("witch_magic_burst", pos(x, 1), 5);
        sound(120, 0.8, 940);
        break;
      case "crack":
        pulse(mine ? "방어 붕괴 · 패링 3회 실패" : "상대 방어 붕괴");
        impact(x, 1, 2);
        break;
      case "time":
        pulse(
          (mine ? "나" : "과거의 나") + "　·　" + (powers[n] ?? "이전 기록"),
        );
        fx.spawn("witch_cast_glow", pos(x, 1), 4);
        sound(880, 0.55, 180);
        break;
      case "clash":
        pulse("CLASH　·　필살기 충돌");
        impact(x, 1, 2, true);
        fx.spawn("witch_magic_burst", pos(x, 1), 5);
        break;
      case "wall":
        pulse("벽 충돌　·　추가 경직");
        impact(x, 1, 2);
        break;
      case "cue":
        pulse("예측 · " + habits[n] + "　/　박자를 바꾸세요");
        sound(390, 0.22, 190);
        break;
      case "bait":
        pop(x, 2.9, "페인트", "#ffae95");
        break;
      case "launch":
        pulse(owner ? "띄우기!　X로 공중 콤보" : "에어본 · 공중에 떴습니다");
        sound(215, 0.3, 900, 0.055);
        break;
      case "land":
        fx.spawn("dust_puff", pos(x, 0.22, 0.45), 2);
        sound(100, 0.17, 32, 0.06);
        break;
      case "guard":
        sound(500, 0.12, 890, 0.025);
        break;
      case "parry": {
        const y = m.units[owner].y + 1;
        impact(x, y, 2, true);
        fx.spawn("swordsman_parry", pos(x, y, 0.55), 3.2);
        pulse(
          mine
            ? n
              ? "패링  ·  마법탄 반사"
              : "패링  ·  반격 기회"
            : "상대 패링!",
        );
        sound(1240, 0.38, 970, 0.065, "sine");
        sound(1980, 0.27, 1720, 0.04, "sine");
        break;
      }
      case "bolt":
        fx.spawn(
          "witch_cast_glow",
          pos(x + m.units[owner].dir * 0.68, m.units[owner].y + 1, 0.42),
          m.units[owner].chain === 3 ? 2 : 1.15,
          { dur: 0.18, tint: mine ? 0x72fff4 : 0xff818b },
        );

        sound(mine ? 740 : 390, 0.17, 220);
        break;
      case "counter":
        pulse("✦　완벽 회피");
        fx.spawn("level_up", pos(x, 1.2), 3);
        sound(660, 0.35, 1320);
        break;
      case "copy":
        pop(x, 3.6, "COPY · " + habits[n], "#e3a6ff").classList.add("copied");
        sound(540, 0.2, 810, 0.035, "sine");
        break;
      case "counterHit":
      case "airHit":
      case "backAttack": {
        const y = (m.units[1 - owner]?.y ?? 0) + 1,
          color = !mine ? "#ff5a4a" : type === "counterHit" ? "#ffb52e" : type === "airHit" ? "#7fe3ff" : "#c79bff";
        pop(x, y + 2.35, type === "counterHit" ? "COUNTER!" : type === "airHit" ? "AIR HIT!" : "BACK ATTACK!", color).classList.add("opening");
        fx.spawn("sparkle", pos(x, y, 0.6), 3.2, { dur: 0.3, tint: new T.Color(color).getHex() });
        impact(x, y, 2);
        sound(type === "counterHit" ? 980 : 760, 0.28, 1500, 0.05);
        break;
      }
      case "armor":
        pop(x, 3.3, "ARMOR", "#ffe27a");
        fx.spawn("sparkle", pos(x, 1.1, 0.5), 2.2, { dur: 0.25, tint: 0xffd36a });
        sound(300, 0.12, 240, 0.04, "square");
        break;
      case "blowback":
        for (let i = 0; i < 3; i++)
          fx.spawn("dust_puff", pos(x + n * i * 1.3, 0.25), 2.6 - i * 0.5, { vel: new T.Vector3(n * 5, 0.6, 0) });
        sound(190, 0.4, 40, 0.1);
        break;
      case "jump":
        sound(250, 0.16, 500);
        break;
      case "step":
        if (!reduced.matches)
          fx.spawn(
            "dust_puff",
            pos(x - m.units[owner].dir * 0.22, 0.09, 0.25),
            0.56,
            { dur: 0.19 },
          );
        if (mine) sound(115, 0.065, 48, 0.014);
        break;
      case "launchStart":
        sound(mine ? 330 : 240, 0.12, 620, 0.03);
        break;
      case "heavyStart":
        sound(mine ? 140 : 110, 0.5, 70, 0.05, "sawtooth");
        if (!reduced.matches)
          fx.spawn("dust_puff", pos(x, 0.3), 1.6, { tint: mine ? 0xffe9a0 : 0xff6a5c });
        break;
      case "uppercut": {
        // The blade rises with the target: sparks climb from the ground and the dust kicks up.
        const tint = mine ? 0xa8fff6 : 0xff5252;
        fx.spawn("swordsman_slash_wide", pos(x, 1.2, 0.2), 3.4, {
          dur: 0.28,
          tint,
          vel: new T.Vector3(0, 4, 0),
        });
        fx.spawn("sparkle", pos(x, 0.5, 0.3), 2.4, {
          dur: 0.34,
          tint,
          vel: new T.Vector3(0, 7, 0),
        });
        fx.spawn("dust_puff", pos(x, 0.2), 2.2);
        impact(x, 1.2, 1);
        sound(mine ? 520 : 360, 0.18, 1200, 0.04, "sawtooth");
        break;
      }
      case "pillar": {
        // Ice erupts under the marked spot and carries the target up.
        const tint = mine ? 0xffffff : 0xff6a6a;
        fx.spawn("witch_ice_burst", pos(x, 0.9, 0.3), 3.2, { tint });
        fx.spawn("witch_ice_burst", pos(x, 0.5, 0.2), 2.4, {
          dur: 0.34,
          tint,
          vel: new T.Vector3(0, 5, 0),
        });
        impact(x, 1, 1);
        sound(mine ? 900 : 620, 0.24, 1700, 0.04, "triangle");
        break;
      }
      case "meteorStart": {
        // Falls for exactly the wind-up, landing on the hit tick.
        const fall = (WITCH.heavy.pending + (mine ? 0 : 4)) / FPS,
          height = 6.5;
        fx.spawn("witch_meteor", pos(x, height + 0.8, 0.3), 2.8, {
          dur: fall,
          tint: mine ? 0xffffff : 0xff7a7a,
          vel: new T.Vector3(0, -height / fall, 0),
        });
        sound(mine ? 620 : 480, 0.6, 120, 0.04, "sawtooth");
        break;
      }
      case "meteor":
        fx.spawn("witch_fire_burst", pos(x, 1, 0.3), 5, { tint: mine ? 0xffffff : 0xff7a7a });
        fx.spawn("dust_puff", pos(x, 0.2), 3.6);
        impact(x, 0.8, 2);
        sound(64, 0.6, 28, 0.13);
        break;
      case "smash":
        fx.spawn("swordsman_slash_wide", pos(x, 0.9, 0.2), 4.2, {
          dur: 0.32,
          tint: mine ? 0xffd36a : 0xff3b3b,
        });
        fx.spawn("dust_puff", pos(x, 0.2), 3.4);
        impact(x, 0.8, 2);
        sound(70, 0.55, 30, 0.12);
        break;
      case "escape":
        pulse(mine ? "기상 · 연속 피격에서 벗어납니다" : "상대 기상 · 잠시 무적");
        sound(880, 0.2, 440, 0.03, "sine");
        break;
      case "dash":
        fx.spawn("dust_puff", pos(x, 0.2), 1.5);
        sound(420, 0.2, 60);
        break;
      case "damage":
      case "hurt": {
        const y = m.units[1 - owner].y + 1;
        impact(x, y, heavy ? 2 : 1);
        const el = pop(
          x,
          y + 1.55,
          mine ? String(n) : "−" + n,
          mine ? "#ffeb9d" : "#ff897a",
        );
        if (heavy) el.classList.add("critical");
        fx.spawn("hit_spark", pos(x, y, 0.56), heavy ? 2.35 : 1.48, {
          tint: mine ? 0xffeeab : 0xff7567,
        });
        if (!mine) {
          $("game").classList.add("hurt");
          setTimeout(() => $("game").classList.remove("hurt"), 145);
        }
        if (heavy) fx.spawn("dust_puff", pos(x, 0.24), 2.5);
        break;
      }
      case "slash": {
        const f = m.units[owner],
          n = f.chain || 1;
        fx.spawn(
          "swordsman_slash_wide",
          pos(x, f.y + [0, 1.12, 0.8, 1.23][n], 0.42),
          [0, 2.32, 2.74, 3.35][n],
          {
            dur: n === 3 ? 0.29 : 0.17,
            tint: mine ? 0xffffff : 0xff5252,
          },
        );
        sound(
          [0, 370, 285, 220][n],
          n === 3 ? 0.23 : 0.12,
          55,
          mine ? 0.03 : 0.018,
          "sawtooth",
        );
        break;
      }
      case "blaze":
      case "ice":
        for (let i = -2; i <= 2; i++)
          fx.spawn(
            type === "ice" ? "witch_ice_burst" : "swordsman_holy_blaze",
            pos(x + i * 1.75, 1, 0.35),
            3.3,
            { tint: mine ? 0xffffff : 0xff5555 },
          );
        if (mine) sound(100, 0.55, 800, 0.09);
        break;
      case "swing":
        fx.spawn("dust_puff", pos(x, 0.4), 1.4, { tint: 0xff6252 });
    }
  }
  const signal = m.events.find(
    (e) => e.type === "read" || e.type === "break" || e.type === "perfect",
  );
  eventDepth = 0;
  if (signal) {
    const msg = m.events.some((e) => e.type === "read")
      ? "READ　·　습관 간파"
      : signal.type === "break"
        ? "BREAK　·　예측 격파"
        : signal.owner
          ? "PERFECT　·　정밀 패링"
          : "상대 정밀 패링";
    pulse(msg);
    sound(720, 0.45, 1450);
    if (mode === "fight") freeze = Math.max(freeze, 0.155);
    fx.spawn("level_up", pos(signal.x, 1), 3);
  }
}
// Win or loss in large letters, held before the rewind (win) or the result screen (loss).
const VERDICT = 1.4 * FPS;
function verdict() {
  const win = loop.won;
  panel(
    "verdict",
    `<div class="verdictBanner ${win ? "win" : "lose"}"><b>${win ? "승리" : "패배"}</b><span>${win ? "VICTORY" : "DEFEAT"}</span><small>${win ? "상대를 쓰러뜨렸습니다" : loop.hp > 0 ? "시간 초과" : loop.enemyHP > 0 ? "체력이 0이 되었습니다" : "동시 처치"}</small></div>`,
  );
  freeze = 0;
  labels.querySelectorAll(".pop").forEach((el) => el.remove());
  if (win) [523, 659, 784].forEach((f) => sound(f, 0.9, f, 0.06));
  else sound(220, 1.2, 60, 0.09);
}
function result() {
  const win = loop.won,
    final = win && loop.round === ROUNDS - 1;
  const all = [...archive, loop],
    nextFoe = win && !final ? challenger(all) : undefined;
  // Only habits that appeared, the strongest first, with the change since the previous duel.
  const before = archive.at(-1)?.analysis;
  const rows = loop.analysis
    .map((r, i) => ({ r, i, change: before && before[i].total > 2 && r.total > 2 ? rate(r) - rate(before[i]) : 0 }))
    .filter(({ r }) => r.hits > 0)
    .sort((a, b) => Number(b.r.trained) - Number(a.r.trained) || rate(b.r) - rate(a.r))
    .slice(0, 10);
  const reason =
    loop.hp === 0
      ? loop.enemyHP === 0
        ? "동시 처치"
        : loop.boss
          ? "메아리 군주에게 패배했습니다"
          : loop.past
          ? "과거의 나에게 패배했습니다"
          : "도도냥에게 패배했습니다"
      : "시간 초과";
  panel(
    final ? "victory" : "result",
    `<div class="outcome ${win ? "win" : "lose"}">${win ? "승리" : "패배"}</div>
 <div class="caption">${final ? "GAME CLEAR" : win ? "VICTORY" : "DEFEAT"}　 /　 ${String(loop.round + 1).padStart(2, "0")}</div>
 <h2>${final ? "메아리 군주를 쓰러뜨렸습니다" : win ? (loop.past ? "과거의 나를 넘어섰습니다" : "이제 자리를 바꿉니다") : reason}</h2>
 <p>${(loop.t / FPS).toFixed(2)}초　·　내 체력 ${loop.hp}　·　상대 체력 ${loop.enemyHP}　·　패링 ${loop.parries}회　·　완벽 회피 ${loop.dodges}회</p>
 <section class="report"><header>MEMORY　/　행동 분석　　<span>${loop.sync === undefined ? "" : `SYNC ${loop.sync}%　 ·　 따라 함 ${loop.copies}　 ·　 `}간파당함 ${loop.reads}　 ·　 예측 격파 ${loop.breaks}　 ·　 정밀 패링 ${loop.perfects}</span></header>
 <div>${rows
   .map(({ r, i, change }) => `<button data-tick="${r.tick}" class="${r.trained ? "learned" : ""}"><b>${r.name}</b><strong>${rate(r)}%${change ? `<em>${change > 0 ? "▲" : "▼"}${Math.abs(change)}</em>` : ""}</strong><i style="--w:${rate(r)}%"></i><small>${r.hits} / ${r.total}　${r.trained ? (copies(i) ? "따라 함" : "읽힘") : "▶"}</small></button>`)
   .join("") || "이번 결투에서는 드러난 습관이 없습니다"}</div>
 <footer>${win ? (nextFoe ? `다음 상대는 습관 ${nextFoe.memory!.filter((r) => r.trained).length}개를 익혔습니다　·　` : "") : ""}금색은 상대가 읽거나 따라 할 만큼 굳은 습관　·　▲▼는 직전 결투와의 차이　·　누르면 장면 재생</footer></section>
 <p>${final ? `${ROUNDS}번의 승리, ${all.reduce((n, d) => n + d.losses, 0)}번의 패배. 과거의 나는 더 이상 앞을 막지 않습니다.<br>정밀 패링 ${all.reduce((n, d) => n + d.perfects, 0)}회　·　예측 격파 ${all.reduce((n, d) => n + d.breaks, 0)}회　·　모든 승리 기록을 다시 볼 수 있습니다.` : win ? `다음엔 ${loop.opponentStart > 0 ? "오른쪽" : "왼쪽"}에서 시작합니다. 상대 · ${names[nextFoe!.hero]} / ${describe(nextFoe!.style)}<br>${chapterTips[chapter(loop.round + 1)]}　 /　 상대 공격력 +${Math.round((loop.round + 1) * 1.1)}%` : loop.past ? "같은 상대도 내 움직임에 따라 다르게 싸웁니다. 패링 후 반격을 노려보세요." : "X 세 번으로 띄우고 떠 있는 동안 X로 이어 치세요. S로 다시 띄울 수 있습니다."}</p>
 <div class="row"><button id="review">▷ 결투 다시 보기</button>${win && !final ? `<button id="redo">기록 다시 쓰기</button>` : ""}</div>
 ${final ? '<select id="collection">' + [...archive, loop].map((v, i) => `<option value="${i}">${i + 1}전　·　${regions[v.region]}　·　${(v.t / FPS).toFixed(1)}초</option>`).join("") + "</select>" : win ? `<div class="next">${chapters[chapter(loop.round + 1)]}　 ·　 ${regions[Math.min(2, Math.floor((loop.round + 1) / 4))]}　 /　 ${loop.round + 2}번째 결투</div><div class="row"><button class="gold" id="next">다음 결투　·　${names[loop.hero]}　Enter</button></div>` : '<button class="gold" id="again">다시 도전　Enter</button>'}
 <button id="back">처음으로</button>${!fixture && saveMessage ? `<span class="saved">${saveMessage}</span>` : ""}`,
  );
  overlay
    .querySelectorAll<HTMLButtonElement>("[data-tick]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          review(loop, Math.max(0, Number(b.dataset.tick) - 45))),
    );
  if (final) ($("collection") as HTMLSelectElement).selectedIndex = ROUNDS - 1;
  $("review").onclick = () =>
    review(
      final
        ? (archive[($("collection") as HTMLSelectElement).selectedIndex] ??
            loop)
        : loop,
    );
  if (win && !final) $("redo").onclick = () => begin(loop.round);
  $("back").onclick = title;
  if (win && !final) $("next").onclick = next;
  if (!win) $("again").onclick = () => begin(loop.round);
}
// The hero picked for the first duel stays until the final boss.
function next() {
  if (!loop.won || loop.round >= ROUNDS - 1) return;
  archive.push(loop);
  hero = loop.hero;
  begin(loop.round + 1);
}
function seek(t: number) {
  paused = true;
  acc = 0;
  frame = Math.max(0, Math.min(loop.t - 1, t));
  $("play").textContent = "▶";
  fx.update(10);
  labels.querySelectorAll(".pop,.impact").forEach((el) => el.remove());
  $("flash")
    .getAnimations()
    .forEach((a) => a.cancel());
  paint(loop.history[frame], frame);
}
const highlights: Record<string, string> = {
  read: "간파",
  break: "예측 격파",
  perfect: "정밀 패링",
  parry: "패링",
  time: "시간 능력",
  launch: "띄우기",
  clash: "필살기 충돌",
  awaken: "각성",
};
function review(battle: Duel, at = 0) {
  lastBattle = loop;
  loop = battle;
  frame = at;
  paused = false;
  speed = 1;
  panel("replay");
  setScene();
  buildHUD();
  controls.innerHTML =
    '<button id="play">Ⅱ</button><button id="speed">1×</button><button id="close">종료　Esc</button>';
  $("play").onclick = () => {
    if (paused && frame === loop.t - 1) seek(0);
    paused = !paused;
    $("play").textContent = paused ? "▶" : "Ⅱ";
  };
  $("speed").onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    $("speed").textContent = speed + "×";
  };
  $("close").onclick = endReview;
  const track = $("track");
  track.setAttribute("role", "slider");
  track.setAttribute("aria-label", "결투 재생 위치");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", String(loop.t - 1));
  track.tabIndex = 0;
  const scrub = (event: PointerEvent) => {
    const rect = $("lanes").getBoundingClientRect();
    seek(Math.round(((event.clientX - rect.left) / rect.width) * span()));
  };
  track.onpointerdown = (event) => {
    track.setPointerCapture(event.pointerId);
    scrub(event);
  };
  track.onpointermove = (event) => {
    if (track.hasPointerCapture(event.pointerId)) scrub(event);
  };
  const list = document.createElement("select");
  list.id = "moments";
  list.setAttribute("aria-label", "주요 장면");
  list.add(new Option("주요 장면으로 이동", ""));
  loop.history.forEach((m, t) => {
    const type = Object.keys(highlights).find((k) =>
      m.events.some((e) => e.type === k),
    );
    if (type || t === loop.t - 1)
      list.add(
        new Option(
          clockText(t) +
            "  ·  " +
            (t === loop.t - 1 ? "마지막 순간" : highlights[type!]),
          String(t),
        ),
      );
  });
  list.onchange = () => {
    if (list.value !== "") seek(Math.max(0, Number(list.value) - 24));
    list.blur();
    list.selectedIndex = 0;
  };
  const nav = document.createElement("div");
  nav.id = "replayNav";
  nav.innerHTML =
    "<span>← → 1초 이동　 ·　 Shift + ← → 한 프레임　 ·　 Space 재생 / 정지</span>";
  nav.append(list);
  hud.append(nav);
  paint(loop.history[frame], frame);
}
function endReview() {
  loop = lastBattle;
  setScene();
  buildHUD();
  paint(loop.history.at(-1)!, loop.t - 1);
  result();
}
const FIGHT_KEYS = ["KeyX", "KeyZ", "KeyC", "KeyS", "KeyD", "KeyF", "KeyA", "Space"];
// Double-tap ← or → within this window to run.
const SPRINT_TAP_MS = 260;
let sprintKey = "",
  lastSide = { code: "", at: -1e9 };
function tapped(code: string) {
  const n = taps.get(code) ?? 0;
  if (n > 0) taps.set(code, n - 1);
  return n > 0;
}
function input(): Input {
  return {
    move: Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft")),
    depth: Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp")),
    sprint: !!sprintKey && keys.has(sprintKey),
    jump: tapped("Space"),
    time: tapped("KeyA"),
    hit: tapped("KeyX"),
    parry: tapped("KeyC"),
    dash: tapped("KeyZ"),
    launch: tapped("KeyS"),
    heavy: tapped("KeyD"),
    skill: tapped("KeyF"),
  };
}
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target instanceof HTMLSelectElement && e.code !== "Escape") return;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code))
    e.preventDefault();
  const i = e.key === "1" ? 0 : e.key === "2" ? 1 : -1;
  if (e.code === "KeyM") $("mute")?.click();
  else if (e.code === "Backquote" && mode !== "loading" && mode !== "replay") {
    debug = !debug;
    buttons();
  } else if (debug && e.code === "KeyN") skip();
  else if (mode === "home") {
    if (e.code === "KeyC" && records.length) resume();
    else if (i >= 0) select(i);
    else if (e.code === "Enter") {
      e.preventDefault();
      start(hero);
    }
  } else if (mode === "replay") {
    if (e.code === "Escape") endReview();
    else if (e.target !== $("moments")) {
      if (e.code === "Space") $("play").click();
      if (e.code === "ArrowLeft" || e.code === "ArrowRight")
        seek(
          frame + (e.code === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : FPS),
        );
      if (e.code === "Home") seek(0);
      if (e.code === "End") seek(loop.t - 1);
    }
  } else if (mode === "verdict") {
    if (e.code === "Enter") acc = VERDICT;
  } else if (e.code === "Escape") pause();
  else if (mode === "result") {
    if (e.code === "Enter") {
      e.preventDefault();
      if (e.target instanceof HTMLButtonElement) e.target.click();
      else if (loop.won) next();
      else begin(loop.round);
    }
  } else if (mode === "fight") {
    if (FIGHT_KEYS.includes(e.code)) {
      taps.set(
        e.code,
        Math.min(e.code === "KeyX" ? 3 : 1, (taps.get(e.code) ?? 0) + 1),
      );
    }
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
      const now = performance.now();
      sprintKey =
        lastSide.code === e.code && now - lastSide.at < SPRINT_TAP_MS
          ? e.code
          : "";
      lastSide = { code: e.code, at: now };
    }
    keys.add(e.code);
  }
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code === sprintKey) sprintKey = "";
});
window.addEventListener("blur", () => {
  if (mode === "fight") pause();
});
function advance(dt: number, draw = true) {
  if (mode === "fight" && draw && freeze > 0) {
    const heldTime = Math.min(dt, freeze);
    freeze -= heldTime;
    dt -= heldTime;
    if (dt <= 0) return;
  }
  acc += dt * FPS * (mode === "replay" ? speed : 1);
  if (mode === "fight") {
    while (acc >= 1 && mode === "fight") {
      acc--;
      const command = { ...input(), skip: skipping };
      skipping = false;
      commands.push(encode(command));
      const m = loop.step(command);
      frame = loop.t - 1;
      if (draw) effects(m);
      if (draw && freeze > 0 && !loop.done) {
        acc = 0;
        break;
      }
      if (loop.done) {
        if (draw) paint(m, frame);
        if (loop.won) {
          saveVictory();
          if (command.skip && loop.round < ROUNDS - 1) return next();
          if (draw && !reduced.matches) {
            $("world").animate(
              [
                { transform: "scale(1)" },
                { transform: "scale(1.13)", offset: 0.35 },
                { transform: "scale(1)" },
              ],
              550,
            );
          }
        } else defeats[loop.round]++;
        verdict();
        return;
      }
    }
  } else if (mode === "verdict") {
    if (acc >= VERDICT) {
      if (loop.won) {
        panel("rewind");
        sound(1200, 1.4, 65, 0.09);
        fx.update(10);
      } else result();
      return;
    }
  } else if (mode === "rewind") {
    frame -= Math.floor(acc) * Math.max(1, Math.ceil(loop.t / 70));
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
        seek(loop.t - 1);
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
  warmUp();
  title();
  if (testing) {
    Object.assign(window, {
      testLoop: {
        finalFixture() {
          fixture = true;
          const first = archive[0];
          archive = Array.from({ length: ROUNDS - 1 }, () => first);
          begin(ROUNDS - 1);
          loop.enemyHP = 5;
          loop.fighters[0].f.x = 1;
          // Hold the opponent in range until the fixture's finishing strike.
          loop.fighters[0].stun = 205;
          loop.fighters[0].cd = 400;
          loop.fighters[0].parryCD = 400;
          loop.fighters[1].f.x = 0;
        },
        renderImpact() {
          effects(loop.history[frame]);
          fx.update(0.033);
          renderer.render(scene, cam);
        },
        // Test-only: keep the opponent from attacking so a scripted combo is deterministic.
        calm() {
          loop.fighters[0].cd = 900;
          loop.fighters[0].pending = 0;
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
            parries: loop?.parries,
            cooldown: loop?.history[frame]?.attackCD,
            visibleGear: meta[loop.hero].default_weapons.filter((name) => {
              const gear = actors[1].c.root.getObjectByName(name);
              let visible = false;
              gear?.traverseVisible((o) => {
                if (o instanceof T.Mesh) visible = true;
              });
              return visible;
            }),
            feet: ["LeftFoot", "RightFoot"].map((name) => {
              const bone = actors[1].c.root
                .getObjectsByProperty("isBone", true)
                .find((b) => b.name.endsWith(name))!;
              const v = bone.getWorldPosition(new T.Vector3());
              return [v.x - center, v.y - ground];
            }),
            hip: actors[1].c.root
              .getObjectsByProperty("isBone", true)
              .find((b) => /Hips$/.test(b.name))?.position.z,
            opacities: actors.map((a) => a.disposed[0]?.opacity),
            echo: actors[3]?.c.root.visible,
            reflected: loop?.shots.some((b) => b.reflected),
            enemyHP: loop?.enemyHP,
            won: loop?.won,
            start: loop?.start,
            opponentStart: loop?.opponentStart,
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
