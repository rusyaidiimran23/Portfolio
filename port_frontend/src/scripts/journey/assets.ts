// Real 3D assets for the journey: CC0 scanned models from Poly Haven (polyhaven.com), stored in
// public/models/<id>/<id>.gltf with 1k textures, plus a studio HDRI for reflections.
// Each load is cached; models are fitted to a size and stood on y = 0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const gltf = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Object3D>>();

/** Load /models/<id>/<id>.gltf once; each call gets its own clone. */
export function loadModel(id: string): Promise<THREE.Object3D> {
  if (!cache.has(id)) {
    cache.set(id, gltf.loadAsync(`/models/${id}/${id}.gltf`).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
      });
      return g.scene;
    }));
  }
  return cache.get(id)!.then((s) => s.clone(true));
}

/** Scale uniformly so the chosen dimension matches `size`, centre on x/z and stand it on y = 0. */
export function fit(obj: THREE.Object3D, size: number, axis: 'x' | 'y' | 'z' | 'max' = 'y') {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), dim = box.getSize(new THREE.Vector3());
  const ref = axis === 'max' ? Math.max(dim.x, dim.y, dim.z) : dim[axis];
  const s = size / ref;
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(obj), c = b2.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b2.min.y;
  const wrap = new THREE.Group(); wrap.add(obj);
  return wrap;
}

/** Studio lighting for reflections (equirect HDR → PMREM). */
export function loadEnvironment(renderer: THREE.WebGLRenderer, url = '/models/hdri/studio_small_09_1k.hdr') {
  const pmrem = new THREE.PMREMGenerator(renderer);
  return new RGBELoader().loadAsync(url).then((tex) => {
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    return env;
  });
}
