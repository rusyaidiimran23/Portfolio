// "Under the hood" engine: a scroll-driven film of one sensor reading travelling through four
// scenes (Sensors → Network → Cloud → Dashboard), cut with dips to black. Each scene is its own
// THREE.Scene; the camera follows authored shots; overlays (labels, HUD) are positioned from here.
// Loaded only when the section is near (see UnderTheHood.astro). Config: src/data/underTheHood.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UthConfig, StepKind } from '../../data/underTheHood';

const BASE = '/under-the-hood/';
export type UthFrame = {
  ready: boolean; prog: number; si: number; u: number; inStory: boolean; fade: number;
  tags: { scene: number; idx: number; x: number; y: number; vis: boolean }[];
  hud: { x: number; y: number; vis: boolean };
  card: { idx: number; x: number; y: number; vis: boolean };   // a hover card (LKM plots), pinned to its marker
};
export type UthEngine = { setTarget: (p: number) => void; setActive: (on: boolean) => void; destroy: () => void };

// timeline: intro 0–T0, four scenes T0–T1, recap after
export const T0 = 0.05, T1 = 0.89;

export async function createUth(host: HTMLElement, canvas: HTMLCanvasElement, cfg: UthConfig, opts: {
  onProgress: (pct: number) => void; onFrame: (f: UthFrame) => void; reduce: boolean; mobile: boolean;
  colors: { sensors: string; network: string; cloud: string; dashboard: string; pink: string; amber: string; green: string; red: string };
}): Promise<UthEngine> {
  const { reduce, mobile } = opts;
  // no MSAA backbuffer: every frame goes through the composer's own (non-MSAA) targets, so a
  // multisampled default framebuffer would only cost memory and bandwidth
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // shader error checks wait for each program to finish linking (a main-thread stall); dev keeps them
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  let pr = Math.min(devicePixelRatio, mobile ? 1.25 : 1.5);   // bloom + film run at full size, so cap the resolution
  renderer.setPixelRatio(pr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !mobile; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // every shadow caster is static: redraw shadows only when the scene changes
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 2000);

  // ---- post: bloom (high threshold: only true highlights) + film (grain, vignette, slight fringe) ----
  const composer = new EffectComposer(renderer);
  const rpass = new RenderPass(new THREE.Scene(), camera); composer.addPass(rpass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.4, 3.5); composer.addPass(bloom);
  const film = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, ca: { value: 0.0016 }, cctv: { value: 0 }, heat: { value: 0 }, heatY: { value: 0.5 }, heatX: { value: new THREE.Vector2(0, 1) } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform float time,grain,ca,cctv,heat,heatY;uniform vec2 heatX;varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time*7.)*43758.5453);}
      void main(){vec2 d=vUv-.5;float r=dot(d,d);vec2 uv=.5+d*mix(1.,.9+.45*r,cctv);float hm=heat*smoothstep(heatY,heatY-.03,vUv.y)*smoothstep(heatY-.26,heatY-.1,vUv.y)*smoothstep(heatX.x,heatX.x+.04,vUv.x)*smoothstep(heatX.y,heatX.y-.04,vUv.x);uv+=hm*vec2(sin(vUv.y*420.+time*10.)*.0011,sin(vUv.x*260.+time*7.)*.0006);vec2 o=d*ca*(1.+r*4.)*(1.+cctv*2.);
      vec3 c=vec3(texture2D(tDiffuse,uv+o).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-o).b);
      float l=dot(c,vec3(.299,.587,.114));c=mix(c,vec3(l)*vec3(.9,1.,.94)*1.6,cctv*.75);
      c*=1.-cctv*.08*step(.5,fract(vUv.y*260.));
      c*=1.-smoothstep(.18,.7,r)*.75;c+=(h(vUv*vec2(1920.,1080.))-.5)*grain*(1.+cctv*.4);gl_FragColor=vec4(c,1.);}`,
  });
  composer.addPass(film);
  const ovScene = new THREE.Scene(), ovPass = new RenderPass(ovScene, camera); ovPass.clear = false; ovPass.clearDepth = true; ovPass.enabled = false; composer.addPass(ovPass);
  composer.addPass(new OutputPass());

  // ---- loading with real progress (scene 1's assets first) ----
  const SIZES: Record<string, number> = { 'env/trx_mrt_plaza.webp': 0.82e6, 'env/shanghai_bund_1k.hdr': 1.64e6,
    'models/station.glb': 0.89e6, 'models/flux_tower.glb': 2.66e6, 'models/cell_tower.glb': 0.69e6, 'models/cctv.glb': 0.02e6, 'models/server_rack.glb': 0.82e6, 'models/monitor.glb': 0.23e6,
    'models/fence.glb': 0.22e6, 'models/kl_city.glb': 1.24e6, 'models/gaming_setup.glb': 0.38e6, 'env/mpob_night.webp': 0.26e6, 'env/dikhololo_night_512.hdr': 0.43e6, 'env/stars_sky.webp': 0.04e6, 'env/kloppenheim_night_512.hdr': 0.34e6,
    'env/rht_quarry.webp': 0.18e6, 'env/quarry_cloudy_512.hdr': 0.42e6,
    'env/surecam_courtyard.webp': 0.18e6, 'env/courtyard_night_512.hdr': 0.41e6, 'models/suit_man.glb': 1.01e6, 'models/pistol.glb': 0.26e6, 'models/rpi.glb': 0.34e6,
    'models/cocoa.glb': 0.57e6, 'models/coconut.glb': 0.49e6, 'models/sapling.glb': 0.06e6, 'models/stump.glb': 0.11e6,
    'models/sepang.glb': 5.12e6, 'models/ir_sensor.glb': 0.22e6, 'models/aq_box.glb': 0.06e6, 'models/solar.glb': 0.17e6, 'env/sic_dusk.webp': 0.02e6, 'env/qwantani_dusk_512.hdr': 0.31e6,
    'models/f1_mclaren.glb': 0.8e6, 'models/f1_redbull.glb': 1.12e6, 'models/f1_ferrari.glb': 1.47e6, 'models/f1_mercedes.glb': 1.0e6, 'models/f1_aston.glb': 1.1e6 };
  const got: Record<string, number> = {};
  const want = new Set<string>();
  const report = () => { let a = 0, b = 0; want.forEach((k) => { const z = SIZES[k] ?? 1e6; a += Math.min(got[k] ?? 0, z); b += z; }); opts.onProgress(b ? Math.min(100, Math.round((a / b) * 100)) : 0); };
  const track = (k: string) => (e: ProgressEvent) => { got[k] = e.loaded; report(); };
  const gltf = new GLTFLoader(); gltf.setMeshoptDecoder(MeshoptDecoder);
  const model = (k: string) => { want.add(k); return gltf.loadAsync(BASE + k, track(k)).then((g) => { got[k] = SIZES[k] ?? 1e6; report(); return g.scene; }); };
  const hdr = (k: string) => { want.add(k); return new RGBELoader().loadAsync(BASE + k, track(k)).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; got[k] = SIZES[k] ?? 1e6; report(); return t; }); };
  const pano = (k: string) => { want.add(k); return new THREE.TextureLoader().loadAsync(BASE + k, track(k)).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; got[k] = SIZES[k] ?? 1e6; report(); return t; }); };

  // ---- helpers ----
  const prep = (o: THREE.Object3D, shadows = true) => { o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = shadows; m.receiveShadow = true; } }); return o; };
  const fit = (o: THREE.Object3D, height: number) => {
    o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o); o.scale.multiplyScalar(height / (b.max.y - b.min.y)); o.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(o), c = b2.getCenter(new THREE.Vector3());
    o.position.x -= c.x; o.position.z -= c.z; o.position.y -= b2.min.y;
    const w = new THREE.Group(); w.add(o); return w;
  };
  const boxOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  // average x/z of the vertices in a height band (fractions of the model's height): finds the mast,
  // the head, the panel… wherever they really are, whatever the model's own origin
  const bandXZ = (o: THREE.Object3D, lo: number, hi: number) => {
    o.updateMatrixWorld(true);
    const b = boxOf(o), H = b.max.y - b.min.y, y0 = b.min.y + lo * H, y1 = b.min.y + hi * H;
    let sx = 0, sz = 0, n = 0; const p = new THREE.Vector3();
    o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh || !m.visible) return; const a = m.geometry.attributes.position; const step = Math.max(1, Math.floor(a.count / 4000));
      for (let i = 0; i < a.count; i += step) { p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); if (p.y >= y0 && p.y <= y1) { sx += p.x; sz += p.z; n++; } } });
    return n ? new THREE.Vector3(sx / n, (y0 + y1) / 2, sz / n) : b.getCenter(new THREE.Vector3());
  };
  const backdrop = (scene: THREE.Scene, map: THREE.Texture, env: THREE.Texture, o: { height: number; radius: number; dim: number; rot: number; envI: number }) => {
    scene.environment = env; scene.environmentIntensity = o.envI;
    const sky = new GroundedSkybox(map, o.height, o.radius);
    sky.position.y = o.height - 0.01; sky.rotation.y = o.rot;
    (sky.material as THREE.MeshBasicMaterial).color.setScalar(o.dim);
    scene.add(sky);
  };
  // rotation that puts the panorama's supertall (63.5% across the image) `deg` degrees right of a shot's view
  const aimPano = (cam: THREE.Vector3, look: THREE.Vector3, deg: number) => {
    const fwd = look.clone().sub(cam).setY(0).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const want = fwd.clone().addScaledVector(right, Math.tan(THREE.MathUtils.degToRad(deg))).normalize();
    return ((cfg.panoAt ?? 0.635) - 0.5) * Math.PI * 2 - Math.atan2(want.z, want.x);
  };
  // the ground: the panorama's own (already wet) floor shows through untouched. An invisible shadow catcher
  // takes the real shadows, and a soft dark contact patch under the object's feet seats it on the ground.
  const ground = (scene: THREE.Scene, size: number, shadow: number, at: THREE.Vector3, foot: number) => {
    const sc = new THREE.Mesh(new THREE.CircleGeometry(size, 64), new THREE.ShadowMaterial({ color: 0x000000, opacity: shadow }));
    sc.rotation.x = -Math.PI / 2; sc.position.y = 0.004; sc.receiveShadow = true; scene.add(sc);
    const contact = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec2 vUv; void main(){ float r = distance(vUv, vec2(.5)) * 2.; gl_FragColor = vec4(0., 0., 0., pow(1. - clamp(r, 0., 1.), 2.2) * .6); }',
    }));
    contact.rotation.x = -Math.PI / 2; contact.position.set(at.x, 0.006, at.z); contact.scale.setScalar(foot); scene.add(contact);
  };
  // rain: every drop falls in the vertex shader, so a frame costs one uniform update, not a buffer upload
  const rain = (scene: THREE.Scene, n: number, area: number, h: number) => {
    const pos = new Float32Array(n * 6), y0 = new Float32Array(n * 2), spd = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * area, z = (Math.random() - 0.5) * area, y = Math.random() * h, sp = 9 + Math.random() * 5;
      pos.set([x, 0, z, x + 0.02, -0.38, z], i * 6); y0[i * 2] = y0[i * 2 + 1] = y; spd[i * 2] = spd[i * 2 + 1] = sp; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('y0', new THREE.BufferAttribute(y0, 1)); geo.setAttribute('spd', new THREE.BufferAttribute(spd, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { t: { value: 0 }, h: { value: h }, col: { value: new THREE.Color(0xbfd4ff) } },
      vertexShader: 'attribute float y0, spd; uniform float t, h; void main(){ vec3 p = position; p.y += 0.38 + mod(y0 - spd * t, h); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor = vec4(col, .26); }' });
    const l = new THREE.LineSegments(geo, mat); l.frustumCulled = false; scene.add(l);
    l.visible = !reduce;   // reduced motion: no rain
    return Object.assign((t: number, cam: THREE.Vector3) => { mat.uniforms.t.value = t % 1000; l.position.set(cam.x, 0, cam.z); }, { obj: l as THREE.Object3D });
  };
  const blinker = (scene: THREE.Scene, p: THREE.Vector3, color: THREE.ColorRepresentation, size: number, rate: number, phase = 0, light = 3) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), new THREE.MeshBasicMaterial({ color })); m.position.copy(p); scene.add(m);
    const pl = new THREE.PointLight(color, 0, 6); pl.position.copy(p); scene.add(pl);
    return (t: number) => { const on = Math.sin(t * rate * Math.PI * 2 + phase) > 0.2 ? 1 : 0; m.visible = !!on; pl.intensity = on * light; };
  };
  // authored camera shots: [u, position, look-at], smoothed through a curve
  const shots = (list: [number, number[], number[]][]) => {
    const S = list.map(([u, p, l]) => ({ u, p: new THREE.Vector3(...p), l: new THREE.Vector3(...l) }));
    const curve = new THREE.CatmullRomCurve3(S.map((s) => s.p), false, 'centripetal');
    return (u: number) => {
      let k = 0; while (k < S.length - 2 && u > S[k + 1].u) k++;
      const a = S[k], b = S[k + 1]; let e = Math.min(1, Math.max(0, (u - a.u) / (b.u - a.u))); e = e * e * (3 - 2 * e);
      return { pos: curve.getPoint((k + e) / (S.length - 1)), look: a.l.clone().lerp(b.l, e) };
    };
  };
  const C = { pink: new THREE.Color(opts.colors.pink), amber: new THREE.Color(opts.colors.amber), green: new THREE.Color(opts.colors.green), red: new THREE.Color(opts.colors.red), network: new THREE.Color(opts.colors.network) };

  // ---- a 6 × 6 m chain-link compound on gravel, built from the fence model's own tile + post ----
  // 1.8 m mesh, four panels a side on posts, a small gate swung inward, barbed wire leaning out.
  // Everything of one kind is merged, so the whole compound is a handful of draw calls.
  const floatGeo = (m: THREE.Mesh) => {   // bake the node transform into a plain float copy (the file's attributes are quantized)
    const src = m.geometry, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) { const a = src.getAttribute(k) as THREE.BufferAttribute; if (!a) continue;
      const out = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = a.getComponent(i, j);
      g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize)); }
    if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
    g.applyMatrix4(m.matrixWorld); g.computeBoundingBox(); return g;
  };
  const compound = (kit: THREE.Object3D, c: THREE.Vector3) => {
    const G = new THREE.Group(); G.position.set(c.x, 0, c.z);
    const SIDE = 6, H = 1.8, PER = 4, PW = SIDE / PER, HALF = SIDE / 2;
    kit.updateMatrixWorld(true);
    let tileM: THREE.Mesh | undefined, postM: THREE.Mesh | undefined;
    kit.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (/^plane/i.test(m.name)) tileM ??= m; else if (/^cylinder/i.test(m.name)) postM ??= m; });
    if (!tileM || !postM) return G;
    // one tile: x 0..PW, y 0..H, centred on z = 0
    const tile = floatGeo(tileM); { let bb = tile.boundingBox!, sz = bb.getSize(new THREE.Vector3());
      if (sz.z > sz.x) { tile.rotateY(Math.PI / 2); tile.computeBoundingBox(); bb = tile.boundingBox!; sz = bb.getSize(new THREE.Vector3()); }
      tile.translate(-bb.min.x, -bb.min.y, -(bb.min.z + bb.max.z) / 2); tile.scale(PW / sz.x, H / sz.y, 1); }
    // one post: standing, centred, 1.8 m + a little
    const post = floatGeo(postM); { let bb = post.boundingBox!, sz = bb.getSize(new THREE.Vector3());
      if (sz.y < Math.max(sz.x, sz.z)) { if (sz.x > sz.z) post.rotateZ(Math.PI / 2); else post.rotateX(Math.PI / 2); post.computeBoundingBox(); bb = post.boundingBox!; sz = bb.getSize(new THREE.Vector3()); }
      const k = (H + 0.08) / sz.y; post.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); post.scale(k, k, k); }
    const kitMat = tileM.material as THREE.MeshStandardMaterial;
    const mesh = kitMat.clone(); mesh.transparent = true; mesh.depthWrite = false; mesh.alphaTest = 0.04; mesh.side = THREE.DoubleSide;   // blended: far mesh fades to haze instead of solid walls
    if (mesh.map) mesh.map.anisotropy = 8;
    const metal = kitMat.clone(); metal.transparent = false; metal.alphaTest = 0.5;
    const sideM = (k: number) => new THREE.Matrix4().makeRotationY((k * Math.PI) / 2);
    const GATE = 1;                                          // front side, second panel: the gate
    const panels: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) for (let i = 0; i < PER; i++) {
      if (k === 0 && i === GATE) continue;
      panels.push(tile.clone().applyMatrix4(sideM(k).multiply(new THREE.Matrix4().makeTranslation(-HALF + i * PW, 0, HALF))));
    }
    const fabric = new THREE.Mesh(mergeGeometries(panels), mesh); fabric.renderOrder = 2; G.add(fabric);
    // the gate, hinged on its left post and swung a little inward
    const door = new THREE.Mesh(tile.clone().scale(0.96, 0.97, 1), mesh); door.renderOrder = 2;
    const hinge = new THREE.Group(); hinge.position.set(-HALF + GATE * PW + 0.03, 0, HALF); hinge.rotation.y = 0.5; hinge.add(door); G.add(hinge);
    // posts at every panel joint (corners shared)
    const posts = new THREE.InstancedMesh(post, metal, 4 * PER); let n = 0;
    for (let k = 0; k < 4; k++) for (let i = 0; i < PER; i++) posts.setMatrixAt(n++, sideM(k).multiply(new THREE.Matrix4().makeTranslation(-HALF + i * PW, 0, HALF)));
    posts.castShadow = true; G.add(posts);
    // barbed wire: an outward arm on every post, three strands, barbs every 15 cm
    const wire = new THREE.MeshStandardMaterial({ color: 0x8a8d94, metalness: 0.9, roughness: 0.35 });
    const armG = new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), strandG = new THREE.CylinderGeometry(0.004, 0.004, SIDE + 0.2, 4);
    const wires: THREE.BufferGeometry[] = [], barbs: THREE.Matrix4[] = [];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < PER; i++) wires.push(armG.clone().applyMatrix4(sideM(k).multiply(new THREE.Matrix4().makeTranslation(-HALF + i * PW, H + 0.17, HALF + 0.1)).multiply(new THREE.Matrix4().makeRotationX(0.5))));
      for (let r = 0; r < 3; r++) {
        const y = H + 0.06 + r * 0.12, z = HALF + 0.03 + r * 0.06;
        wires.push(strandG.clone().applyMatrix4(sideM(k).multiply(new THREE.Matrix4().makeTranslation(0, y, z)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2))));
        for (let b = 0; b < 40; b++) barbs.push(sideM(k).multiply(new THREE.Matrix4().makeTranslation(-HALF + (b + 0.5) * (SIDE / 40), y, z)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4)));
      }
    }
    G.add(new THREE.Mesh(mergeGeometries(wires), wire));
    const barb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.006, 0.006), wire, barbs.length);
    barbs.forEach((m, i) => barb.setMatrixAt(i, m)); G.add(barb);
    // gravel pad inside
    const gc = document.createElement('canvas'); gc.width = gc.height = 512; const gx = gc.getContext('2d')!;
    gx.fillStyle = '#3d3b38'; gx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const l = 30 + Math.random() * 70; gx.fillStyle = `rgb(${l + 8},${l + 5},${l})`; const r = 1 + Math.random() * 3; gx.beginPath(); gx.arc(Math.random() * 512, Math.random() * 512, r, 0, 7); gx.fill(); }
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace; gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(3, 3); gt.anisotropy = 8;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(SIDE + 0.3, SIDE + 0.3), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95 }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.008; pad.receiveShadow = true; G.add(pad);
    return G;
  };

  // ---- the reading: a white core, a pink halo, a light, and a short sunset-gradient trail ----
  const pkt = new THREE.Group();
  pkt.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff })));
  const pHalo = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), new THREE.MeshBasicMaterial({ color: C.pink, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })); pkt.add(pHalo);
  // its light lives in each scene instead (packetLight): a light moving between scenes, or switching
  // on and off with the packet, changes that scene's light count and recompiles every lit material
  let pInt = 6;
  const TRAIL = 40, trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  const tc = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) { const c = new THREE.Color().lerpColors(C.pink, new THREE.Color('#ff6a00'), i / TRAIL).multiplyScalar(1 - i / TRAIL); tc.set([c.r, c.g, c.b], i * 3); }
  trailGeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending })); trail.frustumCulled = false;

  type Set = {
    scene: THREE.Scene; exp: number; cam: (u: number) => { pos: THREE.Vector3; look: THREE.Vector3 };
    path: THREE.CatmullRomCurve3; go: [number, number]; tick?: (dt: number, t: number, u: number, pp: THREE.Vector3) => void;
    anchors: (THREE.Vector3 | null)[]; ready: boolean; kind: StepKind;
    hudAt?: THREE.Vector3; hudWin?: [number, number];   // where/when the processing HUD shows in this step
    cut?: number;                                      // u where a two-part step cuts to its second shot (0 = starts there)
    pkScale?: number;                                  // size of the reading in this scene (big outdoor sets need a bigger one)
    tagWin?: [number, number];                         // u window for this step's labels (default 0.12–0.88, after any cut)
    seamIn?: boolean; seamOut?: boolean;               // no dip to black at this step's start / end (steps that share one scene)
    pick?: (nx: number, ny: number, u: number) => number;   // which object (e.g. a plot) is under the pointer, -1 for none
    onHover?: (i: number) => void; cardAt?: (i: number) => THREE.Vector3 | null;   // highlight it; where its card pins
    tagWins?: ([number, number] | null)[];             // per-label u windows (overrides tagWin for that label)
    near?: number;                                     // camera near plane (big outdoor sets need a larger one, or distant layers flicker)
  };
  const M = cfg.mood ?? {}, wet = cfg.rain !== false;   // per-project brightness overrides; rain on unless switched off
  const KINDS: StepKind[] = cfg.steps ?? ['sensors', 'network', 'cloud', 'dashboard'];
  const has = (k: StepKind) => KINDS.includes(k);
  const SETS: Set[] = [];

  // ---- warm-up: compile each scene's shaders in the background (parallel compile, no stall) and
  //      upload its textures in idle time, so no scene compiles or uploads mid-scroll. A step only
  //      plays once its scene is warm (until then it holds on black, like a scene that's loading).
  const packetLight = (sc: THREE.Scene): THREE.PointLight => sc.userData.pl ??= (() => { const l = new THREE.PointLight(C.pink, 0, 8); sc.add(l); return l; })();
  const extraScenes = new Map<Set, THREE.Scene[]>();
  let nWarm = 0, warmQ: Promise<void> = Promise.resolve();
  const idle = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 30)));
  const texturesOf = (sc: THREE.Scene) => {
    const out: THREE.Texture[] = [];
    const add = (t: unknown) => { if ((t as THREE.Texture)?.isTexture && !out.includes(t as THREE.Texture)) out.push(t as THREE.Texture); };
    add(sc.background);
    sc.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) Object.values(mat).forEach(add);
    });
    return out;
  };
  const warmed = new WeakSet<object>();
  const warmScene = async (sc: THREE.Scene, uploadNow: boolean) => {
    if (warmed.has(sc)) return;   // several steps can share one scene
    warmed.add(sc);
    packetLight(sc);
    const probe = pkt.clone(), probeTrail = trail.clone(); sc.add(probe, probeTrail);   // the packet's own shaders, with this scene's fog
    // compile into the composer's target, as the film really renders: a program built for the
    // screen (tone mapping + sRGB baked in) is a different program and would compile again mid-film
    renderer.setRenderTarget(composer.readBuffer);
    let p: Promise<unknown>;
    try { p = renderer.compileAsync(sc, camera); } catch { renderer.compile(sc, camera); p = Promise.resolve(); }
    renderer.setRenderTarget(null);
    await p.catch(() => {});
    sc.remove(probe, probeTrail);
    for (const t of texturesOf(sc)) { if (!uploadNow) await idle(); renderer.initTexture(t); }
  };
  /** Warm the next set's scene(s); sets are warmed in order, nWarm = how many can play. */
  const queued = new WeakSet<object>();
  const warmSet = (st: Set, uploadNow = false) => {
    if (queued.has(st)) return warmQ;
    queued.add(st);
    return (warmQ = warmQ.then(async () => {
      for (const sc of [st.scene, ...(extraScenes.get(st) ?? [])]) await warmScene(sc, uploadNow);
      nWarm = Math.max(nWarm, SETS.indexOf(st) + 1);
    }).catch((e) => console.warn('[system architecture] warm-up', e)));
  };
  const v = new THREE.Vector3();

  // ---- STARS: the city map. Stations spread all over it (one colour per route in), and each sends its own stream
  // of readings straight up toward the server. Markers are instanced: a few draw calls in all.
  const cityScene = (cityM: THREE.Object3D): Set => {
    const s = new THREE.Scene();
    const SKY = 0.62;   // the night-sky HDRI, held a little below full so the city still reads as night
    s.background = plaza; s.backgroundIntensity = SKY; s.environment = cityEnv; s.environmentIntensity = M.envI ?? 0.55;
    // fog the same colour as the sky's horizon, so the map's edges melt into it
    const horizon = new THREE.Color(0x2a3140);
    try { const im = plaza.image as CanvasImageSource & { width: number; height: number }; const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32;
      const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(im, 0, 0, 64, 32); const d = cx.getImageData(0, 15, 64, 2).data;
      let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4;
      horizon.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace); } catch { /* keep the default */ }
    s.fog = new THREE.FogExp2(horizon.multiplyScalar(SKY * 0.7), 0.0009);
    // the city, about 700 units across (it was built in metres, ~2.8 km), centred, on y = 0
    const city = prep(cityM, false); city.updateMatrixWorld(true);
    { const b0 = boxOf(city), k = 700 / (b0.max.x - b0.min.x); city.scale.multiplyScalar(k); city.updateMatrixWorld(true);
      const b1 = boxOf(city), c1 = b1.getCenter(new THREE.Vector3()); city.position.set(-c1.x, -b1.min.y, -c1.z); }
    const cityG = new THREE.Group(); cityG.add(city); s.add(cityG); cityG.updateMatrixWorld(true);
    const CB = boxOf(cityG), W = CB.max.x - CB.min.x, D = CB.max.z - CB.min.z;
    // night: buildings glow faintly from their own facade texture; the ground photo stays dark
    city.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = false;
      const bb = new THREE.Box3().setFromObject(m), sz = bb.getSize(new THREE.Vector3()), mat = m.material as THREE.MeshStandardMaterial;
      if (sz.y > 0.03 * Math.max(sz.x, sz.z) && mat.map) { mat.emissive = new THREE.Color(0xffd6a0); mat.emissiveMap = mat.map; mat.emissiveIntensity = 0.1; } });
    // beyond the model: the ground photo carries on, mirrored tile by tile so every seam lines up (roads and
    // greenery continue), with warm street lights sprinkled over it. Fog takes it to the horizon.
    let GY = 0;   // height of the ground photo (the model has foundations below it)
    { // the ground photo is merged with some buildings in one mesh, so lift out just the triangles lying flat at ground level
      const flats: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
      city.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return;
        const g0 = floatGeo(m), pa = g0.attributes.position, ua = g0.attributes.uv, na = g0.attributes.normal, idx = g0.index;
        const y0 = g0.boundingBox!.min.y, eps = 0.6, P: number[] = [], U: number[] = [], N: number[] = [];
        const tri = idx ? idx.count / 3 : pa.count / 3, at = (k: number) => (idx ? idx.getX(k) : k);
        for (let t2 = 0; t2 < tri; t2++) { const v0 = at(t2 * 3), v1 = at(t2 * 3 + 1), v2 = at(t2 * 3 + 2);
          if (pa.getY(v0) > y0 + eps || pa.getY(v1) > y0 + eps || pa.getY(v2) > y0 + eps) continue;
          for (const vi of [v0, v1, v2]) { P.push(pa.getX(vi), pa.getY(vi), pa.getZ(vi)); if (ua) U.push(ua.getX(vi), ua.getY(vi)); if (na) N.push(na.getX(vi), na.getY(vi), na.getZ(vi)); } }
        if (P.length < 9) return;
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        if (U.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (N.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        geo.computeBoundingBox(); const sz = geo.boundingBox!.getSize(new THREE.Vector3());
        if (sz.x > W * 0.5 && sz.z > D * 0.5) flats.push({ geo, mat: m.material as THREE.Material });   // only big flat sheets: the ground, not a roof
      });
      // map world (x, z) → photo (u, v) with a least-squares affine fit over the ground triangles, then tile only the
      // photo's clean interior (its edges run past the image), mirrored so roads and greenery carry on across each seam
      const big = flats.sort((p1, p2) => p2.geo.attributes.position.count - p1.geo.attributes.position.count)[0];
      if (big && big.geo.attributes.uv) {
        const pa = big.geo.attributes.position, ua = big.geo.attributes.uv, A = new THREE.Matrix3(), bu = new THREE.Vector3(), bv = new THREE.Vector3();
        const e = A.elements; e.fill(0);
        for (let i = 0; i < pa.count; i++) { const r = [pa.getX(i), pa.getZ(i), 1];
          for (let j = 0; j < 3; j++) { for (let k = 0; k < 3; k++) e[k * 3 + j] += r[j] * r[k]; bu.setComponent(j, bu.getComponent(j) + r[j] * ua.getX(i)); bv.setComponent(j, bv.getComponent(j) + r[j] * ua.getY(i)); } }
        const Ai = A.clone().invert(), cu = bu.applyMatrix3(Ai), cv = bv.applyMatrix3(Ai);            // u = cu·(x, z, 1), v = cv·(x, z, 1)
        const toUV = (x: number, z: number) => [cu.x * x + cu.y * z + cu.z, cv.x * x + cv.y * z + cv.z];
        const M2 = new THREE.Matrix3().set(cu.x, cu.y, cu.z, cv.x, cv.y, cv.z, 0, 0, 1).invert();
        const toXZ = (u: number, v: number) => { const q = new THREE.Vector3(u, v, 1).applyMatrix3(M2); return [q.x, q.y]; };
        const c0 = toXZ(0.012, 0.1), c1 = toXZ(0.988, 0.84);
        const x0 = Math.min(c0[0], c1[0]), x1 = Math.max(c0[0], c1[0]), z0 = Math.min(c0[1], c1[1]), z1 = Math.max(c0[1], c1[1]);
        const TW = x1 - x0, TD = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, gy = big.geo.boundingBox!.min.y; GY = gy;
        const mat = (big.mat as THREE.MeshStandardMaterial).clone(); mat.emissiveIntensity = 0;
        // mirror the photo, not the geometry (negative scales would light the tiles from below): one plane per flip
        const RING = 2, m4 = new THREE.Matrix4();
        for (const fx of [1, -1]) for (const fz of [1, -1]) {
          const plane = new THREE.PlaneGeometry(TW, TD, 1, 1).rotateX(-Math.PI / 2);
          { const pp = plane.attributes.position, uv = plane.attributes.uv; for (let i = 0; i < pp.count; i++) { const [u, v] = toUV(pp.getX(i) * fx + cx, pp.getZ(i) * fz + cz); uv.setXY(i, u, v); } }
          const cells: [number, number][] = [];
          for (let i = -RING; i <= RING; i++) for (let j = -RING; j <= RING; j++) if ((i || j) && (i % 2 ? -1 : 1) === fx && (j % 2 ? -1 : 1) === fz) cells.push([i, j]);
          const tiles = new THREE.InstancedMesh(plane, mat, cells.length);
          cells.forEach(([i, j], k) => tiles.setMatrixAt(k, m4.makeTranslation(cx + i * TW, gy + 0.25, cz + j * TD)));
          s.add(tiles);
        }
      }
      // street lights: warm dots on the surrounding ground, thinning out with distance
      const NL = mobile ? 1800 : 4000, lp = new Float32Array(NL * 3), lc = new Float32Array(NL * 3), warm = [new THREE.Color(0xffb35c), new THREE.Color(0xffd9a0), new THREE.Color(0xfff1d6)];
      let ls = 11; const lr = () => ((ls = (ls * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < NL; i++) {
        let x = 0, z = 0; do { x = (lr() - 0.5) * W * 5; z = (lr() - 0.5) * D * 5; } while (Math.abs(x) < W * 0.5 && Math.abs(z) < D * 0.5);
        if (lr() < 0.6) { if (lr() < 0.5) x = Math.round(x / 38) * 38; else z = Math.round(z / 38) * 38; }   // most sit along a loose street grid
        lp.set([x, GY + 1.2, z], i * 3); const fade = Math.max(0.15, 1 - Math.hypot(x / W, z / D) / 2.4), c = warm[i % 3]; lc.set([c.r * fade, c.g * fade, c.b * fade], i * 3);   // dimmer toward the horizon
      }
      const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
      s.add(new THREE.Points(lg, new THREE.PointsMaterial({ size: 4.2, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false, toneMapped: false }))); }
    s.add(new THREE.HemisphereLight(0x8fa6d8, 0x0b0d12, 0.22));
    const moonC = new THREE.DirectionalLight(0xc6d4ff, M.key ?? 0.9); moonC.position.set(-300, 420, 200); s.add(moonC);
    // stations: a seeded scatter over the map; route 0 = SenseCAP (teal), 1 = Campbell (purple), 2 = Bivocom (amber), 3 = Neon (green)
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const NSt = mobile ? 26 : 44, routeC = [new THREE.Color(opts.colors.sensors), C.network.clone(), C.amber.clone(), C.green.clone()];
    const UP = new THREE.Vector3(-260, GY + 950, -980);   // far up in the sky, off toward the server: every route rises to it
    // spread over the whole map, the suburbs around the model included
    const st = Array.from({ length: NSt }, (_, i) => ({ p: new THREE.Vector3((rnd() - 0.5) * W * 2.6, 0, (rnd() - 0.5) * D * 2.6), r: i % 4 }));
    // light pillars + glowing cores (instanced), ground rings that pulse
    const fadeTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(c); })();
    const PH = 34;
    const pillars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.7, PH, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: fadeTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide }), NSt);
    const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), NSt);
    const rings = new THREE.InstancedMesh(new THREE.RingGeometry(1, 1.25, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }), NSt);
    const mtx = new THREE.Matrix4(), tc = new THREE.Color();
    st.forEach((o, i) => {
      pillars.setMatrixAt(i, mtx.makeTranslation(o.p.x, GY + PH / 2, o.p.z)); pillars.setColorAt(i, tc.copy(routeC[o.r]).multiplyScalar(1.4));
      cores.setMatrixAt(i, mtx.makeTranslation(o.p.x, GY + 2.5, o.p.z)); cores.setColorAt(i, tc.copy(routeC[o.r]).multiplyScalar(2.2));
      rings.setMatrixAt(i, mtx.makeTranslation(o.p.x, GY + 0.6, o.p.z)); rings.setColorAt(i, routeC[o.r]);
    });
    s.add(pillars, cores, rings);
    // each station sends its own stream straight up, bending off toward the sky point: no meeting place over the city
    const curves = st.map((o) => { const a = o.p.clone().setY(GY + PH), rise = a.clone().add(new THREE.Vector3(0, 230 + rnd() * 120, 0)).lerp(UP, 0.12);
      const end = UP.clone().add(new THREE.Vector3((rnd() - 0.5) * 160, (rnd() - 0.5) * 80, (rnd() - 0.5) * 160)); return new THREE.QuadraticBezierCurve3(a, rise, end); });
    const SEG = 48, ap: number[] = [], aa: number[] = [], ac: number[] = [];
    curves.forEach((cv, i) => { const pts = cv.getPoints(SEG); for (let k = 0; k < SEG; k++) { const c0 = routeC[st[i].r];
      [pts[k], pts[k + 1]].forEach((q, j) => { ap.push(q.x, q.y, q.z); aa.push((k + j) / SEG); ac.push(c0.r, c0.g, c0.b); }); } });
    const arcG = new THREE.BufferGeometry(); arcG.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3)); arcG.setAttribute('a', new THREE.Float32BufferAttribute(aa, 1)); arcG.setAttribute('col', new THREE.Float32BufferAttribute(ac, 3));
    const arcM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { t: { value: 0 } },
      vertexShader: 'attribute float a; attribute vec3 col; varying float vA; varying vec3 vC; void main(){ vA = a; vC = col; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform float t; varying float vA; varying vec3 vC; void main(){ float dash = smoothstep(.55, 1., fract(vA * 7. - t * .9)); float edge = smoothstep(0., .08, vA) * (1. - smoothstep(.9, 1., vA)); gl_FragColor = vec4(vC * (.22 + dash * 1.6) * edge, 1.); }' });
    s.add(new THREE.LineSegments(arcG, arcM));
    // readings in flight: two per arc
    const PER_ARC = 1, flying = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), NSt * PER_ARC);
    st.forEach((o, i) => { for (let j = 0; j < PER_ARC; j++) flying.setColorAt(i * PER_ARC + j, tc.copy(routeC[o.r]).multiplyScalar(2.4)); });
    s.add(flying);
    const firstOf = (r: number) => st.find((o) => o.r === r)!.p.clone().setY(GY + PH + 4);
    return {
      scene: s, exp: M.exp ?? 0.8, ready: true, kind: 'city', pkScale: 30,
      cam: shots([[0, [W * 0.8, 340, D * 1.0], [0, GY + 20, 0]], [0.4, [W * 0.6, 230, D * 0.6], [0, GY + 60, 0]], [0.72, [W * 0.4, 150, D * 0.4], [-60, GY + 220, -200]], [1, [W * 0.3, 120, D * 0.3], [-200, GY + 650, -700]]]),
      path: new THREE.CatmullRomCurve3(curves[st.reduce((bi, o, i) => (o.p.length() < st[bi].p.length() ? i : bi), 0)].getPoints(24)),
      go: [0.5, 0.98],
      tick: (dt, t, u) => {
        arcM.uniforms.t.value = reduce ? 0 : t;
        const tt = reduce ? 0.5 : t;
        st.forEach((o, i) => {
          const k = (tt * 0.45 + i * 0.37) % 1; mtx.makeScale(4 + k * 18, 1, 4 + k * 18).setPosition(o.p.x, GY + 0.6, o.p.z); rings.setMatrixAt(i, mtx);
          rings.setColorAt(i, tc.copy(routeC[o.r]).multiplyScalar(1 - k));
          for (let j = 0; j < PER_ARC; j++) { const f = (tt * 0.22 + i * 0.13 + j / PER_ARC) % 1; flying.setMatrixAt(i * PER_ARC + j, mtx.makeTranslation(curves[i].getPoint(f))); }
        });
        rings.instanceMatrix.needsUpdate = true; rings.instanceColor!.needsUpdate = true; flying.instanceMatrix.needsUpdate = true;
      },
      anchors: [firstOf(0), firstOf(1), firstOf(2), firstOf(3)],
    };
  };

  // ================= SCENE 1 · SENSORS (plaza backdrop, city-night HDRI light, rain) =================
  // one city-night HDRI lights every scene (crisp metal reflections); the plaza photo is what you see
  const treeP = cfg.estate ? Promise.all([model('models/cocoa.glb'), model('models/coconut.glb').catch(() => null), model('models/sapling.glb').catch(() => null), model('models/stump.glb').catch(() => null)]) : Promise.resolve([null, null, null, null] as const);
  const camP = has('camera') ? Promise.all([model('models/cctv.glb'), model('models/suit_man.glb'), model('models/pistol.glb').catch(() => null)]) : Promise.resolve([null, null, null] as const);
  const CARS = mobile ? ['redbull', 'mclaren'] : ['redbull', 'mclaren', 'ferrari', 'mercedes', 'aston'];
  const venueP = cfg.venue === 'sepang' ? Promise.all([model('models/sepang.glb'), model('models/ir_sensor.glb'), model('models/aq_box.glb'), model('models/solar.glb'), model('models/cell_tower.glb'),
    Promise.all(CARS.map((c) => model(`models/f1_${c}.glb`).catch(() => null)))]) : Promise.resolve(null);
  const [plaza, cityEnv, stationM, fenceM, cityM] = await Promise.all([pano(cfg.backdrop ?? 'env/trx_mrt_plaza.webp'), hdr(cfg.light ?? 'env/shanghai_bund_1k.hdr'),
    has('sensors') ? (cfg.sensor === 'flux' ? model('models/flux_tower.glb') : model('models/station.glb')) : Promise.resolve(null),
    has('sensors') && cfg.enclosure === 'fence' ? model('models/fence.glb') : Promise.resolve(null),
    has('city') ? model('models/kl_city.glb') : Promise.resolve(null)]);
  const [domeM, manM, gunM] = await camP;
  const venue = await venueP;
  const [cocoaM, coconutM, saplingM, stumpM] = await treeP;
  const treeM = { cocoa: cocoaM, coconut: coconutM, sapling: saplingM, stump: stumpM };

  // ================= STATIONS (STARS): a city at night, readings flowing in from stations all over it =================
  if (cityM) SETS.push(cityScene(cityM));

  if (stationM && !venue) {
    const s = new THREE.Scene();
    const moon = new THREE.DirectionalLight(0xbfd0ff, M.key ?? 1.4); moon.position.set(-6, 12, 6); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -5, right: 5, top: 6, bottom: -2 }); s.add(moon);
    // hide baked-in terrain on the flux tower
    if (cfg.sensor === 'flux') stationM.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { const b = new THREE.Box3().setFromObject(m); const sz = b.getSize(v); if (sz.y < 0.08 * Math.max(sz.x, sz.z)) m.visible = false; } });
    const st = fit(prep(stationM), 3.2); s.add(st);
    ground(s, 40, 0.55, bandXZ(st, 0, 0.1), 2.2);
    if (fenceM) s.add(compound(fenceM, bandXZ(st, 0, 0.1)));
    const FY = fenceM ? 1.2 : 0;   // with a fence the push-in rides over it instead of through it
    const b = boxOf(st), H = b.max.y;
    const head = bandXZ(st, 0.86, 1);                 // the sensor head at the top of the mast
    backdrop(s, plaza, cityEnv, { height: 10, radius: 70, dim: M.dim ?? 0.38, rot: aimPano(new THREE.Vector3(head.x + 9, 2.4, head.z + 10), new THREE.Vector3(head.x, 1.6, head.z), -10), envI: M.envI ?? 0.8 });
    const panel = bandXZ(st, 0.4, 0.5);               // solar panel, part way up
    const box = bandXZ(st, 0.3, 0.38);                // logger box under it
    // logger LED on the front of the box
    const ledPos = box.clone().add(new THREE.Vector3(0, 0, 0.09));
    const led = blinker(s, ledPos, C.green, 0.02, 1.3, 0, 0.35);
    // optional props from the config, e.g. a CCTV camera on the mast for SureCam
    if (cfg.extras?.includes('cctv')) model('models/cctv.glb').then((m) => { const c = fit(prep(m), 0.35); c.position.set(head.x + 0.18, H * 0.7, head.z + 0.1); c.rotation.y = 0.8; s.add(c); }).catch(() => {});
    const rn = wet ? rain(s, mobile ? 800 : 2000, 16, 12) : null;
    SETS.push({
      scene: s, exp: M.exp ?? 0.5, ready: true,
      // the reference's shots, centred on this model's real mast
      cam: shots([[0, [head.x + 9, 2.4 + FY * 0.4, head.z + 10], [head.x, 1.4, head.z]], [0.35, [head.x + 5, 1.7 + FY, head.z + 5.5], [head.x, 1.6, head.z]], [0.7, [head.x + 2.2, 2.3 + FY * 0.3, head.z + 2.4], [head.x, 2.2, head.z]], [1, [head.x + 1.1, head.y * 0.95, head.z + 1.3], [head.x, head.y * 0.92, head.z]]]),
      path: new THREE.CatmullRomCurve3([head.clone(), head.clone().add(new THREE.Vector3(0.3, 1.5, -0.4)), head.clone().add(new THREE.Vector3(1.5, 6, -4)), new THREE.Vector3(head.x + 4, 16, head.z - 14)]),
      go: [0.62, 0.98],
      tick: (dt, t) => { if (rn && !reduce) rn(t, camera.position); led(t); },
      anchors: [head.clone(), panel.clone(), box.clone()], kind: 'sensors',
    });
  }

  // ================= SEPANG (SIC): the circuit at dusk. One sweeping shot past the three proposed units: a weather
  // station on the scoreboard tower (A1), an infrared sensor on the start gantry (B1) and an air-quality station at
  // the grandstand (C), while F1 cars run the main straight. A storm rolls in at the end. The network step reuses it.
  if (venue) {
    const [mapM, irM, aqM, solarM, towerV, carMs] = venue;
    const s = new THREE.Scene();
    // the map, moved so the start line sits on the origin: the main straight runs along +x (race direction),
    // the grandstand on -z, the pit building and paddock on +z
    prep(mapM); mapM.position.set(85, -102.2, 33); s.add(mapM);
    mapM.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; const mat = m.material as THREE.MeshStandardMaterial; if (mat.isMeshStandardMaterial) mat.envMapIntensity = 0.6; } });
    const lane = (x: number) => -0.2 - 0.045 * x;   // the straight's centre line drifts slightly in z
    const YAW = Math.atan(0.045);
    // dusk sky + its light; fog the colour of the horizon hides where the map was cropped
    const ROT = 2.3;
    s.background = plaza; s.backgroundRotation.set(0, ROT, 0); s.environment = cityEnv; s.environmentRotation.set(0, ROT, 0);
    const fogC = new THREE.Color(0x2a2838); s.fog = new THREE.Fog(fogC, 120, 520);
    const sunDir = new THREE.Vector3(Math.cos(0.44 - ROT), 0.12, Math.sin(0.44 - ROT)).normalize();
    const sun = new THREE.DirectionalLight(0xffa868, 3.6); sun.position.copy(sunDir).multiplyScalar(300); sun.castShadow = !mobile; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 700 }); sun.shadow.bias = -0.0004; s.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(0x7a80b8, 0x140f12, 0.35); s.add(hemi);

    // ---- A1: the weather station on top of the scoreboard tower
    const A1 = new THREE.Vector3(11, 30.7, 51);
    const st = fit(prep(stationM!), 2.8); st.position.add(A1); st.rotation.y = -0.6; s.add(st);
    const a1Head = A1.clone().add(new THREE.Vector3(0, 2.5, 0));
    const a1Led = blinker(s, A1.clone().add(new THREE.Vector3(0.25, 1.0, 0.25)), C.green, 0.03, 1.3, 0, 0.6);

    // ---- B1: the infrared sensor under the start gantry, looking down at the asphalt
    const B1 = new THREE.Vector3(23.5, 7.2, lane(23.5));
    const ir = new THREE.Group(); { prep(irM); irM.updateMatrixWorld(true); const sz = boxOf(irM).getSize(new THREE.Vector3()); irM.scale.multiplyScalar(1.0 / Math.max(sz.x, sz.z)); irM.updateMatrixWorld(true);
      const b = boxOf(irM), c = b.getCenter(new THREE.Vector3()); irM.position.sub(c); ir.add(irM); }
    ir.rotation.set(-Math.PI * 0.62, -Math.PI / 2, 0); ir.position.copy(B1); s.add(ir);
    // its beam and the thermal read-out it paints on the track
    const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { a: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float a, t; varying vec2 vUv; void main(){ float k = 1. - vUv.y; float sweep = .6 + .4 * sin(vUv.y * 40. - t * 9.); gl_FragColor = vec4(vec3(1., .35, .12) * k * sweep * a * .55, 1.); }' });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.2, B1.y - 0.3, 40, 1, true), beamMat); beam.position.set(B1.x, (B1.y - 0.3) / 2 + 0.05, B1.z); s.add(beam);
    const heatMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { a: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float a, t; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        vec3 pal(float x){ return x < .33 ? mix(vec3(.1, .0, .4), vec3(.9, .1, .5), x * 3.) : x < .66 ? mix(vec3(.9, .1, .5), vec3(1., .5, .05), (x - .33) * 3.) : mix(vec3(1., .5, .05), vec3(1., .95, .5), (x - .66) * 3.); }
        void main(){ vec2 d = vUv - .5; float r = length(d) * 2.; if (r > 1.) discard;
          float v = clamp(.55 + (n(vUv * 7. + t * .15) - .5) * .7 - r * .25, 0., 1.);
          float scan = smoothstep(.04, 0., abs(fract(t * .35) - vUv.y)) * .8, ring = smoothstep(.04, 0., abs(r - .97));
          gl_FragColor = vec4(pal(v) * (1.2 + scan) + ring * vec3(1., .5, .1), (1. - smoothstep(.75, 1., r)) * .62 * a + ring * a); }` });
    const heat = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48).rotateX(-Math.PI / 2), heatMat); heat.position.set(B1.x, 0.08, B1.z); s.add(heat);

    // ---- C: the air-quality station at the grandstand, on its own pole with a solar array
    const Cq = new THREE.Vector3(-30, 0.2, -11.6);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 12), new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.35 }));
    pole.position.set(Cq.x, Cq.y + 1.3, Cq.z); pole.castShadow = true; s.add(pole);
    const aq = new THREE.Group(); { prep(aqM); aqM.updateMatrixWorld(true); const sz = boxOf(aqM).getSize(new THREE.Vector3()); aqM.scale.multiplyScalar(0.5 / Math.max(sz.x, sz.z)); aqM.updateMatrixWorld(true);
      const b = boxOf(aqM), c = b.getCenter(new THREE.Vector3()); aqM.position.sub(c); aq.add(aqM);
      aqM.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.55, metalness: 0.05 }); }); }
    aq.position.set(Cq.x, Cq.y + 1.85, Cq.z + 0.12); s.add(aq);
    const aqLed = blinker(s, aq.position.clone().add(new THREE.Vector3(0, -0.05, 0.22)), C.green, 0.02, 1.1, 1, 0.4);
    const sol = fit(prep(solarM), 1.3); sol.position.set(Cq.x + 2.2, Cq.y, Cq.z - 0.4); sol.rotation.y = Math.PI; s.add(sol);

    // ---- the cell tower out in the paddock, for the network step
    const tower = fit(prep(towerV), 30); s.add(tower);
    { const m = bandXZ(tower, 0.9, 1); tower.position.x += 105 - m.x; tower.position.z += 103 - m.z; }
    const TT = new THREE.Vector3(105, boxOf(tower).max.y, 103);
    const av = blinker(s, TT.clone().add(new THREE.Vector3(0, 0.3, 0)), C.red, 0.25, 0.6, 0, 6);

    // ---- F1 cars on the main straight: each turned to face +x (the rear wing is the tall end), 5.6 m long
    const cars: { g: THREE.Group; z: number; ph: number }[] = [];
    carMs.forEach((cm, i) => { if (!cm) return;
      prep(cm, false); cm.updateMatrixWorld(true);
      let sz = boxOf(cm).getSize(new THREE.Vector3()); if (sz.z > sz.x) { cm.rotation.y = Math.PI / 2; cm.updateMatrixWorld(true); sz = boxOf(cm).getSize(new THREE.Vector3()); }
      const b = boxOf(cm), cx = (b.min.x + b.max.x) / 2, L = sz.x; let hiF = -1e9, hiB = -1e9; const p = new THREE.Vector3();
      cm.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const a = m.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 3000));
        for (let k = 0; k < a.count; k += step) { p.fromBufferAttribute(a, k).applyMatrix4(m.matrixWorld); if (p.x > cx + L * 0.35) hiF = Math.max(hiF, p.y); if (p.x < cx - L * 0.35) hiB = Math.max(hiB, p.y); } });
      if (hiF > hiB) { cm.rotation.y += Math.PI; cm.updateMatrixWorld(true); }   // the tall end (rear wing) at +x: turn it round
      const k = 5.6 / L; cm.scale.multiplyScalar(k); cm.updateMatrixWorld(true);
      const b2 = boxOf(cm), c2 = b2.getCenter(new THREE.Vector3()); cm.position.x -= c2.x; cm.position.z -= c2.z; cm.position.y -= b2.min.y;
      const g = new THREE.Group(); g.add(cm);
      const blob = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec2 vUv; void main(){ vec2 d = (vUv - .5) * 2.; float r = length(d * vec2(1., 1.)); gl_FragColor = vec4(0., 0., 0., pow(1. - clamp(r, 0., 1.), 1.5) * .7); }' }));
      blob.position.y = 0.03; g.add(blob);
      const rainL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2030).multiplyScalar(6), toneMapped: false })); rainL.position.set(-2.75, 0.75, 0); g.add(rainL);
      g.rotation.y = YAW; s.add(g);
      cars.push({ g, z: [-2.6, 2.2, -0.6, 3.6, 0.9][i % 5], ph: i / carMs.length });
    });
    const X0 = -240, LEN = 480, SPD = 64;   // ~230 km/h down the straight
    const runCars = (t: number) => cars.forEach((c) => { const x = X0 + ((reduce ? c.ph * LEN : t * SPD + c.ph * LEN) % LEN); c.g.position.set(x, 0.02, lane(x) + c.z); });

    // ---- the storm: a dark cloud deck that slides in over the circuit; rain and lightning once it's overhead
    const stormMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { t: { value: 0 }, cov: { value: 0 }, flash: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float t, cov, flash;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0., a = .5; for (int k = 0; k < 5; k++){ v += a * n(p); p *= 2.03; a *= .5; } return v; }
        void main(){
          vec2 p = vW.xz * .006 + vec2(t * .004, 0.);
          float d = fbm(p);
          float front = mix(700., -500., cov);
          float edge = smoothstep(front - 40., front + 220., vW.x + (d - .5) * 260.);
          float a = smoothstep(.25, .6, d + edge * .35) * edge;
          vec3 c = mix(vec3(.05, .05, .08), vec3(.22, .2, .27), smoothstep(.4, .9, d)) + flash * vec3(.6, .65, .9) * d;
          gl_FragColor = vec4(c, a * (1. - smoothstep(500., 900., length(vW.xz))));
        }` });
    const storm = new THREE.Mesh(new THREE.PlaneGeometry(1900, 1900), stormMat); storm.rotation.x = Math.PI / 2; storm.position.set(0, 120, 0); s.add(storm);
    const rn = rain(s, mobile ? 1000 : 2600, 70, 40);
    const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
    const weather = (cov: number, t: number, wet: boolean) => {   // cov: how far the storm has come in (0 → 1)
      const fl = cov > 0.85 && !reduce && (t % 4.3) < 0.09 ? 1 : 0;   // a lightning flash every few seconds once it's overhead
      stormMat.uniforms.t.value = t; stormMat.uniforms.cov.value = cov; stormMat.uniforms.flash.value = fl;
      storm.visible = cov > 0.01;
      sun.intensity = 3.6 * (1 - cov * 0.8); hemi.intensity = 0.35 * (1 - cov * 0.4) + fl * 3;
      s.backgroundIntensity = 0.85 - cov * 0.45; s.environmentIntensity = 0.55 - cov * 0.25;
      (s.fog as THREE.Fog).far = 520 - cov * 200; (s.fog as THREE.Fog).color.copy(fogC).multiplyScalar(1 - cov * 0.45);
      rn.obj.visible = wet && !reduce; if (rn.obj.visible) rn(t, camera.position);
    };

    // ---- labels + the sweeping shot
    // the hero car is driven by the scroll: a low tracking shot behind it to open, then it blasts under the gantry
    const HZ = 0.9, heroX = (u: number) => (u < 0.2 ? -200 + (u / 0.2) * 230 : u >= 0.38 && u <= 0.6 ? -90 + ((u - 0.38) / 0.22) * 230 : NaN);
    const heroAt = (x: number) => new THREE.Vector3(x, 0, lane(x) + HZ);
    const FOLLOW = 0.16, fPos = (u: number) => heroAt(heroX(u)).add(new THREE.Vector3(-11, 2, 4.5)), fLook = (u: number) => heroAt(heroX(u)).add(new THREE.Vector3(14, 0.8, -1));
    const sweep = shots([
      [FOLLOW, fPos(FOLLOW).toArray(), fLook(FOLLOW).toArray()],
      [0.25, [-12, 30, 72], [11, 30, 51]],
      [0.32, [3, 33.5, 61], [11, 31.5, 51]],
      [0.40, [-6, 6, 12], [20, 4, lane(20)]],
      [0.47, [-4, 1.3, 7.5], [24, 4, -1.5]],
      [0.57, [14, 2.2, 6.5], [44, 1.5, -3]],
      [0.67, [-12, 5.5, -2], [-30, 2, -12]],
      [0.77, [-25.5, 2.6, -5.8], [-30.2, 1.9, -12]],
      [0.88, [-70, 46, 50], [40, 34, -40]],
      [1, [-110, 66, 86], [60, 50, -50]],
    ]);
    const sensorsCam = (u: number) => (u < FOLLOW && !reduce ? { pos: fPos(u), look: fLook(u) } : sweep(Math.max(u, FOLLOW)));
    const SEN: Set = {
      scene: s, exp: 0.66, ready: true, near: 0.4, pkScale: 3,
      cam: sensorsCam,
      path: new THREE.CatmullRomCurve3([new THREE.Vector3(0, -60, 0), new THREE.Vector3(0, -61, 0)]), go: [2, 3],
      tick: (_dt, t, u) => {
        runCars(t); a1Led(t); aqLed(t); av(t);
        if (cars[0]) { const hx = reduce ? NaN : heroX(u); cars[0].g.visible = !Number.isNaN(hx); if (cars[0].g.visible) cars[0].g.position.copy(heroAt(hx)).setY(0.02); }
        const irOn = smooth((u - 0.40) / 0.05) * (1 - smooth((u - 0.6) / 0.05));
        beamMat.uniforms.a.value = irOn; beamMat.uniforms.t.value = t; heatMat.uniforms.a.value = irOn; heatMat.uniforms.t.value = t;
        beam.visible = heat.visible = irOn > 0.01;
        if (irOn > 0.01 && !reduce) {   // shimmer over the asphalt only: between the track's edges, just under the horizon
          film.uniforms.heat.value = irOn; v.set(200, 0, lane(200)).project(camera); film.uniforms.heatY.value = (v.y + 1) / 2 + 0.02;
          const xl = v.set(90, 0, lane(90) - 7).project(camera).x, xr = v.set(90, 0, lane(90) + 5).project(camera).x; film.uniforms.heatX.value.set((Math.min(xl, xr) + 1) / 2, (Math.max(xl, xr) + 1) / 2); }
        const cov = smooth((u - 0.76) / 0.2);
        weather(cov, t, u > 0.93);
      },
      anchors: [a1Head, B1.clone().add(new THREE.Vector3(0, 0.5, 0)), aq.position.clone().add(new THREE.Vector3(0, 0.35, 0))], kind: 'sensors',
      tagWins: [[0.24, 0.36], [0.43, 0.58], [0.69, 0.83]],
      hudAt: new THREE.Vector3(10, 40, -30), hudWin: [0.87, 0.985],
    };
    if (has('sensors')) SETS.push(SEN);
    // network: the same circuit after the storm. Each unit pulses its readings out (4G + radio) and the tower catches them
    if (has('network')) {
      const ringsAt = [a1Head, B1, aq.position, TT.clone().add(new THREE.Vector3(0, -2.5, 0))];
      const rings = ringsAt.map((p, i) => Array.from({ length: 3 }, () => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, i === 3 ? 0.06 : 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: C.network, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        r.rotation.x = Math.PI / 2; r.position.copy(p); r.visible = false; s.add(r); return r; }));
      const netCam = shots([[0, [-24.5, 2.4, -4.6], [-29, 1.6, -12.2]], [0.28, [-16, 9, 9], [-26, 2.5, -11]], [0.62, [60, 48, 150], [70, 18, 60]], [1, [150, 22, 150], [92, 22, 88]]]);
      SETS.push({
        scene: s, exp: 0.66, ready: true, near: 0.4, pkScale: 4,
        cam: netCam,
        path: new THREE.CatmullRomCurve3([aq.position.clone(), new THREE.Vector3(-10, 22, 10), a1Head.clone().add(new THREE.Vector3(0, 6, 0)), new THREE.Vector3(60, 36, 80), TT.clone().add(new THREE.Vector3(0, -2, 0))]),
        go: [0.12, 0.78],
        tick: (_dt, t, u) => {
          runCars(t); if (cars[0]) cars[0].g.visible = true; a1Led(t); aqLed(t); av(t); weather(0.55, t, false);
          beam.visible = heat.visible = false;
          rings.forEach((set3, i) => { const on = i === 3 ? u > 0.62 && u < 0.97 : u > 0.06 && u < 0.6;
            set3.forEach((r, j) => { const k = (t * 0.6 + j / 3) % 1; r.visible = on; r.scale.setScalar((i === 3 ? 1.5 : 0.6) + k * (i === 3 ? 9 : 5)); (r.material as THREE.MeshBasicMaterial).opacity = on ? (1 - k) * 0.8 : 0; }); });
        },
        anchors: [TT.clone().add(new THREE.Vector3(0, -8, 0))], kind: 'network', tagWin: [0.55, 0.95],
      });
    }
  }

  // ================= CAMERA (SureCam): a dome camera over a yard at night. Push into its lens, cut to its own
  // view, and watch the detector work: a box on the person, then a red one on the gun he raises.
  let snap: HTMLCanvasElement | null = null;   // a still of the camera's view, boxes drawn in, for the alert screen
  if (domeM && manM) {
    const s = new THREE.Scene();
    const UP = new THREE.Vector3(0, 1, 0), MAN_YAW = 0.15, DOME_YAW = 0;
    const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
    // the man: posed in code from his skeleton (the file carries no motion of its own)
    manM.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    const man = fit(manM, 1.75); man.rotation.y = MAN_YAW; s.add(man); man.updateMatrixWorld(true);
    const bone = (n: string) => { let o: THREE.Object3D | undefined; man.traverse((x) => { if ((x as THREE.Bone).isBone && x.name.startsWith(n + '_')) o ??= x; }); return o as THREE.Bone; };
    const B = { la: bone('LeftArm'), lf: bone('LeftForeArm'), lh: bone('LeftHand'), ra: bone('RightArm'), rf: bone('RightForeArm'), rh: bone('RightHand'),
      head: bone('HeadTop_End'), lt: bone('LeftToe_End'), rt: bone('RightToe_End'), hips: bone('Hips') };
    const rest = new Map<THREE.Bone, THREE.Quaternion>(); [B.la, B.lf, B.ra, B.rf].forEach((b) => rest.set(b, b.quaternion.clone()));
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
    const aim = (b: THREE.Bone, ch: THREE.Object3D, want: THREE.Vector3) => {   // turn a bone so its child lies along `want` (world)
      b.getWorldPosition(pa); ch.getWorldPosition(pb); qa.setFromUnitVectors(pb.sub(pa).normalize(), want);
      b.getWorldQuaternion(qb); b.parent!.getWorldQuaternion(qc);
      b.quaternion.copy(qc.invert().multiply(qa).multiply(qb)); b.updateWorldMatrix(false, true);
    };
    const W = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize().applyAxisAngle(UP, MAN_YAW);
    const L1 = W(0.2, -1, 0.04), L2 = W(0.12, -1, 0.12), R1d = W(-0.2, -1, 0.12), R2d = W(-0.1, -0.8, 0.55), R1a = W(-0.45, -0.02, 1), R2a = W(-0.4, 0.02, 1);
    const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    let posed = -1;
    const pose = (k: number) => {   // 0: gun held low at his side, 1: arm up, aiming
      if (Math.abs(k - posed) < 1e-3) return; posed = k;
      rest.forEach((q, b) => b.quaternion.copy(q)); man.updateMatrixWorld(true);
      aim(B.la, B.lf, L1); aim(B.lf, B.lh, L2);
      aim(B.ra, B.rf, t1.copy(R1d).lerp(R1a, k).normalize()); aim(B.rf, B.rh, t2.copy(R2d).lerp(R2a, k).normalize());
    };
    // the pistol, set in his right hand in the aiming pose (barrel along the forearm), then carried by the hand bone
    let gun: THREE.Object3D | null = null;
    if (gunM) {
      prep(gunM); gunM.updateMatrixWorld(true);
      const gs = boxOf(gunM).getSize(new THREE.Vector3()); gunM.scale.multiplyScalar(0.2 / Math.max(gs.x, gs.y, gs.z)); gunM.updateMatrixWorld(true);
      gunM.position.sub(boxOf(gunM).getCenter(new THREE.Vector3()));
      gun = new THREE.Group(); gun.add(gunM);
      pose(1); const H = B.rh.getWorldPosition(new THREE.Vector3()), F = H.clone().sub(B.rf.getWorldPosition(new THREE.Vector3())).normalize();
      gun.position.copy(H).addScaledVector(F, 0.06).add(new THREE.Vector3(0, 0.035, 0));
      s.add(gun); gun.lookAt(gun.position.clone().sub(F)); gun.updateMatrixWorld(true); B.rh.attach(gun);
    }
    pose(0);
    // the camera: a dome under a short arm on a slim post at the yard's edge, looking at him
    const DOME = new THREE.Vector3(-1.7, 3.0, 4.3);
    const toMan = new THREE.Vector3(-DOME.x, 0, -DOME.z).normalize();
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.6 });
    const postAt = DOME.clone().addScaledVector(toMan, -0.42);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.14, 0.1), metal); post.position.set(postAt.x, 1.57, postAt.z); post.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.46), metal); arm.position.copy(DOME).addScaledVector(toMan, -0.2).setY(3.06);
    arm.lookAt(arm.position.clone().add(toMan)); s.add(post, arm);
    const dome = fit(prep(domeM), 0.14); dome.position.set(DOME.x, 3.035 - 0.14, DOME.z); dome.rotation.y = Math.atan2(toMan.x, toMan.z) + DOME_YAW; s.add(dome);
    const LENS = new THREE.Vector3(DOME.x, 2.95, DOME.z).addScaledVector(toMan, 0.06);
    // light: a warm porch light behind him (rim + long shadow toward the camera), a cool fill from the street side
    const key = new THREE.DirectionalLight(0xffc68a, M.key ?? 2.4); key.position.set(-3, 5, -4); key.castShadow = !mobile; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, far: 20 }); s.add(key);
    const fill = new THREE.DirectionalLight(0xcfd8ff, 1.7); fill.position.set(3, 3.5, 7); s.add(fill);
    s.add(new THREE.HemisphereLight(0xb8c4ff, 0x2a1c12, 0.35));
    ground(s, 30, 0.5, new THREE.Vector3(0, 0, 0), 0.7);
    backdrop(s, plaza, cityEnv, { height: 3.2, radius: 55, dim: M.dim ?? 0.55, rot: aimPano(new THREE.Vector3(3.4, 1.6, 7.6), new THREE.Vector3(-0.35, 1.65, 1.0), 2), envI: M.envI ?? 1 });
    const CUT = 0.46;
    const pre = shots([[0, [3.4, 1.6, 7.6], [-0.35, 1.65, 1.0]], [0.55, DOME.clone().add(new THREE.Vector3(1.0, -0.35, 1.2)).toArray(), DOME.toArray()],
      [1, LENS.clone().addScaledVector(toMan, 0.3).add(new THREE.Vector3(0, -0.02, 0)).toArray(), LENS.toArray()]]);
    const pov = shots([[0, LENS.clone().addScaledVector(toMan, 0.02).toArray(), [0, 1.15, 0]], [1, LENS.clone().addScaledVector(toMan, 1.1).add(new THREE.Vector3(0, -0.2, 0)).toArray(), [0, 1.2, 0]]]);
    // ---- what the AI sees: corner brackets + labels, drawn in the camera's own space over the CCTV look
    const ov = new THREE.Group(); ov.visible = false; ovScene.add(ov);
    const bracket = (c: THREE.ColorRepresentation) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48), 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, toneMapped: false })); l.frustumCulled = false; ov.add(l); return l; };
    const setBox = (l: THREE.LineSegments, x0: number, y0: number, x1: number, y1: number) => {
      const e = Math.min(x1 - x0, y1 - y0) * 0.28, a = l.geometry.attributes.position as THREE.BufferAttribute;
      const P = [x0, y1, x0 + e, y1, x0, y1, x0, y1 - e, x1, y1, x1 - e, y1, x1, y1, x1, y1 - e, x0, y0, x0 + e, y0, x0, y0, x0, y0 + e, x1, y0, x1 - e, y0, x1, y0, x1, y0 + e];
      for (let i = 0; i < 16; i++) a.setXYZ(i, P[i * 2], P[i * 2 + 1], -1); a.needsUpdate = true;
    };
    const MONO = '700 44px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const label = (text: string, bg: string, fg: string) => {
      const c = document.createElement('canvas'), g = c.getContext('2d')!; g.font = MONO; const w = Math.ceil(g.measureText(text).width) + 32;
      c.width = w; c.height = 64; g.font = MONO; g.fillStyle = bg; g.fillRect(0, 0, w, 64); g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(text, 16, 34);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w / 64, 1), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthTest: false, toneMapped: false }));
      m.frustumCulled = false; m.userData.w = w / 64; ov.add(m); return m;
    };
    const GREEN = '#39ff6a', RED = '#ff3355';
    const bxP = bracket(GREEN), bxG = bracket(RED);
    const lbP = label('PERSON 0.94', GREEN, '#03140a'), lbG = label('PISTOL 0.88', RED, '#ffffff');
    const lbA = label('⚠ WEAPON DETECTED', RED, '#ffffff'), lbT = label('CAM 01  FRONT YARD  2025-10-14 23:41:07', 'rgba(0,0,0,0.45)', '#e8ebf0'), lbR = label('● REC', 'rgba(0,0,0,0.45)', RED);
    // a screen-space rectangle (NDC) around the man's limbs, or around the gun's box
    const pts = [B.head, B.lh, B.rh, B.lt, B.rt, B.la, B.ra, B.hips], gb = new THREE.Box3(), cn = new THREE.Vector3();
    const rectOf = (cam: THREE.Camera, which: 'man' | 'gun') => {
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
      const add = (p: THREE.Vector3) => { p.project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); };
      if (which === 'man') pts.forEach((b) => add(b.getWorldPosition(cn)));
      else if (gun) { gb.setFromObject(gun); for (let i = 0; i < 8; i++) add(cn.set(i & 1 ? gb.max.x : gb.min.x, i & 2 ? gb.max.y : gb.min.y, i & 4 ? gb.max.z : gb.min.z)); }
      const px = (x1 - x0) * (which === 'man' ? 0.18 : 0.35), py = (y1 - y0) * (which === 'man' ? 0.06 : 0.35);
      return [x0 - px, y0 - py, x1 + px, y1 + py * (which === 'man' ? 1.6 : 1)];
    };
    // a still for the alert screen: his aiming pose through the camera, CCTV-toned, boxes drawn in
    try {
      pose(1); s.updateMatrixWorld(true);
      const W2 = 640, H2 = 360, sc = new THREE.PerspectiveCamera(40, W2 / H2, 0.05, 200), p0 = pov(0.55);
      sc.position.copy(p0.pos); sc.lookAt(p0.look); sc.updateMatrixWorld();
      const rt = new THREE.WebGLRenderTarget(W2, H2, { type: THREE.FloatType });
      renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(rt); renderer.render(s, sc);
      const px = new Float32Array(W2 * H2 * 4); renderer.readRenderTargetPixels(rt, 0, 0, W2, H2, px); renderer.setRenderTarget(null); rt.dispose();
      const c = document.createElement('canvas'); c.width = W2; c.height = H2; const g = c.getContext('2d')!, img = g.createImageData(W2, H2), ex = (M.exp ?? 0.85) * 1.9;
      const enc = (x: number) => { x *= ex; x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); x = Math.min(1, Math.max(0, x)); return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055); };
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const i = ((H2 - 1 - y) * W2 + x) * 4, o = (y * W2 + x) * 4;
        const r = enc(px[i]), gg = enc(px[i + 1]), b = enc(px[i + 2]), l = 0.299 * r + 0.587 * gg + 0.114 * b;
        img.data[o] = r * 0.3 + l * 0.7 * 0.92; img.data[o + 1] = gg * 0.3 + l * 0.7; img.data[o + 2] = b * 0.3 + l * 0.7 * 0.95; img.data[o + 3] = 255; }
      g.putImageData(img, 0, 0);
      const toPx = (r: number[]) => [((r[0] + 1) / 2) * W2, ((1 - r[3]) / 2) * H2, ((r[2] - r[0]) / 2) * W2, ((r[3] - r[1]) / 2) * H2];
      const drawBox = (r: number[], col: string, text: string, fg: string) => { const [x, y, w, h] = toPx(r); g.strokeStyle = col; g.lineWidth = 3; g.strokeRect(x, y, w, h);
        g.font = '700 18px ui-monospace, Menlo, Consolas, monospace'; const tw = g.measureText(text).width + 12; g.fillStyle = col; g.fillRect(x - 1.5, y - 26, tw, 26); g.fillStyle = fg; g.fillText(text, x + 5, y - 7); };
      drawBox(rectOf(sc, 'man'), GREEN, 'PERSON 0.94', '#03140a'); if (gun) drawBox(rectOf(sc, 'gun'), RED, 'PISTOL 0.88', '#fff');
      g.font = '600 15px ui-monospace, Menlo, Consolas, monospace'; g.fillStyle = '#e8ebf0'; g.fillText('CAM 01  2025-10-14 23:41:07', 12, 22);
      snap = c;
    } catch { snap = null; }
    pose(0);
    SETS.push({
      scene: s, exp: M.exp ?? 0.85, ready: true, cut: CUT, pkScale: 0.5,
      cam: (u) => (u < CUT ? pre(u / CUT) : pov((u - CUT) / (1 - CUT))),
      path: new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.3, 0.2), new THREE.Vector3(0.6, 2.2, 2.2), LENS.clone()]),
      go: [0.2, 0.42], tagWin: [0.1, CUT - 0.08],
      tick: (_dt, t, u) => {
        const on = u >= CUT; ov.visible = on;
        if (!on) { pose(0); return; }
        ovPass.enabled = true; film.uniforms.cctv.value = 1;
        const uu = (u - CUT) / (1 - CUT), k = smooth((uu - 0.3) / 0.22); pose(k);
        camera.updateMatrixWorld(); ov.position.copy(camera.position); ov.quaternion.copy(camera.quaternion);
        const tH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tW = tH * camera.aspect, LS = tH * 0.075;
        const place = (m: THREE.Mesh, nx: number, ny: number, ax = 0, ay = 0) => { m.scale.setScalar(LS); m.position.set(nx * tW + (0.5 - ax) * m.userData.w * LS, ny * tH + (0.5 - ay) * LS, -1); };
        const showP = uu > 0.1, showG = k > 0.85 && !!gun;
        bxP.visible = lbP.visible = showP; bxG.visible = lbG.visible = lbA.visible = showG;
        if (showP) { const r = rectOf(camera, 'man'); setBox(bxP, r[0] * tW, r[1] * tH, r[2] * tW, r[3] * tH); place(lbP, r[0], r[3]); }
        if (showG) { const r = rectOf(camera, 'gun'); setBox(bxG, r[0] * tW, r[1] * tH, r[2] * tW, r[3] * tH); place(lbG, r[0], r[3]); place(lbA, 0, 0.78, 0.5, 0); lbA.visible = reduce || (t % 0.8) < 0.55; }
        place(lbT, -0.94, 0.86, 0, 0); place(lbR, 0.94, 0.86, 1, 0); lbR.visible = (t % 1) < 0.6;
      },
      anchors: [LENS.clone().add(new THREE.Vector3(0, 0.02, 0))], kind: 'camera',
    });
  }

  // ================= ESTATE (LKM): a hand-marked tree-grid sheet under a lamp burns away, and every cell grows
  // into its tree in a wave from one corner. Then a drone view of the estate, plot markers and hover cards.
  // One scene shared by three steps (survey → plot → estate), run without dips between them.
  if (cfg.estate && treeM.cocoa) {
    const E = cfg.estate, s = new THREE.Scene();
    s.background = new THREE.Color(0x04060b); s.fog = new THREE.FogExp2(0x060a14, 0.0105);
    s.environment = cityEnv; s.environmentIntensity = 0;
    const CELL = 3, ROADW = 6, GAP = 6, EDGE = 3;
    // ---- layout: the first half of the plots north of the road, the rest south, left to right
    const half = Math.ceil(E.plots.length / 2);
    const dims = E.plots.map((p) => ({ w: Math.max(...p.grid.map((r) => r.length)) * CELL, d: p.grid.length * CELL }));
    const rowW = (a: number, b: number) => dims.slice(a, b).reduce((t, x) => t + x.w, 0) + GAP * Math.max(0, b - a - 1);
    const plots = E.plots.map((p, i) => {
      const north = i < half, a = north ? 0 : half, b = north ? half : E.plots.length;
      let x0 = -rowW(a, b) / 2; for (let k = a; k < i; k++) x0 += dims[k].w + GAP;
      const z0 = north ? -(ROADW / 2 + EDGE) - dims[i].d : ROADW / 2 + EDGE;
      return { id: p.id, grid: p.grid, x0, z0, w: dims[i].w, d: dims[i].d };
    });
    const minX = Math.min(...plots.map((p) => p.x0)) - 6, maxX = Math.max(...plots.map((p) => p.x0 + p.w)) + 6;
    const minZ = Math.min(...plots.map((p) => p.z0)) - 6, maxZ = Math.max(...plots.map((p) => p.z0 + p.d)) + 6;
    const PW = maxX - minX, PH = maxZ - minZ, DIAG = Math.hypot(PW, PH);
    const waveAt = (x: number, z: number) => Math.hypot(x - minX, z - minZ) / DIAG;   // 0 at the sheet's top-left corner, 1 at the far one

    // ---- ground: dark soil with leaf litter; the road: packed laterite with tyre tracks
    const tex = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, rep = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t; };
    const soil = tex(512, 512, (g) => { g.fillStyle = '#2b2119'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 7000; i++) { const l = Math.random(); g.fillStyle = l < 0.5 ? `rgba(${60 + l * 60},${40 + l * 40},${22},0.5)` : `rgba(${20},${16},${12},0.5)`; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 4, 1 + Math.random() * 2, Math.random() * 3, 0, 7); g.fill(); } }, 60);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: soil, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
    const roadT = tex(1024, 64, (g) => { g.fillStyle = '#5a3a26'; g.fillRect(0, 0, 1024, 64);
      for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${30 + Math.random() * 60},${20 + Math.random() * 30},${14},0.45)`; g.fillRect(Math.random() * 1024, Math.random() * 64, 2, 2); }
      g.fillStyle = 'rgba(25,16,10,0.45)'; g.fillRect(0, 14, 1024, 8); g.fillRect(0, 42, 1024, 8); });
    roadT.repeat.set(6, 1);
    const roadL = 400, road = new THREE.Mesh(new THREE.PlaneGeometry(roadL, ROADW), new THREE.MeshStandardMaterial({ map: roadT, roughness: 0.95 }));
    road.rotation.x = -Math.PI / 2; road.position.y = 0.02; road.receiveShadow = true; s.add(road);
    // the racing line down the middle of the road: a bright core and a soft halo, flowing pink → orange
    const lineMat = (wid: number, a: number) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      uniforms: { t: { value: 0 }, on: { value: 0 }, a: { value: a }, c1: { value: C.pink.clone() }, c2: { value: new THREE.Color('#ff6a00') } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float t, on, a; uniform vec3 c1, c2; varying vec2 vUv; varying vec3 vW;
        void main(){ float across = 1. - abs(vUv.y - .5) * 2.; float k = fract(vW.x * .02 - t * .35);
          float flow = .55 + .45 * smoothstep(.0, .5, k) * smoothstep(1., .5, k); float fade = 1. - smoothstep(60., 150., abs(vW.x));
          gl_FragColor = vec4(mix(c1, c2, fract(vW.x * .006 + .5)) * pow(across, ${wid > 1 ? '2.5' : '1.2'}) * flow * fade * on * a, 1.); }` });
    const core = lineMat(0.3, 2.2), glowL = lineMat(2.4, 0.5);
    const lineObjs = ([[core, 0.3], [glowL, 2.4]] as [THREE.ShaderMaterial, number][]).map(([m, wd]) => { const l = new THREE.Mesh(new THREE.PlaneGeometry(roadL, wd), m); l.rotation.x = -Math.PI / 2; l.position.y = 0.04; s.add(l); return l; });

    // ---- the trees: one InstancedMesh per part of each model, laid out from the grids
    type Kind = 'x' | 'c' | 's' | 'm' | 'o';
    const spots: Record<Kind, { x: number; z: number; yaw: number; k: number; w: number; plot: number }[]> = { x: [], c: [], s: [], m: [], o: [] };
    let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    plots.forEach((p, pi) => p.grid.forEach((row, r) => [...row].forEach((ch, c) => {
      const k = (ch.toLowerCase() as Kind); if (!(k in spots)) return;
      const x = p.x0 + (c + 0.5) * CELL + (rnd() - 0.5) * 0.5, z = p.z0 + (r + 0.5) * CELL + (rnd() - 0.5) * 0.5;
      spots[k].push({ x, z, yaw: rnd() * Math.PI * 2, k: 0.85 + rnd() * 0.3, w: waveAt(x, z) * 0.85 + 0.075, plot: pi });
    })));
    const HEIGHT: Record<Kind, number> = { x: 4.2, c: 11, s: 1.4, m: 0, o: 0 };
    // one group per plot and kind, sorted by when the burn reaches each tree: the grown trees are always a prefix,
    // so each group draws only `n` instances (none on the paper step), and plots off screen are culled whole
    type Spot = (typeof spots)['x'][number];
    const mp = new THREE.Vector3();
    const groups: { kind: Kind; list: Spot[]; parts: THREE.InstancedMesh[]; g: Float32Array; n: number }[] = [];
    const sphereOf = (list: Spot[], r: number) => { const c = new THREE.Vector3(); list.forEach((p) => c.add(mp.set(p.x, 0, p.z))); c.divideScalar(list.length);
      let m = 0; list.forEach((p) => (m = Math.max(m, Math.hypot(p.x - c.x, p.z - c.z)))); c.y = r * 0.5; return new THREE.Sphere(c, m + r * 1.3); };
    const perPlot = (kind: Kind) => plots.map((_, pi) => spots[kind].filter((p) => p.plot === pi).sort((a, b) => a.w - b.w)).filter((l) => l.length);
    const addGroups = (kind: Kind, src: { geo: THREE.BufferGeometry; mat: THREE.Material }[], r: number, shadow: boolean, y = 0) => {
      for (const list of perPlot(kind)) {
        const sphere = sphereOf(list, r);
        const parts = src.map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, list.length); im.castShadow = shadow; im.receiveShadow = true;
          im.boundingSphere = sphere; im.count = 0; im.visible = false; im.position.y = y; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); s.add(im); return im; });
        groups.push({ kind, list, parts, g: new Float32Array(list.length).fill(-1), n: 0 });
      }
    };
    const instance = (kind: Kind, src: THREE.Object3D, fitBy: 'h' | 'w', size: number) => {
      if (!spots[kind].length) return;
      src.updateMatrixWorld(true);
      const b = boxOf(src), sz = b.getSize(new THREE.Vector3()), k = size / (fitBy === 'h' ? sz.y : Math.max(sz.x, sz.z));
      const root = new THREE.Group(); root.add(src); src.scale.multiplyScalar(k); src.updateMatrixWorld(true);
      const b2 = boxOf(src), c = b2.getCenter(new THREE.Vector3()); src.position.x -= c.x; src.position.z -= c.z; src.position.y -= b2.min.y; root.updateMatrixWorld(true);
      const b3 = boxOf(src), r = Math.max(b3.max.y, (b3.max.x - b3.min.x) / 2, (b3.max.z - b3.min.z) / 2) * 1.2;   // 1.2: the overshoot as a tree pops up
      const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []; let masks = 0;
      src.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.alphaTest > 0) { masks++; if (mobile && masks % 2 === 0) return; mat.side = THREE.DoubleSide; }   // phones: half the leaf layers
        parts.push({ geo: floatGeo(m), mat }); });
      addGroups(kind, parts, r, true);
    };
    instance('x', treeM.cocoa, 'h', HEIGHT.x);
    if (treeM.coconut) instance('c', treeM.coconut, 'h', HEIGHT.c);
    if (treeM.sapling) instance('s', treeM.sapling, 'h', HEIGHT.s);
    if (treeM.stump) instance('m', treeM.stump, 'w', 1.9);
    // empty cells: a small dark puddle that catches the moon
    if (spots.o.length) addGroups('o', [{ geo: new THREE.CircleGeometry(0.75, 20).rotateX(-Math.PI / 2), mat: new THREE.MeshStandardMaterial({ color: 0x080b12, roughness: 0.06, metalness: 1, envMapIntensity: 2.2 }) }], 1.2, false, 0.03);
    const mt = new THREE.Matrix4(), mq = new THREE.Quaternion(), ms = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    const backOut = (x: number) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
    let grown = -1, shadowDirty = false, shadowAt = 0;
    const grow = (dis: number) => {   // dis: how far the burn front has run (0 → 1.1); each tree pops up as it passes
      const now = performance.now();
      // shadows of a growing forest: re-rendered at most ~4×/s, and once more when it settles
      if (shadowDirty && (now - shadowAt > 250 || Math.abs(dis - grown) < 1e-4)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; shadowAt = now; }
      if (Math.abs(dis - grown) < 1e-4) return; grown = dis;
      for (const G of groups) {
        let n = 0, lo = -1, hi = -1;
        for (let i = 0; i < G.list.length; i++) {
          const sp = G.list[i], g = Math.min(1, Math.max(0, (dis - sp.w) / 0.07));
          if (g <= 0) break;   // sorted: nothing after this has grown either
          n = i + 1; if (g === G.g[i]) continue; G.g[i] = g; if (lo < 0) lo = i; hi = i;
          const sc = backOut(g) * sp.k;
          mp.set(sp.x, G.kind === 'o' ? 0 : (g - 1) * 0.6, sp.z); mq.setFromAxisAngle(UP, sp.yaw);
          ms.set(G.kind === 'o' ? sc * (0.8 + (i % 3) * 0.25) : sc, sc, sc); mt.compose(mp, mq, ms);
          for (const im of G.parts) im.setMatrixAt(i, mt);
        }
        for (let i = n; i < G.list.length && G.g[i] !== -1; i++) G.g[i] = -1;   // scrolled back: these regrow from scratch
        if (lo >= 0) for (const im of G.parts) { const a = im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(lo * 16, (hi - lo + 1) * 16); a.needsUpdate = true; }
        if (n !== G.n || lo >= 0) shadowDirty = shadowDirty || G.kind !== 'o';
        if (n !== G.n) { G.n = n; for (const im of G.parts) { im.count = n; im.visible = n > 0; } }
      }
    };

    // ---- the sheet: the whole estate drawn as tree grids on paper, which burns away from one corner
    const PX = 2048, PY = Math.round(PX * (PH / PW)), pc = document.createElement('canvas'); pc.width = PX; pc.height = PY;
    { const g = pc.getContext('2d')!, sx = PX / PW, X = (x: number) => (x - minX) * sx, Z = (z: number) => (z - minZ) * sx;
      g.fillStyle = '#e6dcc4'; g.fillRect(0, 0, PX, PY);
      for (let i = 0; i < 26000; i++) { const l = 190 + Math.random() * 50; g.fillStyle = `rgba(${l},${l - 10},${l - 30},0.25)`; g.fillRect(Math.random() * PX, Math.random() * PY, 1 + Math.random() * 3, 1); }
      const vg = g.createRadialGradient(PX / 2, PY / 2, PY * 0.3, PX / 2, PY / 2, PX * 0.7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(70,50,20,0.35)'); g.fillStyle = vg; g.fillRect(0, 0, PX, PY);
      g.strokeStyle = 'rgba(120,100,70,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(PX / 2, 0); g.lineTo(PX / 2, PY); g.moveTo(0, PY / 2); g.lineTo(PX, PY / 2); g.stroke();   // fold lines
      g.strokeStyle = 'rgba(120,80,40,0.18)'; g.lineWidth = 9; g.beginPath(); g.arc(PX * 0.82, PY * 0.2, 60, 0.3, 5.6); g.stroke();   // a mug ring
      g.fillStyle = '#2a3550'; g.font = `700 ${Math.round(sx * 1.6)}px ui-monospace, Menlo, Consolas, monospace`;
      g.fillText('TREE GRID SURVEY · BANCI POKOK', X(minX + 4), Z(minZ + 3.2));
      g.font = `400 ${Math.round(sx * 1.1)}px ui-monospace, Menlo, Consolas, monospace`; g.fillText('x cocoa   c coconut   s sapling   m dead   o empty', X(maxX - 52), Z(minZ + 3.2));
      // the road, in pencil
      g.strokeStyle = 'rgba(60,60,70,0.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, Z(-ROADW / 2)); g.lineTo(PX, Z(-ROADW / 2)); g.moveTo(0, Z(ROADW / 2)); g.lineTo(PX, Z(ROADW / 2)); g.stroke();
      g.fillStyle = 'rgba(50,50,60,0.7)'; g.font = `italic 600 ${Math.round(sx * 1.6)}px "Segoe Print", "Comic Sans MS", cursive`; g.fillText(E.road.toUpperCase(), X(-14), Z(0.6));
      plots.forEach((p) => {
        g.fillStyle = '#2a3550'; g.font = `700 ${Math.round(sx * 1.5)}px ui-monospace, Menlo, Consolas, monospace`; g.fillText('PETAK ' + p.id, X(p.x0), Z(p.z0 - 0.9));
        g.strokeStyle = 'rgba(70,110,170,0.55)'; g.lineWidth = 1.5;
        for (let c = 0; c <= p.w / CELL; c++) { g.beginPath(); g.moveTo(X(p.x0 + c * CELL), Z(p.z0)); g.lineTo(X(p.x0 + c * CELL), Z(p.z0 + p.d)); g.stroke(); }
        for (let r = 0; r <= p.d / CELL; r++) { g.beginPath(); g.moveTo(X(p.x0), Z(p.z0 + r * CELL)); g.lineTo(X(p.x0 + p.w), Z(p.z0 + r * CELL)); g.stroke(); }
        g.fillStyle = '#1d3a8a'; g.textAlign = 'center'; g.textBaseline = 'middle';
        p.grid.forEach((row, r) => [...row].forEach((ch, c) => { g.save(); g.translate(X(p.x0 + (c + 0.5) * CELL) + (rnd() - 0.5) * 5, Z(p.z0 + (r + 0.5) * CELL) + (rnd() - 0.5) * 5); g.rotate((rnd() - 0.5) * 0.35);
          g.font = `italic 600 ${Math.round(sx * (1.7 + rnd() * 0.5))}px "Segoe Print", "Comic Sans MS", cursive`; g.fillText(ch, 0, 0); g.restore(); }));
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      }); }
    const ptex = new THREE.CanvasTexture(pc); ptex.colorSpace = THREE.SRGBColorSpace; ptex.anisotropy = 8;
    const paperMat = new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.92 });
    const dis = { value: 0 };
    paperMat.onBeforeCompile = (sh) => {
      sh.uniforms.uDis = dis; sh.uniforms.uSize = { value: new THREE.Vector2(PW, PH) };
      sh.fragmentShader = 'uniform float uDis; uniform vec2 uSize;\nfloat ph(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nfloat pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }\n'
        + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          float dd = length((vMapUv - vec2(0., 1.)) * uSize) / length(uSize);
          float tt = dd * .85 + (pn(vMapUv * uSize * .35) * .7 + pn(vMapUv * uSize * 1.4) * .3) * .15;
          if (tt < uDis) discard;
          float burn = 1. - smoothstep(0., .028, tt - uDis);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08, .05, .03), smoothstep(.06, 0., tt - uDis) * step(.001, uDis));`)
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n          gl_FragColor.rgb += burn * step(.001, uDis) * vec3(3.2, 1.1, .25);');
    };
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), paperMat); paper.rotation.x = -Math.PI / 2; paper.position.set((minX + maxX) / 2, 0.06, (minZ + maxZ) / 2); paper.receiveShadow = true; s.add(paper);

    // ---- light: a warm desk lamp over the first plot for the sheet; moonlight takes over as it burns
    const P0 = plots[0], P0c = new THREE.Vector3(P0.x0 + P0.w / 2, 0, P0.z0 + P0.d / 2);
    const lamp = new THREE.SpotLight(0xffd29a, 0, 90, 0.5, 0.8, 1.1); lamp.position.set(P0c.x + 6, 34, P0c.z + 10); lamp.target.position.copy(P0c); s.add(lamp, lamp.target);
    const moon = new THREE.DirectionalLight(0xa9c0ff, 0); moon.position.set(-60, 90, 40); moon.castShadow = !mobile; moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 }); moon.shadow.bias = -0.0005; s.add(moon);
    const hemi = new THREE.HemisphereLight(0x5a70a8, 0x0b0806, 0); s.add(hemi);
    // dust drifting through the lamp's beam
    const ND = mobile ? 160 : 360, dpos = new Float32Array(ND * 3), dseed = new Float32Array(ND);
    for (let i = 0; i < ND; i++) { dpos.set([P0c.x + (Math.random() - 0.5) * 30, 2 + Math.random() * 22, P0c.z + (Math.random() - 0.5) * 30], i * 3); dseed[i] = Math.random() * 100; }
    const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dgeo.setAttribute('seed', new THREE.BufferAttribute(dseed, 1));
    const dustMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: { value: 0 }, a: { value: 1 } },
      vertexShader: 'attribute float seed; uniform float t; varying float vA; void main(){ vec3 p = position + vec3(sin(t * .13 + seed) * 1.6, sin(t * .09 + seed * 1.7) * 1.2, cos(t * .11 + seed) * 1.6); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = (60. / -mv.z) * (1. + fract(seed) ); vA = .35 + .65 * fract(seed * 3.1); }',
      fragmentShader: 'uniform float a; varying float vA; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .82, .55) * smoothstep(.5, 0., r) * vA * a, 1.); }' });
    const dust = new THREE.Points(dgeo, dustMat); dust.frustumCulled = false; s.add(dust);

    // ---- plot outlines + Forza-style event markers (a beam, a floating diamond, a pulsing ring)
    const outlines: THREE.LineBasicMaterial[] = [], outlineObjs: THREE.LineLoop[] = [], markers: { dia: THREE.Mesh; ring: THREE.Mesh; beam: THREE.MeshBasicMaterial; beamMesh: THREE.Mesh; top: THREE.Vector3 }[] = [];
    plots.forEach((p) => {
      const om = new THREE.LineBasicMaterial({ color: opts.colors.sensors, transparent: true, opacity: 0, toneMapped: false, fog: false }); outlines.push(om);
      const y = 0.08, pts = [new THREE.Vector3(p.x0, y, p.z0), new THREE.Vector3(p.x0 + p.w, y, p.z0), new THREE.Vector3(p.x0 + p.w, y, p.z0 + p.d), new THREE.Vector3(p.x0, y, p.z0 + p.d)];
      const ol = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), om); outlineObjs.push(ol); s.add(ol);
      const cx = p.x0 + p.w / 2, cz = p.z0 + p.d / 2, H = 15;
      const bm = new THREE.MeshBasicMaterial({ color: C.pink, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, H, 8, 1, true), bm); beam.position.set(cx, H / 2, cz); s.add(beam);
      const dia = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), new THREE.MeshBasicMaterial({ color: C.pink, transparent: true, opacity: 0, toneMapped: false, fog: false })); dia.scale.set(1, 1.5, 1); dia.position.set(cx, H + 1.4, cz); s.add(dia);
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.pink, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); ring.position.set(cx, 0.1, cz); s.add(ring);
      markers.push({ dia, ring, beam: bm, beamMesh: beam, top: new THREE.Vector3(cx, H + 3.2, cz) });
    });
    let hover = -1;
    const ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
    const pick = (nx: number, ny: number) => { ray.setFromCamera(new THREE.Vector2(nx, ny), camera); if (!ray.ray.intersectPlane(floor, hit)) return -1;
      return plots.findIndex((p) => hit.x >= p.x0 - 2 && hit.x <= p.x0 + p.w + 2 && hit.z >= p.z0 - 2 && hit.z <= p.z0 + p.d + 2); };

    // ---- the three steps share the scene; each sets the burn, the light and what's showing for its own stretch
    const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
    const look = (sh: (u: number) => { pos: THREE.Vector3; look: THREE.Vector3 }) => (u: number) => (reduce ? finalShot(1) : sh(u));
    const P0far = new THREE.Vector3(minX + 6, 0, minZ + 6);
    const surveyCam = shots([[0, [P0c.x + 12, 42, P0c.z + 32], [P0c.x, 0, P0c.z - 1]], [1, [P0c.x + 6, 30, P0c.z + 20], [P0c.x - 1, 0, P0c.z - 1]]]);
    const plotCam = shots([[0, [P0c.x + 6, 30, P0c.z + 20], [P0c.x - 1, 0, P0c.z - 1]], [0.45, [P0far.x + 22, 14, P0far.z + 28], [P0far.x + 6, 2, P0far.z + 6]], [1, [P0c.x + 16, 16, P0c.z + 30], [P0c.x + 2, 2, P0c.z]]]);
    const finalShot = shots([[0, [P0c.x + 16, 16, P0c.z + 30], [P0c.x + 2, 2, P0c.z]], [0.55, [34, 62, 70], [0, 0, 2]], [1, [38, 70, 76], [0, 0, 0]]]);
    const state = (burn: number, light: number, show: number, t: number) => {   // light: 0 = lamp only, 1 = moonlight; show: estate markers + racing line
      grow(reduce ? 1.1 : burn); dis.value = reduce ? 1.2 : burn; paper.visible = !reduce && burn < 1.08;
      const L = reduce ? 1 : light;
      lamp.intensity = (1 - L) * 1100; moon.intensity = L * 3.6; hemi.intensity = 0.03 + L * 1.1; s.environmentIntensity = L * 0.9;
      dustMat.uniforms.t.value = t; dustMat.uniforms.a.value = (1 - L) * 1.0; dust.visible = L < 0.98;
      const sh = reduce ? 1 : show;
      core.uniforms.t.value = glowL.uniforms.t.value = t; core.uniforms.on.value = glowL.uniforms.on.value = Math.max(L * 0.5, sh); lineObjs.forEach((l) => (l.visible = core.uniforms.on.value > 0.002));
      markers.forEach((m, i) => { const on = smooth((sh - i * 0.08) * 1.6), hot = i === hover;
        m.dia.visible = m.ring.visible = m.beamMesh.visible = on > 0.002;
        (m.dia.material as THREE.MeshBasicMaterial).opacity = on; m.beam.opacity = on * 0.55; (m.ring.material as THREE.MeshBasicMaterial).opacity = on * (0.4 + 0.4 * Math.sin(t * 3 + i));
        const col = hot ? C.amber : C.pink; (m.dia.material as THREE.MeshBasicMaterial).color.copy(col); m.beam.color.copy(col); (m.ring.material as THREE.MeshBasicMaterial).color.copy(col);
        m.dia.rotation.y = t * 0.8 + i; m.dia.position.y = 16.4 + Math.sin(t * 1.6 + i) * 0.35; m.ring.scale.setScalar(1 + (reduce ? 0 : 0.15 * Math.sin(t * 2 + i))); });
      outlineObjs.forEach((l) => (l.visible = sh > 0.002));
      outlines.forEach((o, i) => { o.opacity = smooth(sh * 1.4) * (i === hover ? 1 : 0.45); o.color.set(i === hover ? opts.colors.amber : opts.colors.sensors); });
    };
    const noPath = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -50, 0), new THREE.Vector3(0, -51, 0)]);
    const base = { scene: s, exp: 1.0, ready: true, path: noPath, go: [2, 3] as [number, number] };
    if (has('survey')) SETS.push({ ...base, cam: look(surveyCam), seamOut: true, tick: (_d, t) => state(0, 0, 0, t),
      anchors: [new THREE.Vector3(P0c.x, 0.2, P0c.z)], kind: 'survey', tagWin: [0.15, 0.85] });
    if (has('plot')) SETS.push({ ...base, cam: look(plotCam), seamIn: true, seamOut: true,
      tick: (_d, t, u) => state(smooth((u - 0.05) / 0.8) * 1.1, smooth((u - 0.1) / 0.7), 0, t),
      anchors: [], kind: 'plot', hudAt: new THREE.Vector3(P0far.x + 2, 4, P0far.z + 2), hudWin: [0.35, 0.9] });
    if (has('estate')) SETS.push({ ...base, exp: 1.3, cam: (u) => finalShot(reduce ? 1 : u), seamIn: true,
      tick: (_d, t, u) => state(1.1, 1, smooth((u - 0.35) / 0.25), t),
      anchors: [...markers.map((m) => m.top), new THREE.Vector3(maxX - 14, 0.6, 0)], kind: 'estate', tagWin: [0.45, 0.985],
      pick: (nx, ny, u) => (u > 0.45 || reduce ? pick(nx, ny) : -1), onHover: (i) => { hover = i; }, cardAt: (i) => markers[i]?.top ?? null });
  }

  // remaining scenes load in the background
  const gaming = cfg.desk === 'gaming';
  const rest = (async () => {
    const [towerM, monitorM, rackM, piM] = await Promise.all([has('network') && !venue ? model('models/cell_tower.glb') : Promise.resolve(null), has('dashboard') || has('desktop') ? model(gaming ? 'models/gaming_setup.glb' : 'models/monitor.glb').catch(() => null) : Promise.resolve(null), has('cloud') || has('server') ? model('models/server_rack.glb') : Promise.resolve(null), has('edge') ? model('models/rpi.glb') : Promise.resolve(null)]);

    // ================= NETWORK (backdrop, cell tower, low hero angle) =================
    if (has('network') && towerM) {
      const s = new THREE.Scene();
      // the supertall lands a few degrees right of the hero shot's view; the image seam stays behind the camera
      backdrop(s, plaza, cityEnv, { height: 22, radius: 260, dim: M.dim ?? 0.4, rot: aimPano(new THREE.Vector3(44, 2.5, 14), new THREE.Vector3(0, 13, 0), 9), envI: M.envI ?? 0.8 });
      const key = new THREE.DirectionalLight(0xffd9b0, (M.key ?? 1.4) * 0.86); key.position.set(20, 40, 12); key.castShadow = !mobile; key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, { left: -20, right: 20, top: 36, bottom: -4, far: 120 }); s.add(key);
      const tower = fit(prep(towerM), 30); s.add(tower);
      tower.position.x -= bandXZ(tower, 0.9, 1).x; tower.position.z -= bandXZ(tower, 0.9, 1).z;   // put the mast on the origin, like the reference
      const tTop = boxOf(tower).max.y;
      const mx = 0, mz = 0;
      ground(s, 120, 0.5, new THREE.Vector3(0, 0, 0), 7);
      const av = blinker(s, new THREE.Vector3(mx, tTop + 0.3, mz), C.red, 0.18, 0.6, 0, 3);
      const rings = Array.from({ length: 3 }, () => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.01, 8, 120), new THREE.MeshBasicMaterial({ color: C.network, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); r.rotation.x = Math.PI / 2; r.position.set(mx, tTop - 2.5, mz); s.add(r); return r; });
      const rn = wet ? rain(s, mobile ? 700 : 1600, 30, 22) : null;
      SETS.push({
        scene: s, exp: (M.exp ?? 0.5) * 0.84, ready: true,
        cam: shots([[0, [44, 2.5, 14], [0, 13, 0]], [0.4, [30, 3.5, 2], [0, 17, 0]], [0.75, [16, 14, -4], [0, tTop - 3, 0]], [1, [7, tTop - 1, 5], [0, tTop - 2, 0]]]),
        path: new THREE.CatmullRomCurve3([new THREE.Vector3(18, 2, 8), new THREE.Vector3(8, tTop * 0.5, 5), new THREE.Vector3(0.6, tTop - 2, 0.6), new THREE.Vector3(-4, tTop + 6, -6), new THREE.Vector3(-14, tTop + 22, -20)]),
        go: [0.18, 0.62],
        tick: (dt, t, u) => {
          if (rn && !reduce) rn(t, camera.position); av(t);
          const hit = u > 0.48 && u < 0.85;
          rings.forEach((r, i) => { const k = (t * 0.7 + i / 3) % 1; r.scale.setScalar(0.4 + k * 3.2); (r.material as THREE.MeshBasicMaterial).opacity = hit ? (1 - k) * 0.7 : 0; });
        },
        anchors: [new THREE.Vector3(mx, tTop * 0.72, mz)], kind: 'network',
      });
    }

    // ================= CLOUD (punch through a cloud layer, cut to a single server rack) =================
    if ((has('cloud') || has('server')) && rackM) {
      const CUT = has('cloud') ? 0.36 : 0; // where 3a cuts to 3b; a plain server step starts in the rack room
      // 3a: night sky with a cloud layer, built from soft noise sprites (only when there is a cloud step)
      const sky = new THREE.Scene();
      const decks: THREE.ShaderMaterial[] = [];
      if (CUT) {
      sky.background = new THREE.Color(0x060912);
      // a cloud deck from stacked fbm-noise sheets: gaps, soft edges, moonlit from above
      const deckMat = (seed: number, shade: number) => new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
        uniforms: { t: { value: 0 }, seed: { value: seed }, shade: { value: shade } },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec3 vW; uniform float t, seed, shade;
          float h(vec2 p){ p += seed * 17.3; return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          float fbm(vec2 p){ float v = 0., a = .5; for (int k = 0; k < 5; k++){ v += a * n(p); p *= 2.03; a *= .5; } return v; }
          void main(){
            vec2 p = vW.xz * .035 + vec2(t * .01, 0.);
            float d = fbm(p) * 1.15 - .18;
            float a = smoothstep(.42, .72, d);
            float fade = 1. - smoothstep(30., 70., length(vW.xz));
            vec3 c = mix(vec3(.10, .12, .18), vec3(.55, .6, .72), smoothstep(.45, .95, d)) * shade;
            gl_FragColor = vec4(c, a * fade * .92);
          }`,
      });
      [[18.5, 0.85, 1.3], [20, 1, 4.7], [21.6, 1.15, 8.1]].forEach(([y, shade, seed]) => {
        const m = deckMat(seed, shade); decks.push(m);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), m); pl.rotation.x = -Math.PI / 2; pl.position.y = y; sky.add(pl);
      });
      const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 900 }, (_, i) => (i % 3 === 1 ? 40 + Math.random() * 40 : (Math.random() - 0.5) * 300)), 3)), new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.4, sizeAttenuation: true, fog: false }));
      sky.add(stars);
      const moonL = new THREE.Mesh(new THREE.SphereGeometry(2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xdfe6ff })); moonL.position.set(-30, 60, -60); sky.add(moonL);
      }
      // 3b: one server rack (server_box.glb) alone in a dark room: a cold spotlight from above, a blue rim
      // behind it, a dark glossy floor. The reading flies in and plugs into its front.
      const dc = new THREE.Scene();
      dc.environment = null; dc.background = new THREE.Color(0x030305); dc.fog = new THREE.FogExp2(0x030305, 0.05);
      // the model's front faces +z; its door is baked swung open (to -x), so take the door off: hide the
      // glass and anything that sits outside the cabinet body
      { rackM.updateMatrixWorld(true);
        const parts: { m: THREE.Mesh; b: THREE.Box3 }[] = [];
        rackM.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) parts.push({ m, b: new THREE.Box3().setFromObject(m) }); });
        const body = parts.reduce((a2, p2) => (p2.b.getSize(v).y * p2.b.getSize(new THREE.Vector3()).z > a2.b.getSize(new THREE.Vector3()).y * a2.b.getSize(new THREE.Vector3()).z ? p2 : a2)).b;
        const w = body.max.x - body.min.x;
        parts.forEach(({ m, b }) => { if (/glass/i.test((m.material as THREE.Material).name) || b.min.x < body.min.x - w * 0.08 || b.max.x > body.max.x + w * 0.08) m.visible = false; }); }
      const rack = fit(prep(rackM, true), 2.1); dc.add(rack);
      // measure the cabinet body (the biggest part), not the open door, and centre the shot on it
      rack.updateMatrixWorld(true);
      let rb = new THREE.Box3(), best = 0;
      rack.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()); if (sz.y * sz.z > best) { best = sz.y * sz.z; rb = b; } });
      const shiftX = (rb.min.x + rb.max.x) / 2; rack.position.x -= shiftX; rb.translate(new THREE.Vector3(-shiftX, 0, 0));
      const RW = rb.max.x - rb.min.x, FZ = rb.max.z, CX = 0;
      const floorDc = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.35, metalness: 0.2 }));
      floorDc.rotation.x = -Math.PI / 2; floorDc.receiveShadow = true; dc.add(floorDc);
      const spot = new THREE.SpotLight(0xdfe8ff, 140, 10, 0.4, 0.7, 1.4); spot.position.set(CX + 0.4, 4.3, 1.9); spot.target.position.set(CX, 1, 0);
      spot.castShadow = !mobile; spot.shadow.mapSize.set(1024, 1024); dc.add(spot, spot.target);
      const rimL = new THREE.PointLight(0x5f86ff, 7, 5, 2); rimL.position.set(-1.1, 2.3, -1.3); dc.add(rimL);
      const rimR = new THREE.PointLight(0x5f86ff, 5, 5, 2); rimR.position.set(1.2, 1.2, -1.2); dc.add(rimR);
      dc.add(new THREE.HemisphereLight(0xb8c8ff, 0x050505, 0.12));
      const fillF = new THREE.PointLight(0xcfdcff, 1.6, 6, 2); fillF.position.set(CX + 2.2, 0.6, FZ + 2.4); dc.add(fillF);
      // status LEDs down the front, so they can flicker and ripple when the reading plugs in
      const NL = 84;
      const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.008, 0.004), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), NL);
      const ledPal = [new THREE.Color(0x39ff6a).multiplyScalar(1.6), new THREE.Color(0x39ff6a).multiplyScalar(1.6), new THREE.Color(0x7fd0ff).multiplyScalar(1.6), new THREE.Color(0xffffff).multiplyScalar(1.2)];
      const ledH = new Float32Array(NL), ledBase: THREE.Color[] = [];
      { const m = new THREE.Matrix4(); for (let k = 0; k < NL; k++) { const row = Math.floor(k / 2), col = k % 2; const y = 0.3 + (row / (NL / 2)) * 1.6;
          m.makeTranslation(rb.min.x + RW * (0.34 + col * 0.36), y, FZ - 0.12); /* on the server faces inside the cabinet; the left fifth is the open door */ leds.setMatrixAt(k, m); ledH[k] = y; const c = ledPal[(k * 7) % 4]; ledBase.push(c); leds.setColorAt(k, c); } }
      dc.add(leds);
      const dim = new THREE.Color(0x0a0a0a), hot = new THREE.Color(C.amber).multiplyScalar(2.2), tmpC = new THREE.Color();
      const amberL = new THREE.PointLight(C.amber, 0, 6); dc.add(amberL);
      const plugAt = new THREE.Vector3(rb.min.x + RW * 0.55, 1.25, FZ - 0.08);
      const plugPath = new THREE.CatmullRomCurve3([new THREE.Vector3(CX + 2.6, 2.4, 6), new THREE.Vector3(CX + 1.3, 1.7, 3.4), new THREE.Vector3(CX + 0.3, 1.3, FZ + 0.9), plugAt]);
      const dcCam = shots([[0, [CX + 2.7, 1.8, 6.4], [CX, 1.05, 0]], [0.5, [CX + 1.7, 1.5, 4.4], [CX, 1.1, 0]], [1, [CX + 1.15, 1.4, 3.2], [CX + 0.15, 1.15, 0]]]);
      const skyCam = shots([[0, [6, 4, 14], [1, 20, -6]], [0.65, [3, 15, 6], [1.2, 22, -4]], [1, [2, 25, 2], [1, 34, -8]]]);
      const set: Set = {
        scene: CUT ? sky : dc, exp: 0.9, ready: true, cut: CUT,
        cam: (u) => (u < CUT ? skyCam(u / CUT) : dcCam((u - CUT) / (1 - CUT))),
        path: new THREE.CatmullRomCurve3([new THREE.Vector3(2, 4, 4), new THREE.Vector3(2, 14, -2), new THREE.Vector3(1.5, 22, -6), new THREE.Vector3(1, 34, -12)]),
        go: CUT ? [0.04, CUT - 0.02] : [0, 0.01],
        tick: (dt, t, u, pp) => {
          const inDc = u >= CUT;
          set.scene = inDc ? dc : sky; rpass.scene = set.scene;
          if (!inDc) { decks.forEach((m) => (m.uniforms.t.value = t)); return; }
          // the reading flies in from behind the camera and plugs into the rack's front
          const k = Math.min(1, Math.max(0, (u - CUT - 0.04) / 0.5));
          pp.copy(plugPath.getPointAt(k * k * (3 - 2 * k))); pkt.position.copy(pp);
          amberL.position.copy(pp).add(v.set(0, 0.2, 0.2)); amberL.intensity = k > 0 && k < 1 ? 1.5 : 0;
          // status LEDs flicker; once the reading plugs in, an amber ripple sweeps up and down the front
          if (!reduce || k >= 1) {
            const front = k >= 1 && !reduce ? 0.3 + ((t * 0.9) % 1) * 1.6 : -9;
            for (let i = 0; i < NL; i++) {
              const wave = Math.max(0, 1 - Math.abs(front - ledH[i]) * 7);
              const on = reduce || ((i * 13 + Math.floor(t * 6)) % 11) > 1;
              tmpC.copy(on ? ledBase[i] : dim).lerp(hot, wave); leds.setColorAt(i, tmpC);
            }
            leds.instanceColor!.needsUpdate = true;
          }
        },
        anchors: [new THREE.Vector3(CX, 2.25, FZ)], kind: has('cloud') ? 'cloud' : 'server', hudAt: new THREE.Vector3(CX + 0.75, 1.5, FZ), hudWin: [0.72, 0.92],
      };
      SETS.push(set);
      extraScenes.set(set, [dc]);
    }

    // ================= EDGE (SureCam): the frame lands on a small board on a dark desk, where the model runs =================
    if (has('edge') && piM) {
      const s = new THREE.Scene();
      s.background = new THREE.Color(0x040507); s.fog = new THREE.FogExp2(0x040507, 0.09);
      s.environment = cityEnv; s.environmentIntensity = 0.35;
      const desk = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.55, metalness: 0.15 }));
      desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; s.add(desk);
      prep(piM); piM.updateMatrixWorld(true);
      { const sz = boxOf(piM).getSize(new THREE.Vector3()); piM.scale.multiplyScalar(1 / Math.max(sz.x, sz.z)); piM.updateMatrixWorld(true);
        const b = boxOf(piM), c = b.getCenter(new THREE.Vector3()); piM.position.x -= c.x; piM.position.z -= c.z; piM.position.y -= b.min.y; }
      piM.rotation.y = -0.35; s.add(piM);
      const top = boxOf(piM).max.y;
      const spot = new THREE.SpotLight(0xe8eeff, 28, 8, 0.5, 0.6, 1.5); spot.position.set(0.8, 2.6, 1.2); spot.castShadow = !mobile; spot.shadow.mapSize.set(1024, 1024); s.add(spot, spot.target);
      const rim = new THREE.PointLight(0x5f86ff, 2.5, 4, 2); rim.position.set(-1.1, 0.6, -1); s.add(rim);
      const chip = new THREE.PointLight(C.amber, 0, 1.6, 2); chip.position.set(0, top + 0.12, 0); s.add(chip);
      SETS.push({
        scene: s, exp: 0.9, ready: true, pkScale: 0.4,
        cam: shots([[0, [2.1, 1.45, 2.3], [0, 0.04, 0]], [0.5, [1.15, 0.85, 1.25], [0, 0.04, 0]], [1, [0.62, 0.5, 0.72], [0, 0.03, 0]]]),
        path: new THREE.CatmullRomCurve3([new THREE.Vector3(-3, 0.5, 0.3), new THREE.Vector3(-1.1, 0.3, 0.15), new THREE.Vector3(0, top + 0.05, 0)]),
        go: [0.05, 0.4],
        tick: (_dt, t, u) => { chip.intensity = u > 0.4 ? 1.2 + Math.sin(t * 9) * 0.5 : 0; },
        anchors: [new THREE.Vector3(0, top + 0.08, 0)], kind: 'edge', hudAt: new THREE.Vector3(0.55, top + 0.2, -0.1), hudWin: [0.45, 0.92],
      });
    }

    // ================= DASHBOARD / DESKTOP (dark office, the console, live screen) =================
    if (has('dashboard') || has('desktop')) {
      const s = new THREE.Scene();
      s.environment = cityEnv; s.environmentIntensity = 0.45;
      s.background = new THREE.Color(0x040507);
      s.environmentIntensity = 0.3 * Math.min(2.5, (M.envI ?? 0.8) / 0.8);   // brighter projects lift the office too
      const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.92, metalness: 0 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
      // its own (near-zero) reflections: scene.environment would otherwise wash a grazing floor beige
      { const fm = floor.material as THREE.MeshStandardMaterial; fm.envMap = cityEnv; fm.envMapIntensity = 0.04; }
      const key = new THREE.SpotLight(0xdfe6ff, 6 * Math.min(2, (M.key ?? 1.4) / 1.4), 12, 0.45, 0.8); key.position.set(2.5, 4, 2.5); key.castShadow = !mobile; s.add(key, key.target);
      const rimL = new THREE.PointLight(0x9fb4ff, 1.2, 6); rimL.position.set(-2, 1.6, -2); s.add(rimL);
      // the console (monitoring_station.glb): tone down its baked glow so the bloom stays clean
      let screenMesh: THREE.Mesh | null = null;
      const consoleM = monitorM ?? new THREE.Group();
      consoleM.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh) return; const mat = m.material as THREE.MeshStandardMaterial;
        if (/hologram/i.test(mat.name) || (gaming && mat.name === 'screen')) screenMesh = m; else { mat.emissiveIntensity = 1.4; m.castShadow = m.receiveShadow = true; } });
      if (gaming) {   // roll the chair aside (+z), so the push-in to the monitors has a clear line
        consoleM.updateMatrixWorld(true); const shift = new THREE.Vector3(0, 0, 1.15);
        const chair: THREE.Mesh[] = []; consoleM.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && new THREE.Box3().setFromObject(m).min.x > 0.2) chair.push(m); });
        chair.forEach((m) => { const w = m.getWorldPosition(new THREE.Vector3()).add(shift); m.position.copy(m.parent!.worldToLocal(w)); });
      }
      const consoleG = fit(consoleM, gaming ? 1.56 : 1.6); s.add(consoleG);
      // screen
      const sc = document.createElement('canvas'); sc.width = gaming ? 2450 : 1600; sc.height = gaming ? 700 : 940; const g = sc.getContext('2d')!;
      const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace; stex.anisotropy = 8;
      const series = Array.from({ length: 60 }, (_, i) => cfg.screen.base + Math.sin(i / 5) * cfg.screen.swing * 0.6 + (Math.random() - 0.5) * cfg.screen.swing * 0.4);
      const css = getComputedStyle(document.documentElement);
      const font = (w: string, px: number, fam: string) => `${w} ${px}px ${css.getPropertyValue(fam).trim() || 'sans-serif'}`;
      const loggernet = cfg.screen.kind === 'loggernet';
      const drawLoggerNet = () => {
        // a LoggerNet-style data view: title bar, a table of the latest record, a graph of one field
        g.fillStyle = '#0c0f14'; g.fillRect(0, 0, 1600, 940);
        g.fillStyle = '#1d4f91'; g.fillRect(0, 0, 1600, 74);
        g.fillStyle = '#fff'; g.font = font('600', 36, '--display'); g.fillText(`${cfg.screen.title} 4  ·  Data View`, 30, 50);
        g.fillStyle = '#c8d0dc'; g.font = font('400', 28, '--mono'); g.fillText(cfg.screen.metric, 30, 128);
        const now = new Date(); const ts = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(Math.floor(now.getMinutes() / 10) * 10).padStart(2, '0')}:00`;
        g.fillStyle = opts.colors.green; g.fillText(`● Connected  ·  last record ${ts}  ·  10 min table`, 30, 172);
        const rows = cfg.screen.table ?? [];
        g.font = font('400', 30, '--mono');
        rows.forEach(([k, val, unit], i) => {
          const y = 232 + i * 62;
          g.fillStyle = i % 2 ? '#121722' : '#0f131b'; g.fillRect(30, y - 40, 720, 58);
          g.fillStyle = '#9aa6b8'; g.fillText(k, 50, y);
          g.fillStyle = i === rows.length - 1 ? opts.colors.green : '#f3f3f5'; g.textAlign = 'right'; g.fillText(val, 600, y);
          g.fillStyle = '#6b7588'; g.textAlign = 'left'; g.fillText(unit, 615, y);
        });
        // graph panel
        g.strokeStyle = '#26303f'; g.lineWidth = 2; g.strokeRect(790, 192, 780, 640);
        g.fillStyle = '#9aa6b8'; g.fillText(`${cfg.screen.chart}  ${cfg.screen.unit}  ·  SAMPLE DATA`, 810, 235);
        const lo = cfg.screen.base - cfg.screen.swing * 1.3, hi = cfg.screen.base + cfg.screen.swing * 1.3;
        g.strokeStyle = 'rgba(255,255,255,.07)'; for (let y = 300; y <= 800; y += 100) { g.beginPath(); g.moveTo(810, y); g.lineTo(1550, y); g.stroke(); }
        g.strokeStyle = opts.colors.green; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath();
        series.forEach((s2, i) => { const px = 810 + i * (740 / 59), py = 800 - ((s2 - lo) / (hi - lo)) * 480; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
        g.fillStyle = '#1d4f91'; g.fillRect(0, 920, 1600, 20); stex.needsUpdate = true;
      };
      const drawStars = () => {
        // two monitors, one canvas: left = the station map, right = status cards + station table
        const Wc = 2450, Hc = 700, half = Wc / 2, gap = 30;
        g.fillStyle = '#07090d'; g.fillRect(0, 0, Wc, Hc);
        // left: Malaysia as dots, stations by route
        g.fillStyle = '#0c1118'; g.fillRect(0, 0, half - gap, Hc);
        g.fillStyle = opts.colors.pink; g.font = font('italic 900', 54, '--display'); g.fillText(cfg.screen.title, 40, 76);
        g.fillStyle = '#8b93a3'; g.font = font('400', 24, '--mono'); g.fillText('STATION MAP  ·  MALAYSIA  ·  SAMPLE DATA', 210, 70);
        const pts: [number, number][] = [[100.3, 6.4], [100.4, 5.4], [101.1, 4.6], [101.7, 3.1], [102.2, 2.2], [103.7, 1.5], [103.3, 3.8], [102.2, 6.1], [101.9, 2.7], [103.1, 5.3], [100.6, 4.2], [101.4, 3.3], [102.6, 3.4], [101.0, 5.8],
          [110.3, 1.55], [111.9, 2.3], [113.0, 3.2], [114.0, 4.4], [115.2, 5.3], [116.1, 5.98], [118.1, 5.8], [118.3, 5.0], [117.9, 4.4], [116.5, 4.9], [112.3, 1.9]];
        const X = (lon: number) => 40 + ((lon - 99.6) / (119.4 - 99.6)) * (half - gap - 80), Y = (lat: number) => 130 + ((7.3 - lat) / (7.3 - 0.9)) * (Hc - 190);
        const rc = [opts.colors.sensors, opts.colors.network, opts.colors.amber, opts.colors.green];
        let sd = 3; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        g.fillStyle = 'rgba(140,160,190,.08)'; for (let i = 0; i < 900; i++) { const [lo, la] = pts[i % pts.length]; g.beginPath(); g.arc(X(lo + (rr() - 0.5) * 1.6), Y(la + (rr() - 0.5) * 1.3), 3, 0, 7); g.fill(); }
        for (let i = 0; i < 104; i++) { const [lo, la] = pts[i % pts.length]; g.fillStyle = rc[i % 4]; g.beginPath(); g.arc(X(lo + (rr() - 0.5) * 1.1), Y(la + (rr() - 0.5) * 0.9), 6, 0, 7); g.fill(); }
        g.font = font('400', 22, '--mono'); ['SENSECAP · API', 'CAMPBELL · IP', 'BIVOCOM · FTP', 'NEON · API'].forEach((l, i) => { g.fillStyle = rc[i]; g.fillRect(40 + i * 280, Hc - 46, 16, 16); g.fillStyle = '#aab2c0'; g.fillText(l, 66 + i * 280, Hc - 31); });
        // right: status cards + table
        const R0 = half + gap;
        g.fillStyle = '#0c1118'; g.fillRect(R0, 0, half - gap, Hc);
        const online = Math.round(series[series.length - 1]);
        [['ONLINE', String(online), opts.colors.green], ['OFFLINE', String(Math.max(0, 108 - online)), opts.colors.red], ['PLATFORMS', '5', opts.colors.amber]].forEach(([k, val, c], i) => {
          const x = R0 + 30 + i * 380; g.fillStyle = '#111824'; g.fillRect(x, 30, 350, 170); g.fillStyle = c; g.fillRect(x, 30, 6, 170);
          g.fillStyle = '#8b93a3'; g.font = font('400', 24, '--mono'); g.fillText(k, x + 28, 72); g.fillStyle = c; g.font = font('700', 96, '--lcd'); g.fillText(val, x + 26, 172); });
        const rows: [string, string, string, string][] = [['STN-014 · Perak', 'Campbell', 'Rain 2.4 mm', 'OK'], ['STN-031 · Selangor', 'SenseCAP', 'Soil 31 %', 'OK'], ['STN-052 · Sabah', 'Bivocom', 'Level 1.82 m', 'OK'], ['STN-067 · Pahang', 'Neon', 'Rain 0.0 mm', 'OK'], ['STN-088 · Johor', 'SenseCAP', 'Temp 29.1 °C', 'LATE']];
        g.font = font('400', 26, '--mono');
        rows.forEach(([n, src, val, st2], i) => { const y = 270 + i * 76; g.fillStyle = i % 2 ? '#0f141d' : '#121a26'; g.fillRect(R0 + 30, y - 46, half - gap - 60, 68);
          g.fillStyle = '#e8ebf0'; g.fillText(n, R0 + 50, y); g.fillStyle = '#8b93a3'; g.fillText(src, R0 + 470, y); g.fillStyle = '#e8ebf0'; g.fillText(val, R0 + 700, y);
          g.fillStyle = st2 === 'OK' ? opts.colors.green : opts.colors.amber; g.fillText(st2, R0 + 1010, y); });
        g.fillStyle = opts.colors.red; g.fillRect(0, Hc - 10, Wc, 10); stex.needsUpdate = true;
      };
      const drawAlert = () => {
        // a detection alert: blinking banner, the snapshot from the camera step, and the event log
        const red = opts.colors.red, green = opts.colors.green;
        g.fillStyle = '#07080b'; g.fillRect(0, 0, 1600, 940);
        g.fillStyle = opts.colors.pink; g.font = font('italic 900', 64, '--display'); g.fillText(cfg.screen.title, 50, 90);
        g.fillStyle = '#8b93a3'; g.font = font('400', 26, '--mono'); g.fillText('LIVE  ·  PROOF OF CONCEPT  ·  SAMPLE DATA', 560, 84);
        g.fillStyle = Math.floor(performance.now() / 1400) % 2 === 0 ? red : '#5a1020'; g.fillRect(50, 120, 1500, 84);
        g.fillStyle = '#fff'; g.font = font('700', 44, '--mono'); g.fillText('WEAPON DETECTED  ·  ' + cfg.screen.metric, 80, 178);
        const sx = 50, sy = 232, sw = 960, sh = 540;
        if (snap) g.drawImage(snap, sx, sy, sw, sh); else { g.fillStyle = '#111'; g.fillRect(sx, sy, sw, sh); }
        g.strokeStyle = red; g.lineWidth = 4; g.strokeRect(sx, sy, sw, sh);
        g.fillStyle = '#c8d0dc'; g.font = font('400', 26, '--mono'); g.fillText('SNAPSHOT  ·  ' + cfg.screen.metric + '  ·  23:41:07', sx, sy + sh + 44);
        const lx = 1050; g.fillStyle = '#8b93a3'; g.fillText('EVENTS', lx, 266);
        const ev: [string, string, string, string][] = [['23:41:07', 'PISTOL', '0.88', red], ['23:41:06', 'PERSON', '0.94', green], ['23:12:40', 'PERSON', '0.91', green], ['22:58:03', 'PERSON', '0.89', green], ['22:31:17', 'PERSON', '0.93', green]];
        ev.forEach(([tm, what, conf, c], i) => { const y = 326 + i * 88; g.fillStyle = i % 2 ? '#0f141d' : '#121a26'; g.fillRect(lx, y - 46, 500, 72);
          g.fillStyle = '#8b93a3'; g.font = font('400', 26, '--mono'); g.fillText(tm, lx + 20, y); g.fillStyle = c; g.font = font('700', 28, '--mono'); g.fillText(what, lx + 175, y);
          g.fillStyle = '#e8ebf0'; g.textAlign = 'right'; g.fillText(conf, lx + 480, y); g.textAlign = 'left'; });
        g.fillStyle = red; g.fillRect(0, 920, 1600, 20); stex.needsUpdate = true;
      };
      const draw = () => {
        if (cfg.screen.kind === 'alert') { drawAlert(); return; }
        if (loggernet) { drawLoggerNet(); return; }
        if (cfg.screen.kind === 'stars') { drawStars(); return; }
        g.fillStyle = '#07070a'; g.fillRect(0, 0, 1600, 940);
        g.fillStyle = opts.colors.pink; g.font = font('italic 900', 74, '--display'); g.fillText(cfg.screen.title, 70, 120);
        g.fillStyle = opts.colors.amber; g.font = font('400', 38, '--mono'); g.fillText(cfg.screen.metric, 70, 185);
        const val = series[series.length - 1];
        g.fillStyle = opts.colors.green; g.font = font('700', 250, '--lcd'); g.fillText(cfg.screen.base >= 20 ? String(Math.round(val)) : val.toFixed(1), 60, 500);
        g.fillStyle = '#8b8b98'; g.font = font('400', 32, '--mono'); g.fillText(`${cfg.screen.unit}  ·  ${cfg.screen.chart.toUpperCase()}  ·  SAMPLE DATA`, 70, 580);
        g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 2; for (let y = 640; y <= 880; y += 60) { g.beginPath(); g.moveTo(70, y); g.lineTo(1530, y); g.stroke(); }
        const lo = cfg.screen.base - cfg.screen.swing * 1.2, hi = cfg.screen.base + cfg.screen.swing * 1.2;
        g.strokeStyle = opts.colors.pink; g.lineWidth = 8; g.lineJoin = 'round'; g.beginPath();
        series.forEach((s2, i) => { const px = 70 + i * (1460 / 59), py = 880 - ((s2 - lo) / (hi - lo)) * 240; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
        g.fillStyle = opts.colors.red; g.fillRect(0, 920, 1600, 20); stex.needsUpdate = true;
      };
      draw(); document.fonts?.ready.then(draw);
      const screenMat = new THREE.MeshBasicMaterial({ map: stex, toneMapped: false, color: 0x000000, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
      s.updateMatrixWorld(true);
      let sp: THREE.Vector3, normal: THREE.Vector3;
      if (screenMesh) {
        const sm = screenMesh as THREE.Mesh; sm.material = screenMat;
        if (!gaming) // project fresh UVs across the glass (its own UVs are sideways): width = longer axis, height = the other
        { const g2 = sm.geometry, pa = g2.attributes.position; g2.computeBoundingBox(); const bb = g2.boundingBox!, d = bb.getSize(new THREE.Vector3());
          const ax = ['x', 'y', 'z'] as const, order = [...ax].sort((a1, a2) => d[a2] - d[a1]); const U = order[0], V = order[1];
          const uv = new Float32Array(pa.count * 2); const q = new THREE.Vector3();
          for (let i = 0; i < pa.count; i++) { q.fromBufferAttribute(pa, i); uv[i * 2] = (q[U] - bb.min[U]) / d[U]; uv[i * 2 + 1] = (q[V] - bb.min[V]) / d[V]; }
          g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
        const sb = new THREE.Box3().setFromObject(sm); sp = sb.getCenter(new THREE.Vector3());
        const cb = boxOf(consoleG), cc = cb.getCenter(new THREE.Vector3()), sz = sb.getSize(new THREE.Vector3());
        // the glass is thin along one horizontal axis: that's its normal; face it away from the console's middle
        normal = sz.x < sz.z ? new THREE.Vector3(Math.sign(sp.x - cc.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(sp.z - cc.z) || 1);
        normal.negate();
        if (gaming) {   // one canvas across both monitors: u runs to the viewer's right (-side), v up
          const g2 = sm.geometry, pa = g2.attributes.position, sdv = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0, 1, 0));
          const q = new THREE.Vector3(), us: number[] = [], vs: number[] = [];
          for (let i = 0; i < pa.count; i++) { q.fromBufferAttribute(pa, i).applyMatrix4(sm.matrixWorld); us.push(-q.clone().sub(sp).dot(sdv)); vs.push(q.y); }
          const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
          const uv = new Float32Array(pa.count * 2); for (let i = 0; i < pa.count; i++) { uv[i * 2] = (us[i] - u0) / (u1 - u0); uv[i * 2 + 1] = (vs[i] - v0) / (v1 - v0); }
          g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); screenMat.transparent = false;   // the model's screen faces point backwards, so keep it double-sided
        }
      } else {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), screenMat); pl.position.set(0, 1.2, 0); s.add(pl);
        sp = pl.position.clone(); normal = new THREE.Vector3(0, 0, 1);
      }
      const glow = new THREE.PointLight(0xcfe0ff, 0, 3); glow.position.copy(sp).addScaledVector(normal, 0.6); s.add(glow);
      const side = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0, 1, 0));
      const at = (d: number, sd: number, up: number) => sp.clone().addScaledVector(normal, d).addScaledVector(side, sd).add(new THREE.Vector3(0, up, 0)).toArray();
      const lk = (sd = 0, up = 0) => sp.clone().addScaledVector(side, sd).add(new THREE.Vector3(0, up, 0)).toArray();
      const winTex = plaza.clone(); winTex.mapping = THREE.UVMapping; winTex.repeat.set(0.5, 0.42); winTex.offset.set(0.1, 0.48); winTex.needsUpdate = true;
      // a window wall behind the console: the plaza skyline at night, dim
      const win = new THREE.Mesh(new THREE.PlaneGeometry(26, 9), new THREE.MeshBasicMaterial({ map: winTex, color: new THREE.Color(0.28, 0.28, 0.3).multiplyScalar(M.dim ? Math.min(2.4, M.dim / 0.38) : 1) }));
      win.position.copy(sp).addScaledVector(normal, -7).setY(3.6); win.lookAt(sp.clone().addScaledVector(normal, 10).setY(3.6)); s.add(win);
      const mullions = new THREE.MeshBasicMaterial({ color: 0x050506 });
      for (let k = -2; k <= 2; k++) { const mu = new THREE.Mesh(new THREE.BoxGeometry(0.12, 9, 0.12), mullions); mu.position.copy(win.position).addScaledVector(side, k * 5).addScaledVector(normal, 0.1); s.add(mu); }
      let on = -1, tk = 0;
      SETS.push({
        scene: s, exp: M.exp ?? 0.5, ready: true,
        cam: gaming ? shots([[0, at(3.3, -1.6, 0.55), lk(0, -0.3)], [0.45, at(2.6, -0.9, 0.25), lk(0, -0.1)], [0.7, at(2.05, -0.35, 0.12), lk(0, -0.04)], [1, at(3.4, -1.9, 0.7), lk(0, -0.35)]])
          : shots([[0, at(5.6, 2.2, 0.5), lk(0, -0.35)], [0.45, at(3.8, 1.0, 0.2), lk(0, -0.15)], [0.7, at(2.7, 0.4, 0.05), lk()], [1, at(6.2, 2.6, 0.8), lk(0, -0.4)]]),
        path: new THREE.CatmullRomCurve3([sp.clone().addScaledVector(normal, 3).add(new THREE.Vector3(-1.5, 3, 0)), sp.clone().addScaledVector(normal, 1.2).add(new THREE.Vector3(-0.4, 0.8, 0)), sp.clone().addScaledVector(normal, 0.02)]),
        go: [0.05, 0.42],
        tick: (dt, t, u) => {
          const o = Math.min(1, Math.max(0, (u - 0.4) / 0.06));
          if (o !== on) { on = o; screenMat.color.setScalar(0.1 + o * 0.9); }
          glow.intensity = o * 1.2 * (u > 0.4 && u < 0.46 ? 2 : 1);
          tk += dt; if (tk > 1.4 && o > 0 && !reduce) { tk = 0; series.push(Math.max(0, series[series.length - 1] + (Math.random() - 0.5) * cfg.screen.swing * 0.5)); series.shift(); draw(); }
        },
        anchors: [sp.clone().add(new THREE.Vector3(0, gaming ? 0.42 : 0.75, 0))], kind: has('desktop') ? 'desktop' : 'dashboard',
        ...(has('cloud') || has('server') || has('edge') ? {} : { hudAt: sp.clone().addScaledVector(side, gaming ? -1.05 : -1.3).add(new THREE.Vector3(0, 0.1, 0)), hudWin: [0.5, 0.9] as [number, number] }),
      });
    }
    for (const st of SETS.slice(1)) await warmSet(st);
  })();
  rest.catch((e) => console.error('[system architecture] could not load the later scenes', e));
  await warmSet(SETS[0], true);
  SETS.slice(1).forEach((st) => void warmSet(st));   // the steps already built warm up in the background

  // ---- run ----
  const size = () => { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h); camera.aspect = w / h; camera.fov = w < 700 ? 55 : 40; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(size); ro.observe(host); size();

  // pointer over the stage (hover cards): mouse hover, or a tap on touch screens
  const ptr = new THREE.Vector2(); let ptrOn = false;
  const onPtr = (e: PointerEvent) => { const r = host.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ptrOn = true; };
  const offPtr = (e: PointerEvent) => { if (e.pointerType === 'mouse') ptrOn = false; };
  host.addEventListener('pointermove', onPtr); host.addEventListener('pointerdown', onPtr); host.addEventListener('pointerleave', offPtr);

  let slow = 0;
  let target = 0, prog = 0, active = -1, running = false, visible = true, last = performance.now();
  const hist: THREE.Vector3[] = [], spare: THREE.Vector3[] = [];
  const frame = (now: number) => {
    if (!running) return;
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now; const t = now / 1000;
    prog += (target - prog) * (reduce ? 1 : Math.min(1, dt * 3.5));
    const q = Math.min(0.9999, Math.max(0, (prog - T0) / (T1 - T0)));
    const NS = KINDS.length;
    let si = Math.min(NS - 1, Math.floor(q * NS)); const u = q * NS - si;
    const ready = si < nWarm;
    if (!ready) si = Math.max(0, nWarm - 1);
    const S = SETS[si], K = S.kind, screenStep = K === 'dashboard' || K === 'desktop';
    if (si !== active) { active = si; camera.near = S.near ?? 0.05; camera.updateProjectionMatrix(); S.scene.add(pkt, trail); rpass.scene = S.scene; renderer.toneMappingExposure = S.exp; spare.push(...hist); hist.length = 0; renderer.shadowMap.needsUpdate = true; }
    // adaptive resolution: if frames run slow for a second, step the pixel ratio down (not below 1)
    slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 50 && pr > 1) { pr = Math.max(1, pr - 0.25); renderer.setPixelRatio(pr); composer.setPixelRatio(pr); size(); slow = 0; }
    const pastCut = S.cut !== undefined && u >= S.cut;
    pInt = S.cut !== undefined ? (pastCut ? 0 : 4) : screenStep ? 0.6 : 6;   // indoors the reading shouldn't flood the room
    pkt.scale.setScalar(S.pkScale ?? (pastCut ? 0.22 : screenStep ? 0.4 : 1));
    const sh = S.cam(prog < T0 ? 0 : ready ? u : 1);
    camera.position.copy(sh.pos);
    if (!reduce) { camera.position.x += Math.sin(t * 0.7) * 0.025; camera.position.y += Math.sin(t * 1.1) * 0.02; }
    camera.lookAt(sh.look);
    // dips to black between scenes, a quick one at the cloud cut, dimmed under the title
    let f = 0;
    if (u < 0.08 && !S.seamIn) f = 1 - u / 0.08; if (u > 0.92 && !S.seamOut) f = (u - 0.92) / 0.08;
    if (S.cut && Math.abs(u - S.cut) < 0.025) f = Math.max(f, 1 - Math.abs(u - S.cut) / 0.025);
    if (prog < T0) f = 0.35; if (si === 0 && u < 0.08 && prog >= T0) f = 0.35 * (1 - u / 0.08);
    if (!ready) f = 1;
    // the reading
    const [g0, g1] = S.go; const pu = Math.min(1, Math.max(0, (u - g0) / (g1 - g0)));
    const pp = S.path.getPointAt(pu * pu * (3 - 2 * pu));
    pkt.position.copy(pp);
    pkt.visible = u > g0 - 0.06 && (pu < 1 || screenStep);
    film.uniforms.cctv.value = 0; film.uniforms.heat.value = 0; ovPass.enabled = false;   // the camera step's tick turns these on in its lens view
    let card = { idx: -1, x: 0, y: 0, vis: false };
    if (S.pick && ready && prog >= T0 && prog < T1) {
      camera.updateMatrixWorld(); const idx = ptrOn ? S.pick(ptr.x, ptr.y, u) : -1; S.onHover?.(idx);
      host.style.cursor = idx >= 0 ? 'pointer' : '';
      const a = idx >= 0 ? S.cardAt?.(idx) : null;
      if (a) { v.copy(a).project(camera); card = { idx, x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight, vis: v.z < 1 }; }
    } else if (host.style.cursor) { host.style.cursor = ''; S.onHover?.(-1); }
    S.tick?.(dt, t, u, pp);
    if (pastCut && (K === 'cloud' || K === 'server')) { pkt.visible = true; S.scene.add(pkt, trail); }
    { const pl = packetLight(S.scene); pl.position.copy(pkt.position); pl.intensity = pkt.visible ? pInt : 0; }
    pHalo.scale.setScalar(1 + Math.sin(t * 7) * 0.18);
    hist.unshift((spare.pop() ?? new THREE.Vector3()).copy(pkt.position)); if (hist.length > TRAIL) spare.push(hist.pop()!);
    const ta = trailGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < TRAIL; i++) { const h = hist[Math.min(i, hist.length - 1)]; ta.set([h.x, h.y, h.z], i * 3); }
    trailGeo.attributes.position.needsUpdate = true; trail.visible = pkt.visible;
    film.uniforms.time.value = t % 100;
    composer.render();
    // overlays
    const w = host.clientWidth, h = host.clientHeight, inStory = prog >= T0 && prog < T1;
    const tags: UthFrame['tags'] = [];
    SETS.forEach((st, i) => st.anchors.forEach((a, j) => {
      const tw = st.tagWins?.[j] ?? st.tagWin;
      let vis = !!a && i === si && inStory && (tw ? u > tw[0] && u < tw[1] : u > 0.12 && u < 0.88 && !(st.cut !== undefined && u < st.cut + 0.09));
      let x = 0, y = 0;
      if (vis && a) { v.copy(a).project(camera); vis = v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.8; x = ((v.x + 1) / 2) * w; y = ((1 - v.y) / 2) * h; }
      tags.push({ scene: i, idx: j, x, y, vis });
    }));
    let hud = { x: 0, y: 0, vis: false };
    if (S.hudAt && S.hudWin && ready && u > S.hudWin[0] && u < S.hudWin[1]) { v.copy(S.hudAt).project(camera); hud = { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, vis: v.z < 1 }; }
    opts.onFrame({ ready, prog, si, u, inStory, fade: f, tags, hud, card });
  };
  const start = () => { if (!running && visible) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  start();

  return {
    setTarget(p) { target = p; },
    setActive(on) { visible = on; if (on) start(); else running = false; },
    destroy() {
      running = false; ro.disconnect();
      host.removeEventListener('pointermove', onPtr); host.removeEventListener('pointerdown', onPtr); host.removeEventListener('pointerleave', offPtr);
      // free everything on the GPU: geometry, materials and their textures, in every scene
      const seen = new Set<unknown>(), free = (x: { dispose?: () => void } | null | undefined) => { if (x && !seen.has(x)) { seen.add(x); x.dispose?.(); } };
      new Set([...SETS.map((st) => st.scene), ovScene]).forEach((sc) => sc.traverse((o) => {
        const m = o as THREE.Mesh; free(m.geometry);
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => { if (!mat) return; Object.values(mat).forEach((val) => { if (val instanceof THREE.Texture) free(val); }); free(mat); });
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      }));
      composer.dispose(); renderer.dispose();
    },
  };
}
