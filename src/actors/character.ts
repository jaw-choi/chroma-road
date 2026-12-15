import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const FADE_SEC = 0.15;

/** 팩 캐릭터(GLB) 하나: 모델, 무기 표시, 동작 전환. 동작은 팩에 든 클립만 쓴다. */
export class Character {
  private readonly hips?: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private lockLeft = 0; // playFor로 튼 한 번짜리 동작이 끝날 때까지 남은 시간

  private constructor(
    readonly root: THREE.Object3D,
    private clips: THREE.AnimationClip[],
  ) {
    this.hips = root
      .getObjectsByProperty("isBone", true)
      .find((bone) => /Hips$/.test(bone.name));
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  copy() {
    return new Character(clone(this.root), this.clips);
  }

  /** Set a recorded local clip time, including decreasing time during rewind. */
  sample(name: string, seconds: number) {
    const next = this.actions.get(name)!;
    if (next !== this.current) {
      this.current?.stop();
      next.reset().play();
      this.current = next;
    }
    next.time = seconds % next.getClip().duration;
    this.mixer.update(0);
    // The three sword clips include cumulative forward travel. Movement in the
    // duel is simulated, so keep only the small weight shift within each swing.
    if (this.hips && /^sword_[abc]$/.test(name)) {
      const origin = name === "sword_a" ? 0 : name === "sword_b" ? 0.81 : 0.55;
      this.hips.position.z = THREE.MathUtils.clamp(
        (this.hips.position.z - origin) * 0.25,
        -0.12,
        0.2,
      );
    }
  }

  static async load(glbUrl: string, weapons: string[]): Promise<Character> {
    const gltf = await new GLTFLoader().loadAsync(glbUrl);
    gltf.scene.traverse((o) => {
      if (o.name.startsWith("weapon_")) o.visible = weapons.includes(o.name);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const m of mats) {
        const tex = (m as THREE.MeshStandardMaterial).map;
        if (tex) {
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
        }
      }
    });
    return new Character(gltf.scene, gltf.animations);
  }

  /** 같은 동작이면 무시, 다르면 짧게 섞어서 바꾼다. playFor로 튼 동작이 남아 있으면 기다린다. */
  play(name: string) {
    if (this.lockLeft > 0) return;
    this.start(name, THREE.LoopRepeat);
  }

  /** 한 번짜리 동작을 sec초 동안 틀고(그동안 play는 무시), 마지막 자세에서 멈춘다. */
  playFor(name: string, sec: number, speed = 1) {
    this.start(name, THREE.LoopOnce, true);
    this.actions.get(name)!.setEffectiveTimeScale(speed);
    this.lockLeft = sec;
  }

  get busy() {
    return this.lockLeft > 0;
  }

  /** playFor로 잡아 둔 동작을 풀어 다음 play가 바로 먹게 한다 */
  release() {
    this.lockLeft = 0;
  }

  private start(
    name: string,
    loop: THREE.AnimationActionLoopStyles,
    restart = false,
  ) {
    const next = this.actions.get(name);
    if (!next) throw new Error(`동작 없음: ${name}`);
    if (next === this.current && !restart) return;
    next.setLoop(loop, Infinity);
    next.clampWhenFinished = loop === THREE.LoopOnce;
    next.reset().play();
    if (this.current && this.current !== next)
      next.crossFadeFrom(this.current, FADE_SEC, false);
    this.current = next;
  }

  update(dt: number) {
    this.lockLeft -= dt;
    this.mixer.update(dt);
  }
}
