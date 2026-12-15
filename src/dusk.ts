import "./dusk.css";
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
import icon0 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_MegaSlash_Fire.webp";
import icon1 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_MegaSlash_Water.webp";
import icon2 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_MegaSlash_Wood.webp";
import icon3 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_MegaSlash_Darkness.webp";
import icon4 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_MegaSlash_Light.webp";
import icon5 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Burst_UnlimitedBlades.webp";
import icon6 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Identity2_Passive_Sword.webp";
import icon7 from "@pack/Icons/Skill_icon/스킬_소드맨/Icon_Skill_Identity2_Passive_SwordParty.webp";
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
const icons = [icon0, icon1, icon2, icon3, icon4, icon5, icon6, icon7];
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
  if (muted || !audio) return;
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
const keys = new Set<string>();
let mode = "loading",
  hero = 0,
  wave = 0,
  kills = 0,
  elapsed = 0;
function menuButtons() {
  controls.innerHTML =
    '<button id="mute">' +
    (muted ? "소리 꺼짐" : "소리 켜짐") +
    "　M</button>" +
    (mode === "fight" ? '<button id="pause">Ⅱ　Esc</button>' : "");
  $("mute").onclick = () => {
    muted = !muted;
    menuButtons();
    sound(520);
  };
  if ($("pause")) $("pause").onclick = pause;
}
function panel(state: string, html: string) {
  mode = state;
  keys.clear();
  overlay.className = state;
  overlay.innerHTML = html;
  menuButtons();
}
function title() {
  clearField();
  arena(0);
  hud.innerHTML = "";
  panel(
    "home",
    '<div class="caption">DUSKBOUND</div><h1>황혼의 수호자</h1><p>영웅을 선택해 세 지역의 이마젠을 막아내세요.</p><div class="row">' +
      [knight, witch]
        .map(
          (img, i) =>
            '<button class="hero"><img src="' +
            img +
            '"><i>' +
            (i + 1) +
            "</i><span><b>" +
            names[i] +
            "</b>" +
            (i ? "원거리 관통 마법　·　빙결" : "근접 연속 베기　·　화염 폭발") +
            "</span></button>",
        )
        .join("") +
      '</div><div class="hint">클릭 또는 숫자 키로 시작　 ✦　 3개 지역 · 15 웨이브</div>',
  );
  document
    .querySelectorAll<HTMLElement>(".hero")
    .forEach((el, i) => (el.onclick = () => start(i)));
}
const gifts = [
  ["불꽃 각인", "공격력 +22%", "모든 공격 강화"],
  ["서리 장막", "타격 시 적 이동 속도 −18%", "중첩 시 감속 증가"],
  ["숲의 축복", "최대 체력 +28, 즉시 40 회복", "생존력 강화"],
  ["흡혈", "처치할 때마다 체력 +2", "폭발 처치도 적용"],
  ["번개 고리", "네 번째 공격에 주변 적에게 추가 피해", "공격력과 함께 성장"],
  ["질풍", "기본 공격 속도 +18%", "번개 고리 발동 가속"],
  ["잔상", "회피 경로에 공격력의 90% 피해", "불꽃 각인과 연계"],
  ["별의 공명", "필살기 재사용 시간 −15%", "필살기 피해 +15%"],
];
let rank: number[] = [],
  offers: number[] = [];
let player: Character,
  you: HTMLElement,
  x = 0,
  y = 0,
  vy = 0,
  face = 1,
  hp = 0,
  cd = 0,
  dash = 0,
  dashCD = 0,
  inv = 0,
  skillCD = 0,
  hits = 0,
  shake = 0;
let spawnIn = 0,
  spawned = 0,
  waveTime = 0,
  cleared = 0,
  combo = 0,
  comboTime = 0;
let attack: { time: number; skill: boolean; dir: number } | undefined;
const maxHP = () => B.heroes[hero].hp + rank[2] * 28;
const damage = () => B.heroes[hero].damage * (1 + 0.22 * rank[0]);
const clamp = (v: number) => Math.max(-7.55, Math.min(7.55, v));
const hitAt = (i: number, clip: string) =>
  meta[i].animations.find((a) => a.name === clip)?.hit_time_sec ?? 0.3;
type Enemy = {
  id: number;
  c: Character;
  x: number;
  hp: number;
  max: number;
  boss: boolean;
  bar: HTMLElement;
  wait: number;
  wind: number;
  dir: number;
  slow: number;
  stun: number;
  range: number;
  dead: number;
  scale: number;
};
let mobs: Enemy[] = [];
type Bolt = {
  x: number;
  v: number;
  life: number;
  hit: Set<Enemy>;
  hostile: boolean;
  power: number;
  mesh: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>;
};
let bolts: Bolt[] = [];
function removeBolt(b: Bolt) {
  scene.remove(b.mesh);
  b.mesh.geometry.dispose();
  b.mesh.material.dispose();
}
const shadowGeo = new T.CircleGeometry(1, 24);
const shadowMat = new T.MeshBasicMaterial({
  color: 0x130f24,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});
const shadows = Array.from({ length: B.maxEnemies + 1 }, () => {
  const shadow = new T.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  return shadow;
});
function updateShadows() {
  shadows.forEach((shadow, i) => {
    const enemy = mobs[i - 1];
    shadow.visible = i === 0 || !!enemy;
    if (!shadow.visible) return;
    const radius = i === 0 ? 0.54 - y * 0.08 : enemy.boss ? 0.93 : 0.44;
    shadow.scale.set(radius, radius * 0.68, 1);
    shadow.position.copy(
      pos(i === 0 ? x : enemy.x, 0.025, i === 0 ? 0.18 : -0.12),
    );
  });
}
function clearField() {
  shadows.forEach((s) => (s.visible = false));
  if (player) scene.remove(player.root);
  for (const e of mobs) scene.remove(e.c.root);
  bolts.forEach(removeBolt);
  bolts = [];
  mobs = [];
  labels.innerHTML = "";
  fx.update(10);
}
function start(i: number) {
  unlock();
  hero = i;
  rank = Array(8).fill(0);
  wave = kills = elapsed = 0;
  hp = maxHP();
  begin();
}
function begin() {
  clearField();
  arena(Math.floor(wave / B.perRegion));
  panel("fight", "");
  player = models[hero].copy();
  scene.add(player.root);
  player.play("idle");
  you = label("you", "YOU ▾");
  x =
    y =
    vy =
    cd =
    dash =
    dashCD =
    skillCD =
    spawned =
    waveTime =
    cleared =
    hits =
    combo =
    comboTime =
    shake =
      0;
  face = 1;
  inv = 1;
  attack = undefined;
  spawnIn = 0.3;
  hud.innerHTML =
    '<div class="plate">' +
    names[hero] +
    '<span id="health"></span><div class="bar"><div id="hp"></div></div></div><div class="wave"><em>STAGE 0' +
    (region + 1) +
    "　·　" +
    regions[region] +
    "</em>웨이브 " +
    ((wave % 5) + 1) +
    ' / 5　 <span id="left"></span></div><div class="tally" id="score"></div><div class="tip" id="tip"></div><div class="skills"><span><kbd>A D</kbd> 이동</span><span><kbd>Space</kbd> 점프</span><span><kbd>J</kbd> 연속 공격</span><span><kbd>K</kbd> <strong id="evade"></strong></span><span><kbd>L</kbd> <strong id="ult"></strong></span></div>';
  sound(350, 0.35, 710);
  display();
}
function display() {
  $("health").textContent = Math.ceil(hp) + " / " + maxHP();
  $("hp").style.width = (hp / maxHP()) * 100 + "%";
  $("left").textContent = "남은 적 " + (B.counts[wave] - cleared);
  $("score").textContent =
    "처치 " +
    kills +
    "　·　" +
    time() +
    (combo >= 3 ? "　 " + combo + " COMBO" : "");
  $("evade").textContent = dashCD > 0 ? dashCD.toFixed(1) + "초" : "회피";
  $("ult").textContent =
    skillCD > 0 ? skillCD.toFixed(1) + "초" : hero ? "빙결" : "화염 폭발";
  const tip =
    wave === 0
      ? waveTime < 4
        ? "J를 누르고 있으면 가까운 적을 향해 연속 공격합니다"
        : waveTime < 8
          ? "빨간 경고가 뜨면 K로 적을 통과하며 회피하세요"
          : waveTime < 13
            ? "적이 모이면 L로 주변을 한 번에 공격하세요"
            : ""
      : waveTime < 3
        ? wave % 5 === 4
          ? "마지막에 수호수가 등장합니다"
          : wave === 2
            ? "붉은 마법탄은 점프하거나 회피하세요"
            : regions[region] + "　·　" + ((wave % 5) + 1) + "번째 습격"
        : "";
  $("tip").textContent = tip;
  $("tip").hidden = !tip;
  place(you, pos(x, y + 2.18, 0.3));
}
function time() {
  return (
    Math.floor(elapsed / 60) +
    ":" +
    String(Math.floor(elapsed % 60)).padStart(2, "0")
  );
}
function pause() {
  if (mode === "pause") {
    panel("fight", "");
    return;
  }
  if (mode !== "fight") return;
  panel(
    "pause",
    '<div class="caption">PAUSED</div><h2>일시 정지</h2><p>A / D 또는 ← → 이동　·　Space 점프　·　J 연속 공격<br>K 무적 회피　·　L 필살기　·　Esc 계속하기</p><p>' +
      (rank
        .map((n, i) => (n ? gifts[i][0] + " ×" + n : ""))
        .filter(Boolean)
        .join("　") || "웨이브를 마치면 축복을 선택할 수 있습니다.") +
      '</p><div class="row"><button id="home">영웅 선택</button><button class="gold" id="resume">계속하기</button></div>',
  );
  $("resume").onclick = pause;
  $("home").onclick = title;
}
function finish(win: boolean) {
  panel(
    "end",
    '<div class="caption">' +
      (win ? "VICTORY" : "DEFEAT") +
      "</div><h2>" +
      (win ? "황혼을 지켜냈습니다" : "수호자가 쓰러졌습니다") +
      "</h2><p>" +
      names[hero] +
      "　·　" +
      regions[region] +
      "　·　웨이브 " +
      (wave + 1) +
      " / 15<br>처치 " +
      kills +
      "　·　전투 시간 " +
      time() +
      '</p><div class="row"><button id="home">영웅 선택</button><button class="gold" id="again">다시 도전　R</button></div>',
  );
  $("again").onclick = () => start(hero);
  $("home").onclick = title;
  sound(win ? 440 : 220, 0.7, win ? 880 : 55);
}
function reward() {
  if (wave === B.counts.length - 1) {
    finish(true);
    return;
  }
  offers = [];
  while (offers.length < 3) {
    const id = Math.floor(Math.random() * 8);
    if (!offers.includes(id) && rank[id] < 4) offers.push(id);
  }
  panel(
    "gift",
    '<div class="caption">WAVE CLEAR</div><h2>축복을 선택하세요</h2><p>체력 +' +
      B.heal +
      " 회복　·　다음 전장　" +
      regions[Math.floor((wave + 1) / 5)] +
      " " +
      (((wave + 1) % 5) + 1) +
      '/5</p><div class="row">' +
      offers
        .map(
          (id, i) =>
            '<button class="pick"><i>' +
            (i + 1) +
            '</i><img src="' +
            icons[id] +
            '"><b>' +
            gifts[id][0] +
            " Lv." +
            (rank[id] + 1) +
            "</b><p>" +
            gifts[id][1] +
            "</p><small>" +
            gifts[id][2] +
            "</small></button>",
        )
        .join("") +
      '</div><div class="hint">클릭 또는 숫자 키로 선택　·　Esc로 전투 중 축복 확인</div>',
  );
  document
    .querySelectorAll<HTMLElement>(".pick")
    .forEach((el, i) => (el.onclick = () => choose(i)));
  sound(540, 0.5, 1080);
}
function choose(i: number) {
  const id = offers[i];
  rank[id]++;
  hp = Math.min(maxHP(), hp + B.heal + (id === 2 ? 40 : 0));
  wave++;
  begin();
}
function spawn() {
  const boss = wave % 5 === 4 && spawned === B.counts[wave] - 1;
  const id = boss
    ? [5, 7, 9][region]
    : 2 +
      ((spawned + wave) % [2, 2, 4, 5, 5, 6, 7, 7, 7, 7, 8, 8, 8, 8, 8][wave]);
  const c = models[id].copy(),
    scale = (boss ? 2.8 : 1.42) / meta[id].height_m;
  c.root.scale.setScalar(scale);
  scene.add(c.root);
  const max = boss
    ? B.bossHP + B.bossGain * region
    : Math.round(
        (B.monsterHP + B.hpGain * wave) * (id === 4 || id === 6 ? 0.78 : 1),
      );
  const sx = (Math.abs(x) > 5 ? -Math.sign(x) : spawned % 2 ? -1 : 1) * 7.5;
  const bar = label("mob", "<div></div><span></span>");
  if (boss) bar.style.width = "10cqw";
  mobs.push({
    id,
    c,
    x: sx,
    hp: max,
    max,
    boss,
    bar,
    wait: 0.8,
    wind: 0,
    dir: -Math.sign(sx),
    slow: 0,
    stun: 0,
    range: boss ? 2.45 : id === 4 || id === 6 ? 5.8 : 1.34,
    dead: 0,
    scale,
  });
  fx.spawn("sparkle", pos(sx, 0.8), 2);
  spawned++;
}
function hurt(power: number) {
  if (inv > 0 || hp <= 0) return;
  hp = Math.max(0, hp - power);
  inv = 0.88;
  shake = 0.19;
  combo = 0;
  pop(x, y + 2.6, "−" + power, "#ff8177");
  sound(140, 0.23, 36, 0.12, "sawtooth");
  $("game").classList.add("hurt");
  setTimeout(() => $("game").classList.remove("hurt"), 180);
}
function strike(e: Enemy, power: number, freeze = 0) {
  if (e.hp <= 0) return;
  const n = Math.round(power);
  e.hp -= n;
  e.slow = 1.6;
  combo++;
  comboTime = 2;
  pop(
    e.x,
    (e.boss ? 3.45 : 2.1) + Math.random() * 0.42,
    String(n),
    freeze ? "#94f6ff" : "#ffeb9a",
  );
  fx.spawn("hit_spark", pos(e.x, 0.95, 0.48), 1.25);
  sound(180, 0.09, 54, 0.065, "square");
  if (freeze) {
    e.stun = freeze;
    e.wind = 0;
    e.wait = 0.5;
  }
  if (!e.boss && !e.wind) e.x = clamp(e.x + Math.sign(e.x - x) * 0.23);
  if (e.hp <= 0) {
    e.bar.remove();
    e.dead = 0.48;
    kills++;
    cleared++;
    hp = Math.min(maxHP(), hp + 2 * rank[3]);
    e.c.playFor(meta[e.id].id.slice(7) + "_death", 0.5, 1.7);
    fx.spawn("death_poof", pos(e.x, 0.8, 0.2), 1.7);
  }
}
function glow(rgb: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "white");
  g.addColorStop(0.32, rgb);
  g.addColorStop(1, rgb + "00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.SpriteMaterial({ map, transparent: true, depthWrite: false });
}
const redGlow = glow("#ff432d"),
  blueGlow = glow("#42dfff");
function bolt(sx: number, dir: number, hostile: boolean, power: number) {
  const mesh = new T.Mesh(
    new T.SphereGeometry(hostile ? 0.21 : 0.16, 12, 8),
    new T.MeshBasicMaterial({ color: hostile ? 0xff4038 : 0xb2fbff }),
  );
  const aura = new T.Sprite(hostile ? redGlow : blueGlow);
  aura.scale.setScalar(1.25);
  mesh.add(aura);
  mesh.position.copy(pos(sx, 1, 0.32));
  scene.add(mesh);
  bolts.push({
    x: sx,
    v: dir * (hostile ? 5.3 : 12),
    life: hostile ? 3 : B.heroes[hero].reach / 12,
    hit: new Set(),
    hostile,
    power,
    mesh,
  });
}
function fire(skill: boolean, dir: number) {
  const power = damage();
  if (skill) {
    shake = 0.28;
    sound(120, 0.6, 840, 0.1);
    for (let i = -2; i <= 2; i++)
      fx.spawn(
        hero ? "witch_ice_burst" : "swordsman_holy_blaze",
        pos(x + i * 2, 1, 0.45),
        3.8,
      );
    for (const e of mobs)
      if (Math.abs(e.x - x) < 5.4)
        strike(
          e,
          B.heroes[hero].skill * (1 + 0.22 * rank[0]) * (1 + 0.15 * rank[7]),
          hero ? 2.25 : 0.55,
        );
    return;
  }
  hits++;
  if (hero) {
    bolt(x + 0.25 * dir, dir, false, power);
    sound(670, 0.22, 230);
  } else {
    fx.spawn("swordsman_slash_wide", pos(x + dir * 1.18, 1.05, 0.35), 2.65);
    sound(310, 0.12, 58, 0.04, "sawtooth");
    for (const e of mobs) {
      const dx = (e.x - x) * dir;
      if (dx >= -0.68 && dx < B.heroes[hero].reach && y < 1.55)
        strike(e, power);
    }
  }
  if (rank[4] && hits % 4 === 0)
    for (const e of mobs)
      if (e.hp > 0 && Math.abs(x - e.x) < 5) {
        fx.spawn("witch_magic_burst", pos(e.x, 1), 1.8);
        strike(e, power * 0.72 * rank[4]);
      }
}
const held = (...codes: string[]) => codes.some((k) => keys.has(k));
function playerTick(dt: number) {
  cd -= dt;
  skillCD -= dt;
  inv -= dt;
  dashCD -= dt;
  comboTime -= dt;
  if (comboTime < 0) combo = 0;
  const move =
    Number(held("ArrowRight", "KeyD")) - Number(held("ArrowLeft", "KeyA"));
  if (move && !attack && dash <= 0) face = move;
  if (held("Space", "ArrowUp", "KeyW") && y === 0 && dash <= 0) {
    vy = 9;
    keys.delete("Space");
    keys.delete("ArrowUp");
    keys.delete("KeyW");
    sound(250, 0.16, 500);
  }
  vy -= 22 * dt;
  y = Math.max(0, y + vy * dt);
  if (!y) vy = 0;
  if (held("KeyK", "ShiftLeft", "ShiftRight") && dashCD <= 0) {
    if (move) face = move;
    dash = B.dashTime;
    dashCD = B.dashCD;
    inv = Math.max(inv, 0.43);
    attack = undefined;
    player.release();
    fx.spawn("dust_puff", pos(x, 0.3), 1.9);
    sound(430, 0.22, 70);
    if (rank[6])
      for (const e of mobs)
        if ((e.x - x) * face >= -0.55 && (e.x - x) * face < 4.25)
          strike(e, 0.9 * rank[6] * damage());
  }
  if (dash > 0) {
    x = clamp(x + face * B.dashSpeed * Math.min(dt, dash));
    dash -= dt;
  } else {
    x = clamp(x + move * B.speed * dt * (attack ? 0.55 : 1));
    const skill = held("KeyL", "KeyE") && skillCD <= 0;
    if (!attack && (skill || (cd <= 0 && held("KeyJ", "KeyZ")))) {
      const near = mobs
        .filter((e) => e.hp > 0)
        .sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x))[0];
      if (near) face = near.x >= x ? 1 : -1;
      const clip = skill
        ? hero
          ? "witch_dark_punisher"
          : "swordsman_holy_blaze"
        : hero
          ? "witch_cast_a"
          : hits % 2
            ? "sword_b"
            : "sword_a";
      const speed = skill ? 1.6 : 1.42 * (1 + 0.18 * rank[5]);
      cd = skill ? 0.68 : B.heroes[hero].cooldown / (1 + 0.18 * rank[5]);
      if (skill) skillCD = B.skillCD * (1 - 0.15 * rank[7]);
      player.playFor(clip, cd, speed);
      attack = { time: hitAt(hero, clip) / speed, skill, dir: face };
      if (hero) fx.spawn("witch_cast_glow", pos(x + 0.45 * face, 1.15), 1);
    }
    if (attack && (attack.time -= dt) <= 0) {
      fire(attack.skill, attack.dir);
      attack = undefined;
    }
  }
  player.play(
    y
      ? "jump_air"
      : move || dash > 0
        ? hero
          ? "witch_run"
          : "run"
        : hero
          ? "witch_idle_stand"
          : "idle",
  );
  player.root.position.copy(pos(x, y, 0.18));
  player.root.rotation.y = (face * Math.PI) / 2;
  player.root.visible =
    waveTime < 1 || inv <= 0 || dash > 0 || Math.floor(inv * 15) % 3 !== 0;
  player.update(dt);
}
function enemyTick(e: Enemy, dt: number) {
  const prefix = meta[e.id].id.slice(7) + "_",
    ranged = e.range > 4;
  if (e.hp <= 0) {
    e.dead -= dt;
    e.c.update(dt);
    if (e.dead <= 0) scene.remove(e.c.root);
    return;
  }
  e.wait -= dt;
  e.slow -= dt;
  e.stun -= dt;
  const dx = x - e.x,
    dist = Math.abs(dx),
    dir = Math.sign(dx) || e.dir;
  let run = false;
  if (e.stun <= 0) {
    if (e.wind > 0) {
      const hit = hitAt(e.id, prefix + "attack");
      if (e.wind > hit && e.wind - dt <= hit)
        e.c.playFor(prefix + "attack", hit + 0.32);
      e.wind -= dt;
      if (e.wind <= 0) {
        const power = B.damage + region * 3 + (e.boss ? 10 : 0);
        if (ranged) bolt(e.x, e.dir, true, power);
        else {
          fx.spawn("dust_puff", pos(e.x + e.dir, 0.5), 1.7, { tint: 0xff6242 });
          if (dist < e.range + 0.38 && dx * e.dir > -0.44 && y < 1.1)
            hurt(power);
          if (e.boss) {
            bolt(e.x, 1, true, power);
            bolt(e.x, -1, true, power);
          }
        }
        e.wait = e.boss ? 1.15 : 1.52;
      }
    } else {
      e.dir = dir;
      if (dist > e.range && e.wait < 1.1) {
        run = true;
        e.x = clamp(
          e.x +
            dir *
              dt *
              (1.5 + (e.id % 3) * 0.32 + region * 0.25) *
              (e.slow > 0 ? 1 - rank[1] * 0.18 : 1),
        );
      } else if (e.wait <= 0 && dist <= e.range) e.wind = e.boss ? 1.05 : 0.83;
    }
  }
  e.c.play(prefix + (run ? "run" : "idle"));
  e.c.update(e.stun > 0 ? dt * 0.15 : dt);
  e.c.root.rotation.y = (e.dir * Math.PI) / 2;
  e.c.root.position.copy(pos(e.x, 0, -0.12));
  e.bar.className = e.wind > 0 ? "mob warn" : "mob";
  e.bar.firstElementChild!.setAttribute(
    "style",
    "width:" + (100 * e.hp) / e.max + "%",
  );
  e.bar.lastElementChild!.textContent =
    e.stun > 0
      ? "❄"
      : e.wind > 0
        ? ranged
          ? "! 마법탄"
          : "! 공격"
        : e.boss
          ? "♛ " + names[e.id]
          : "";
  place(e.bar, pos(e.x, meta[e.id].height_m * e.scale + 0.35));
}
function tick(dt: number) {
  elapsed += dt;
  waveTime += dt;
  spawnIn -= dt;
  if (spawnIn <= 0 && spawned < B.counts[wave] && mobs.length < B.maxEnemies) {
    spawn();
    spawnIn = B.interval[wave];
  }
  playerTick(dt);
  for (const e of mobs) enemyTick(e, dt);
  mobs = mobs.filter((e) => e.hp > 0 || e.dead > 0);
  bolts = bolts.filter((b) => {
    b.x += b.v * dt;
    b.life -= dt;
    b.mesh.position.x = center + b.x;
    if (b.hostile) {
      if (Math.abs(x - b.x) < 0.52 && y < 1.13) {
        hurt(b.power);
        b.life = 0;
      }
    } else {
      for (const e of mobs)
        if (e.hp > 0 && !b.hit.has(e) && Math.abs(e.x - b.x) < 0.65) {
          strike(e, b.power);
          b.hit.add(e);
        }
    }
    if (b.life > 0 && Math.abs(b.x) < 9) return true;
    removeBolt(b);
    return false;
  });
  updateShadows();
  fx.update(dt);
  shake = Math.max(0, shake - dt);
  cam.position.x = center + shake * (Math.random() - 0.5);
  display();
  if (hp <= 0) finish(false);
  else if (cleared === B.counts[wave] && !mobs.length) reward();
}
window.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp"].includes(e.code))
    e.preventDefault();
  if (e.repeat) return;
  const n = Number(e.key) - 1;
  if (e.code === "KeyM") $("mute")?.click();
  else if (e.code === "Escape") pause();
  else if (mode === "home" && (n === 0 || n === 1)) start(n);
  else if (mode === "gift" && n >= 0 && n <= 2) choose(n);
  else if (mode === "end" && e.code === "KeyR") start(hero);
  else if (mode === "fight") keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  if (mode === "fight") pause();
});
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
  if (location.search === "?selftest") {
    Object.assign(window, {
      arenaTest: {
        step(seconds: number) {
          for (let i = 0; i < Math.round(seconds * 60) && mode === "fight"; i++)
            tick(1 / 60);
          renderer.render(scene, cam);
          return {
            mode,
            wave,
            kills,
            hp,
            elapsed,
            x,
            y,
            skillCD,
            dashCD,
            rank,
            region,
            spawned,
            monsters: mobs.map((e) => e.id),
          };
        },
        stage(n: number) {
          wave = n;
          begin();
        },
      },
    });
    renderer.render(scene, cam);
    return;
  }
  let last = performance.now();
  function frame(now: number) {
    let dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    while (mode === "fight" && dt > 0) {
      const d = Math.min(dt, 1 / 60);
      tick(d);
      dt -= d;
    }
    renderer.render(scene, cam);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
boot().catch((err) => {
  overlay.textContent = "불러오기 실패 · " + String(err);
  console.error(err);
});
