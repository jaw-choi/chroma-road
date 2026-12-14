import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const FADE_SEC = 0.15;

/** 팩 캐릭터(GLB) 하나: 모델, 무기 표시, 동작 전환. 동작은 팩에 든 클립만 쓴다. */
export class Character {
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;

  private constructor(readonly root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  static async load(glbUrl: string, weapons: string[]): Promise<Character> {
    const gltf = await new GLTFLoader().loadAsync(glbUrl);
    gltf.scene.traverse((o) => {
      if (o.name.startsWith("weapon_")) o.visible = weapons.includes(o.name);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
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

  /** 같은 동작이면 무시, 다르면 짧게 섞어서 바꾼다. */
  play(name: string) {
    const next = this.actions.get(name);
    if (!next) throw new Error(`동작 없음: ${name}`);
    if (next === this.current) return;
    next.reset().play();
    if (this.current) next.crossFadeFrom(this.current, FADE_SEC, false);
    this.current = next;
  }

  update(dt: number) {
    this.mixer.update(dt);
  }
}
