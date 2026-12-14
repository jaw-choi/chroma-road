import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** 횡스크롤 맵 정보(map_*.json 중 쓰는 부분) */
export interface SideMapInfo {
  id: string;
  size_xyz: [number, number, number];
  night: boolean;
  spawn: [number, number, number, number];
  side: { name: string; lane_z: number; pits: [number, number][]; goal_x: number; kill_y: number };
  markers: { id: string; type: string; x: number; y: number; z: number }[];
}

/**
 * 빌드 시 base64로 인라인된 GLB(data: URL)를 불러온다. 외부 요청이 없어 file://에서도 동작한다.
 * 맵 재질은 unlit + Nearest 샘플러라 조명이 필요 없다. 그래도 도트가 번지지 않게 필터를 한 번 더 고정한다.
 */
export async function loadSideMap(glbUrl: string): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(glbUrl);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const tex = (m as THREE.MeshBasicMaterial).map;
      if (tex) {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
      }
    }
  });
  return gltf.scene;
}
