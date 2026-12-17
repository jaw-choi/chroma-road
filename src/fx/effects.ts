import parry from "@pack/VFX/swordsman_parry.png?url";
import slashWide from "@pack/VFX/swordsman_slash_wide.png?url";
import blaze from "@pack/VFX/swordsman_holy_blaze.png?url";
import ice from "@pack/VFX/witch_ice_burst.png?url";
import meteor from "@pack/VFX/witch_meteor.png?url";
import fireBurst from "@pack/VFX/witch_fire_burst.png?url";
import * as THREE from "three";
import sheets from "@pack/VFX/vfx_sheets.json";
import fxEvents from "@pack/VFX/fx_events.json";
import hitSpark from "@pack/VFX/hit_spark.png?url";
import dustPuff from "@pack/VFX/dust_puff.png?url";
import jumpRing from "@pack/VFX/jump_ring.png?url";
import sparkle from "@pack/VFX/sparkle.png?url";
import levelUp from "@pack/VFX/level_up.png?url";
import deathPoof from "@pack/VFX/death_poof.png?url";
import witchCastGlow from "@pack/VFX/witch_cast_glow.png?url";
import witchMagicBolt from "@pack/VFX/witch_magic_bolt.png?url";
import witchMagicBurst from "@pack/VFX/witch_magic_burst.png?url";

/** 이 게임에서 쓰는 팩 이펙트 시트(가로로 프레임이 이어진 PNG) */
const SHEET_URL = {
  swordsman_parry: parry,
  swordsman_slash_wide: slashWide, swordsman_holy_blaze: blaze, witch_ice_burst: ice,
  witch_meteor: meteor, witch_fire_burst: fireBurst,
  hit_spark: hitSpark,
  dust_puff: dustPuff,
  jump_ring: jumpRing,
  sparkle,
  level_up: levelUp,
  death_poof: deathPoof,
  witch_cast_glow: witchCastGlow,
  witch_magic_bolt: witchMagicBolt,
  witch_magic_burst: witchMagicBurst,
};
export type FxId = keyof typeof SHEET_URL;
type Sheet = { frames: number; fps: number; loop: boolean };
const SHEETS = sheets as unknown as Record<FxId, Sheet>;

/** fx_events.json의 항목 하나: t초(또는 "hit" = 동작의 hit_time_sec)에 at 위치에 fx를 size(m) 크기로 */
export type FxEvent = {
  t: number | "hit";
  fx: FxId;
  at: "front" | "hand" | "ground" | "body" | "front2" | "sky";
  size: number;
  flat?: boolean;
  dur?: number;
  proj?: { speed: number; dist: number; end: FxId; dir?: [number, number, number] };
};
export const WITCH_EVENTS = (fxEvents as unknown as { events: Record<string, Record<string, FxEvent[]>> }).events.nino_witch;

/** 캐릭터 기준 위치(키 1.8m, 오른쪽을 보면 facing = 1). fx_events.json 설명의 at 정의를 따른다 */
function anchor(at: FxEvent["at"], x: number, y: number, z: number, facing: number): THREE.Vector3 {
  switch (at) {
    case "ground": return new THREE.Vector3(x, y + 0.05, z);
    case "body": return new THREE.Vector3(x, y + 0.9, z);
    case "front": return new THREE.Vector3(x + facing * 0.9, y + 1.2, z);
    case "hand": return new THREE.Vector3(x + facing * 0.5, y + 1.1, z);
    case "front2": return new THREE.Vector3(x + facing * 2.2, y + 0.9, z);
    case "sky": return new THREE.Vector3(x + facing * 0.9, y + 3.2, z);
  }
}

type Live = { obj: THREE.Object3D; tex: THREE.Texture; sheet: Sheet; t: number; life: number; vel?: THREE.Vector3; end?: FxId; endSize?: number };

/** 스프라이트 시트 이펙트: 빌보드(또는 바닥에 눕힌 판)로 띄우고 프레임을 넘기다 끝나면 지운다 */
export class Effects {
  private base = new Map<FxId, THREE.Texture>();
  private live: Live[] = [];
  private pending: { at: number; run: () => void }[] = [];
  private clock = 0;
  spawned = 0; // 검증용: 지금까지 띄운 이펙트 수

  constructor(private scene: THREE.Scene) {}

  async load() {
    const loader = new THREE.TextureLoader();
    await Promise.all(
      (Object.keys(SHEET_URL) as FxId[]).map(async (id) => {
        const tex = await loader.loadAsync(SHEET_URL[id]);
        tex.magFilter = tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.repeat.set(1 / SHEETS[id].frames, 1);
        this.base.set(id, tex);
      }),
    );
  }

  /** 모든 시트를 한 번씩 띄운다: 첫 사용 때 멈추지 않게 GPU에 미리 올리는 용도 */
  warm(pos: THREE.Vector3) {
    for (const id of this.base.keys()) this.spawn(id, pos, 1);
    this.spawn("dust_puff", pos, 1, { flat: true });
  }

  /** 이펙트 하나. dur는 반복 시트의 유지 시간(없으면 한 바퀴) */
  spawn(id: FxId, pos: THREE.Vector3, size: number, opts: { flat?: boolean; dur?: number; tint?: number; vel?: THREE.Vector3; end?: FxId; endSize?: number } = {}) {
    const src = this.base.get(id);
    if (!src) return;
    const sheet = SHEETS[id];
    const tex = src.clone();
    const color = new THREE.Color(opts.tint ?? 0xffffff);
    let obj: THREE.Object3D;
    if (opts.flat) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      obj = mesh;
    } else {
      obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false }));
      obj.scale.set(size, size, 1);
    }
    obj.position.copy(pos);
    obj.renderOrder = 10;
    this.scene.add(obj);
    const life = opts.dur ?? sheet.frames / sheet.fps;
    this.live.push({ obj, tex, sheet, t: 0, life, vel: opts.vel, end: opts.end, endSize: opts.endSize });
    this.spawned++;
  }

  /** fx_events.json의 동작 하나를 재생한다(hitSec = 그 동작의 hit_time_sec) */
  playEvent(action: string, x: number, y: number, z: number, facing: number, hitSec = 0) {
    for (const e of WITCH_EVENTS[action] ?? []) {
      const delay = e.t === "hit" ? hitSec : e.t;
      this.pending.push({
        at: this.clock + delay,
        run: () => {
          const p = anchor(e.at, x, y, z, facing);
          if (!e.proj) return this.spawn(e.fx, p, e.size, { flat: e.flat, dur: e.dur });
          // 투사체: dir(캐릭터 기준, 기본 정면)으로 speed m/s로 dist만큼 날아간 뒤 end 이펙트
          // 옆 화면이라 캐릭터 기준 앞(dir의 z)은 화면에서 바라보는 쪽(x)이다
          const dir = e.proj.dir ?? [0, 0, 1];
          const d = new THREE.Vector3(facing * dir[2], dir[1], 0);
          d.normalize();
          this.spawn(e.fx, p, e.size, { dur: e.proj.dist / e.proj.speed, vel: d.multiplyScalar(e.proj.speed), end: e.proj.end, endSize: e.size * 1.5 });
        },
      });
    }
  }

  update(dt: number) {
    this.clock += dt;
    const due = this.pending.filter((p) => p.at <= this.clock);
    this.pending = this.pending.filter((p) => p.at > this.clock);
    for (const p of due) p.run();
    this.live = this.live.filter((l) => {
      l.t += dt;
      if (l.vel) l.obj.position.addScaledVector(l.vel, dt);
      if (l.t >= l.life) {
        if (l.end) this.spawn(l.end, l.obj.position.clone(), l.endSize ?? 1.5);
        this.scene.remove(l.obj);
        const m = (l.obj as THREE.Mesh).material as THREE.Material;
        m.dispose();
        if ((l.obj as THREE.Mesh).isMesh) (l.obj as THREE.Mesh).geometry.dispose(); // 스프라이트는 공용 지오메트리라 지우지 않는다
        l.tex.dispose();
        return false;
      }
      const f = Math.floor(l.t * l.sheet.fps);
      l.tex.offset.x = (l.sheet.loop ? f % l.sheet.frames : Math.min(f, l.sheet.frames - 1)) / l.sheet.frames;
      return true;
    });
  }

  get active() {
    return this.live.length;
  }
}
