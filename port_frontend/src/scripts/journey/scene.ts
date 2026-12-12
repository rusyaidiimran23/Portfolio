// The scroll journey's 3D world. Components sit along a winding path that runs away from the
// viewer; a beam traces the path and lights up behind a glowing packet. setProgress(t) places
// everything for a point in the story:
//   t 0..1      intro: the camera swoops down from high above onto the first component
//   t i+1       the camera holds on component i (i = 0..n-1), then glides to the next
//   t n..n+1    outro: the camera pulls back to show the whole system
// Rendering only happens while the section is on screen.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { makeModel, setLook, type Look, type Model } from './models';
import { makeOrb, type Form } from './forms';
import { loadEnvironment } from './assets';

export type JourneyNode = { icon: string; color: string };
export type Journey = { setProgress: (t: number) => void; setActive: (on: boolean) => void; resize: () => void; destroy: () => void };

const SPACING = 10;
// a soft round sprite for points (they draw as squares otherwise)
let dotTex: THREE.Texture | null = null;
export const dot = () => {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (dotTex = new THREE.CanvasTexture(c));
};
const smooth = (x: number) => x * x * (3 - 2 * x);
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function createJourney(host: HTMLElement, canvas: HTMLCanvasElement, nodes: JourneyNode[], style: Look | 'night' = 'night'): Journey {
  const n = nodes.length;
  const night = style === 'night';
  const clay = style === 'clay';
  if (!night) setLook(style as Look);
  const small = innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  // clay keeps the colour fields saturated (Neutral); dark gets AgX's filmic roll-off
  renderer.toneMapping = clay ? THREE.NeutralToneMapping : THREE.AgXToneMapping;
  renderer.toneMappingExposure = clay ? 1.0 : 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // a studio: charcoal gradient sky, fog of the same tone, a satin floor with soft shadows
  const scene = new THREE.Scene();
  const HORIZON = new THREE.Color(night ? '#0d0a13' : '#0d0e12');
  scene.fog = new THREE.Fog(HORIZON, clay ? 24 : night ? 18 : 16, clay ? 70 : night ? 58 : 46);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(night ? '#030304' : '#050506') }, mid: { value: HORIZON } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 mid; void main(){ float h = smoothstep(-.08, .55, vP.y); gl_FragColor = vec4(mix(mid, top, h), 1.); }',
  }));
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.6;
  // swap in a real photo-studio HDRI for reflections when it arrives
  loadEnvironment(renderer).then((env) => { scene.environment = env; if (!clay) (floor.material as THREE.MeshStandardMaterial).envMap = env; if (night) scene.environmentIntensity = 0.5; scene.environmentIntensity = clay ? 0.5 : 0.75; wake(); }).catch(() => {});
  const camera = new THREE.PerspectiveCamera(small ? 36 : 28, 1, 0.1, 300);
  sky.onBeforeRender = () => sky.position.copy(camera.position);
  // key (soft shadows, follows the shot), cool rim from behind, faint fill
  const key = new THREE.DirectionalLight(clay ? '#ffffff' : night ? '#dfe6ff' : '#fff6ec', clay ? 2.3 : night ? 0.55 : 1.7);
  key.castShadow = true;
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
  key.shadow.radius = 6; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(clay ? '#ffffff' : '#b8c6ff', clay ? 0.7 : night ? 1.4 : 2.0); scene.add(rim, rim.target);
  const hemi = new THREE.HemisphereLight(clay ? '#ffffff' : '#d8dcff', '#0c0c10', clay ? 1.0 : night ? 0.06 : 0.25); scene.add(hemi);
  if (clay) scene.environmentIntensity = 0.45;

  const colors = nodes.map((nd) => new THREE.Color(nd.color));

  // ---- where things sit ----
  const PODIUM = 0.12; // models stand on a showroom turntable this tall
  const pos = nodes.map((_, i) => new THREE.Vector3(Math.sin(i * 1.3) * 4.2, PODIUM, -i * SPACING));
  // the beam runs along the floor, through the ring under each component
  const FLOOR = -2.4;
  const lane = pos.map((p) => new THREE.Vector3(p.x, FLOOR, p.z));
  const curve = new THREE.CatmullRomCurve3(
    [lane[0].clone().add(new THREE.Vector3(-3, 0, 8)), ...lane, lane[n - 1].clone().add(new THREE.Vector3(3, 0, -8))], false, 'catmullrom', 0.5);
  const DIV = 2000;
  const lengths = curve.getLengths(DIV);
  const total = lengths[DIV];
  // arc-length position (0..1) of each component on the curve (points are index-parameterised)
  const uOf = pos.map((_, i) => lengths[Math.round(((i + 1) / (n + 1)) * DIV)] / total);
  const uStart = lengths[Math.round((0.35 / (n + 1)) * DIV)] / total;
  const uEnd = 1;

  // ---- floor ----
  // dark: a matte black floor. clay: an invisible shadow catcher, so the colour field runs seamlessly underneath
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), clay
    ? new THREE.ShadowMaterial({ color: '#000000', opacity: 0.3 })
    : new THREE.MeshStandardMaterial({ color: '#050608', roughness: 0.85, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR - 0.01; floor.receiveShadow = true; scene.add(floor);
  // its own reflections: scene.environment ignores envMapIntensity, and grazing angles would wash it grey
  if (!clay) (floor.material as THREE.MeshStandardMaterial).envMap = scene.environment;
  if (night) Object.assign(floor.material, { color: new THREE.Color('#030304'), roughness: 0.95, envMapIntensity: 0.02 });
  const poolMat = (c: THREE.Color) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { c: { value: c }, k: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 c; uniform float k; void main(){ float d = distance(vUv, vec2(.5)) * 2.; gl_FragColor = vec4(c * .16 * k * pow(1. - clamp(d, 0., 1.), 2.2), 1.); }',
  });

  // ---- models + their light ----
  const podiums: THREE.Group[] = [];
  const forms: Form[] = [];
  const glowMats: { ring: THREE.MeshBasicMaterial; pool: THREE.ShaderMaterial; light: THREE.PointLight }[] = [];
  const power = nodes.map(() => 0);
  const models: Model[] = nodes.map((nd, i) => {
    if (night) {
      // abstract form on an obsidian plinth; underglow ring + pool + light, all dark until powered
      const f = makeOrb(nd.icon, nd.color); forms.push(f);
      f.group.position.set(pos[i].x, FLOOR, pos[i].z); scene.add(f.group);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.8, PODIUM, 128), new THREE.MeshPhysicalMaterial({ color: '#070709', roughness: 0.6, metalness: 0.1, envMapIntensity: 0.3 }));
      plinth.visible = false;
      const ringM = new THREE.MeshBasicMaterial({ color: colors[i].clone(), toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.79, 0.01, 8, 200), ringM); ring.visible = false;
      const pm = poolMat(colors[i]); const pl = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), pm); pl.rotation.x = -Math.PI / 2; pl.position.set(pos[i].x, FLOOR + 0.005, pos[i].z); scene.add(pl);
      const lt = new THREE.PointLight(colors[i], 0, 6, 2); lt.position.set(pos[i].x, FLOOR + 1.9, pos[i].z); scene.add(lt);
      glowMats.push({ ring: ringM, pool: pm, light: lt });
      return { group: f.group, update: () => {} } as Model;
    }
    const m = makeModel(nd.icon, nd.color);
    m.group.position.copy(pos[i]);
    scene.add(m.group);
    // a soft pool of the stage colour on the floor, and a little coloured bounce light
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), poolMat(colors[i]));
    pool.rotation.x = -Math.PI / 2; pool.position.copy(lane[i]).add(new THREE.Vector3(0, 0.01, 0));
    // a showroom turntable: clay podium, a thin ring of the stage colour round its edge
    const podium = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, PODIUM, 96), new THREE.MeshPhysicalMaterial({ color: '#ece8e1', roughness: 0.7, sheen: 0.4, sheenColor: '#ffffff' }));
    disc.position.y = FLOOR + PODIUM / 2; disc.castShadow = true; disc.receiveShadow = true; podium.add(disc);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.012, 8, 160), new THREE.MeshBasicMaterial({ color: colors[i].clone().multiplyScalar(1.6), toneMapped: false }));
    edge.rotation.x = Math.PI / 2; edge.position.y = FLOOR + PODIUM * 0.55; podium.add(edge);
    for (let k = 0; k < 24; k++) { const tick = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.16), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 })); const a = (k / 24) * Math.PI * 2; tick.position.set(Math.cos(a) * 1.85, FLOOR + PODIUM + 0.006, Math.sin(a) * 1.85); tick.rotation.y = -a; podium.add(tick); }
    podium.position.set(pos[i].x, 0, pos[i].z);
    if (clay) { scene.add(podium); podiums.push(podium); }
    if (!clay && !night) { scene.add(pool); const l = new THREE.PointLight(colors[i], 2.2, 6, 2); l.position.copy(pos[i]).add(new THREE.Vector3(0.8, -1.9, 1.4)); scene.add(l); }
    return m;
  });

  // ---- the beam: dim along its whole length, lit behind the packet, colour-graded by stage ----
  const tubeSeg = 1200;
  const tubeGeo = new THREE.TubeGeometry(curve, tubeSeg, night ? 0.009 : 0.016, 8, false);
  const stageCol = (u: number) => {
    if (u <= uOf[0]) return colors[0];
    for (let i = 0; i < n - 1; i++) if (u <= uOf[i + 1]) return colors[i].clone().lerp(colors[i + 1], smooth((u - uOf[i]) / (uOf[i + 1] - uOf[i])));
    return colors[n - 1];
  };
  const cols: number[] = [];
  for (let s = 0; s <= tubeSeg; s++) { const c = stageCol(s / tubeSeg); for (let r = 0; r <= 8; r++) cols.push(c.r, c.g, c.b); }
  tubeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, vertexColors: true,
    uniforms: { prog: { value: 0 }, time: { value: 0 }, mono: { value: clay ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vCol; void main(){ vUv = uv; vCol = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vCol; uniform float prog; uniform float time; uniform float mono;
      void main(){
        float lit = smoothstep(prog + .002, prog - .02, vUv.x);
        float head = exp(-pow((vUv.x - prog) * 70., 2.));
        float shimmer = .85 + .15 * sin(vUv.x * 900. - time * 3.);
        vec3 base = vec3(.42);
        vec3 col = mix(vCol * 1.25, vec3(1.25), mono);
        vec3 c = mix(mix(base * .35, vec3(1.), mono * .6), col * shimmer, lit) + vec3(1.) * head * 1.6;
        gl_FragColor = vec4(c, mix(.25, .35, mono) + lit * .65 + head * .5);
      }`,
  });
  if (!clay) scene.add(new THREE.Mesh(tubeGeo, beamMat));

  // clay: a racing-game route ribbon on the floor, with chevrons that run toward the next stop
  const RIB = 1400, W = 0.5, ribY = FLOOR + PODIUM + 0.008;
  const rp: number[] = [], ruv: number[] = [], ri: number[] = [];
  const tmp = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3();
  for (let k = 0; k <= RIB; k++) {
    const u = k / RIB; curve.getPointAt(u, tmp); curve.getTangentAt(u, tan);
    side.crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(W / 2);
    rp.push(tmp.x - side.x, ribY, tmp.z - side.z, tmp.x + side.x, ribY, tmp.z + side.z);
    ruv.push(u, 0, u, 1);
    if (k < RIB) { const a = k * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); ribGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2)); ribGeo.setIndex(ri);
  ribGeo.computeVertexNormals(); // the AO pass reads normals; without them the road comes out black
  // the road: asphalt, white edge lines, dashed centre line; behind the packet a racing line lights up with chevrons
  const ribMat = new THREE.ShaderMaterial({
    toneMapped: false, side: THREE.DoubleSide,
    uniforms: { prog: { value: 0 }, time: { value: 0 }, len: { value: total }, glow: { value: new THREE.Color('#ff2bd6') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float prog; uniform float time; uniform float len; uniform vec3 glow;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float across = abs(vUv.y - .5) * 2.;
        float along = vUv.x * len;
        vec3 c = vec3(.085, .086, .095) + (hash(floor(vec2(along * 40., vUv.y * 20.))) - .5) * .02;   // asphalt
        float edgeLine = smoothstep(.80, .83, across) * (1. - smoothstep(.9, .93, across));
        float dash = (1. - smoothstep(.05, .08, across)) * step(.5, fract(along / 1.1));
        c = mix(c, vec3(.92), edgeLine * .9 + dash * .75);
        float lit = smoothstep(prog + .002, prog - .006, vUv.x);
        float ch = fract((along + across * .3) / .9 - time * 1.1);
        float chev = smoothstep(.0, .04, ch) * (1. - smoothstep(.22, .26, ch)) * (1. - smoothstep(.55, .62, across));
        float head = exp(-pow((vUv.x - prog) * 55., 2.)) * (1. - smoothstep(.6, .8, across));
        c = mix(c, glow * 1.6, lit * chev * .9);
        c += glow * lit * (1. - smoothstep(.0, .5, across)) * .18 + vec3(1.) * head * 1.2;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  if (clay) scene.add(new THREE.Mesh(ribGeo, ribMat));

  // ---- the packet: a bright core, a light, and a short comet tail ----
  const packet = new THREE.Group();
  packet.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2), toneMapped: false })));
  const pLight = new THREE.PointLight('#ffffff', 2.5, 4, 2); packet.add(pLight);
  scene.add(packet);
  const TAIL = 48;
  const tailGeo = new THREE.BufferGeometry();
  const tailPos = new Float32Array(TAIL * 3), tailCol = new Float32Array(TAIL * 3);
  tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
  tailGeo.setAttribute('color', new THREE.BufferAttribute(tailCol, 3));
  const tail = new THREE.Points(tailGeo, new THREE.PointsMaterial({ map: dot(), size: 0.14, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  scene.add(tail);

  // ---- space: drifting dust + a floor grid far below that fades into the fog ----
  const DUST = small ? 260 : 600;
  const dp = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) dp.set([(Math.random() - 0.5) * 34, FLOOR + Math.random() * 9, 12 - Math.random() * (SPACING * n + 30)], i * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dot(), color: clay ? '#ffffff' : '#c9cdd8', size: 0.05, transparent: true, opacity: clay ? 0.35 : 0.22, depthWrite: false, sizeAttenuation: true }));
  scene.add(dust);

  // ---- night: soft out-of-focus festival lights far behind everything ----
  if (night) {
    const B = small ? 22 : 38, bp = new Float32Array(B * 3), bc = new Float32Array(B * 3);
    const pal = ['#2f7bff', '#4f96ff', '#6fb0ff', '#3a5bff'].map((h) => new THREE.Color(h));
    for (let k = 0; k < B; k++) {
      bp.set([(Math.random() - 0.5) * 120, FLOOR + 2 + Math.random() * 16, -SPACING * n - 20 - Math.random() * 40 + (Math.random() < 0.4 ? SPACING * n * Math.random() : 0) - 25], k * 3);
      const c = pal[k % pal.length].clone().multiplyScalar(0.3 + Math.random() * 0.3); bc.set([c.r, c.g, c.b], k * 3);
    }
    const bg2 = new THREE.BufferGeometry(); bg2.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg2.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const bok = new THREE.Points(bg2, new THREE.PointsMaterial({ map: dot(), size: 7, vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    bok.position.x = pos[0].x; scene.add(bok);
  }

  // ---- dark look: a soft shaft of light falling on the current component ----
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.6, 9, 48, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { a: { value: 0.0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float a; void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float fall = smoothstep(0., .9, vUv.y) * smoothstep(1., .75, vUv.y); gl_FragColor = vec4(vec3(1., .97, .92), edge * fall * a * .09); }',
  }));
  shaft.visible = !clay && !night; scene.add(shaft);

  // ---- clay look: the backdrop is a colour field in the current stage's colour ----
  const fieldOf = (c: THREE.Color) => { const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl); const top = new THREE.Color().setHSL((hsl.h + 0.93) % 1, Math.min(1, hsl.s * 1.05), Math.max(0.12, hsl.l * 0.42)); return { mid: c.clone().multiplyScalar(0.56), top }; };
  const fieldMid = new THREE.Color(), fieldTop = new THREE.Color();
  const skyU = (sky.material as THREE.ShaderMaterial).uniforms;
  if (clay) { const f0 = fieldOf(colors[0]); skyU.mid.value.copy(f0.mid); skyU.top.value.copy(f0.top); (scene.fog as THREE.Fog).color.copy(f0.mid); }

  // ---- post ----
  // multisampled for clean edges; a gentle bloom; then film grain + vignette
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: small ? 2 : 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  // ambient occlusion: the soft contact shading that makes objects sit in the world (desktop only)
  const gtao = small ? null : new GTAOPass(scene, camera, 1, 1);
  if (gtao) { gtao.blendIntensity = clay ? 1.0 : 0.8; gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1 }); composer.addPass(gtao); }
  // dark look: real depth of field, focused on the current component
  const dof = !clay && !small ? new BokehPass(scene, camera, { focus: 14, aperture: night ? 0.0007 : 0.0012, maxblur: night ? 0.005 : 0.008 }) : null;
  if (dof) composer.addPass(dof);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), night ? 0.75 : 0.28, night ? 0.55 : 0.35, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const VIG = clay ? '.78' : '.55';
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `#define VIG ${VIG}
      uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float v = smoothstep(1.15, .35, distance(vUv, vec2(.55, .5)));
        c.rgb *= mix(VIG, 1., v);
        c.rgb += (h(vUv * 1000.) - .5) * .035;
        gl_FragColor = c;
      }`,
  });
  composer.addPass(finish);

  // ---- camera framing ----
  let portrait = false;
  // the component sits right of centre (text on the left) on wide screens, high up on tall ones
  const frame = (i: number) => {
    const p = pos[i], side = i % 2 ? 1 : -1;
    const target = portrait ? p.clone().add(new THREE.Vector3(0, night ? -2.6 : -2.2, 0)) : p.clone().add(new THREE.Vector3(-2.1, night ? -0.95 : -0.5, 0));
    const camPos = target.clone().add(portrait ? new THREE.Vector3(side * 2.2, 1.6, 17.5) : new THREE.Vector3(side * 3.4, 1.4, 13.2));
    return { camPos, target };
  };
  const overviewShot = () => {
    const box = new THREE.Box3().setFromPoints(pos);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const d = Math.max(size.z, size.x) * (portrait ? 1.7 : 1.0) + 8;
    const camP = c.clone().add(new THREE.Vector3(d * 0.62, d * 0.5, d * 0.6));
    // nudge the view so the system sits right of the text
    const dir = c.clone().sub(camP).normalize(), right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const tgt = c.clone().add(new THREE.Vector3(0, -1.6, 0)).addScaledVector(right, portrait ? 0 : -size.z * 0.13);
    if (portrait) tgt.y -= size.z * 0.12;
    return { camPos: camP, target: tgt };
  };
  const introShot = () => {
    const f = frame(0);
    return { camPos: pos[0].clone().add(new THREE.Vector3(-8, 10, 24)), target: f.target.clone().add(new THREE.Vector3(0, -0.5, -6)) };
  };

  const FOG = clay ? [24, 70] : night ? [18, 58] : [16, 46];
  const camPos = new THREE.Vector3(), target = new THREE.Vector3();
  let focusIdx = 0, focusAmt = 0, packetU = 0, stageF = 0;
  const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const setProgress = (t: number) => {
    t = Math.max(0, Math.min(n + 1, t));
    if (t < 1) {
      const a = introShot(), b = frame(0), k = ease(t);
      camPos.lerpVectors(a.camPos, b.camPos, k); target.lerpVectors(a.target, b.target, k);
      packetU = uStart + (uOf[0] - uStart) * smooth(Math.max(0, (t - 0.35) / 0.65));
      focusIdx = 0; focusAmt = smooth(Math.max(0, (t - 0.6) / 0.4)); stageF = 0;
    } else if (t <= n) {
      const i = Math.min(n - 1, Math.floor(t - 1)), u = t - 1 - i;
      const hold = 0.42;
      if (i >= n - 1 || u < hold) {
        const f = frame(Math.min(i, n - 1));
        // a slow push-in while holding
        const push = i >= n - 1 ? Math.min(1, u) : u / hold;
        camPos.copy(f.camPos).lerp(f.target, 0.06 * push); target.copy(f.target);
        packetU = uOf[Math.min(i, n - 1)];
        focusIdx = Math.min(i, n - 1); focusAmt = 1; stageF = focusIdx;
      } else {
        const k = ease((u - hold) / (1 - hold));
        const a = frame(i), b = frame(i + 1);
        camPos.copy(a.camPos).lerp(a.target, 0.06).lerp(b.camPos, k);
        target.lerpVectors(a.target, b.target, k);
        // swoop: rise and pull back mid-flight
        const arc = Math.sin(Math.PI * k);
        camPos.y += arc * 2.2; camPos.z += arc * 3;
        packetU = uOf[i] + (uOf[i + 1] - uOf[i]) * smooth(Math.min(1, (u - hold) / (1 - hold) * 1.15));
        focusIdx = k < 0.5 ? i : i + 1; focusAmt = Math.abs(k - 0.5) * 2; stageF = i + smooth(k);
      }
    } else {
      const a = frame(n - 1), b = overviewShot(), k = ease(t - n);
      camPos.lerpVectors(a.camPos, b.camPos, k); target.lerpVectors(a.target, b.target, k);
      packetU = uOf[n - 1] + (uEnd - uOf[n - 1]) * smooth(t - n);
      focusIdx = -1; focusAmt = k; stageF = n - 1;
      (scene.fog as THREE.Fog).far = FOG[1] + 50 * k; (scene.fog as THREE.Fog).near = FOG[0] + 20 * k;
    }
    if (t <= n) { (scene.fog as THREE.Fog).near = FOG[0]; (scene.fog as THREE.Fog).far = FOG[1]; }
    beamMat.uniforms.prog.value = packetU; ribMat.uniforms.prog.value = packetU;
    wake();
  };

  // ---- loop ----
  let running = false, active = false, prevT = 0;
  const clock = new THREE.Clock();
  const tailHist: THREE.Vector3[] = Array.from({ length: TAIL }, () => new THREE.Vector3());
  let tailInit = false;
  const loop = () => {
    if (!running) return;
    requestAnimationFrame(loop);
    if (document.hidden) return;
    const time = clock.getElapsedTime();
    const dt = Math.min(0.05, time - prevT); prevT = time;
    beamMat.uniforms.time.value = time; ribMat.uniforms.time.value = time;
    podiums.forEach((p, i) => { p.rotation.y = time * 0.12 + i; });
    if (night) {
      forms.forEach((f, i) => {
        // a form powers on once the data has reached it, and fades back if you scroll back
        const target = packetU >= uOf[i] - 0.004 ? 1 : 0;
        power[i] += (target - power[i]) * Math.min(1, dt * (target ? 3.2 : 5));
        const fo = focusIdx === -1 ? 0.5 : i === focusIdx ? focusAmt : 0;
        f.update(time, fo, power[i]);
        const g = glowMats[i], k = power[i];
        g.ring.color.copy(colors[i]).multiplyScalar(0.06 + k * 2.2);
        g.pool.uniforms.k.value = 0.15 + k * 1.6;
        g.light.intensity = k * 3.2;
      });
    }
    // models: idle motion, the focused one brighter and a touch bigger
    if (!night) models.forEach((m, i) => {
      const f = focusIdx === -1 ? 0.6 : i === focusIdx ? focusAmt : 0;
      m.update(time, f);
      const s = 0.9 + 0.1 * f;
      m.group.scale.lerp(v.setScalar(s), 0.08);
      m.group.position.y = pos[i].y + Math.sin(time * 0.7 + i) * 0.05;
    });
    // packet + tail
    curve.getPointAt(Math.min(1, packetU), v);
    if (clay) v.y = ribY + 0.08;
    packet.position.copy(v);
    pLight.color.copy(stageCol(packetU));
    if (!tailInit) { tailHist.forEach((h) => h.copy(v)); tailInit = true; }
    tailHist.pop(); tailHist.unshift(v.clone());
    const pc = stageCol(packetU);
    tailHist.forEach((h, k) => { tailPos.set([h.x, h.y, h.z], k * 3); const a = Math.pow(1 - k / TAIL, 2.4) * 1.1; tailCol.set([pc.r * a, pc.g * a, pc.b * a], k * 3); });
    tailGeo.attributes.position.needsUpdate = true; tailGeo.attributes.color.needsUpdate = true;
    dust.rotation.z = time * 0.004;
    dust.position.y = Math.sin(time * 0.1) * 0.3;
    if (clay) {
      const a = Math.floor(stageF), f = stageF - a, b = Math.min(n - 1, a + 1);
      const fa = fieldOf(colors[a]), fb = fieldOf(colors[b]);
      fieldMid.copy(fa.mid).lerp(fb.mid, f); fieldTop.copy(fa.top).lerp(fb.top, f);
      skyU.mid.value.lerp(fieldMid, 0.12); skyU.top.value.lerp(fieldTop, 0.12);
      (scene.fog as THREE.Fog).color.copy(skyU.mid.value);
      hemi.groundColor.copy(skyU.mid.value);
    } else if (focusIdx >= 0) {
      shaft.position.lerp(v.copy(pos[focusIdx]).add(new THREE.Vector3(0, 2.1, 0)), 0.1);
      (shaft.material as THREE.ShaderMaterial).uniforms.a.value += (focusAmt - (shaft.material as THREE.ShaderMaterial).uniforms.a.value) * 0.08;
    }
    // camera eases toward its scroll position (feels weighty, never jumpy), plus a little cursor sway
    const k = 1 - Math.pow(0.0009, dt);
    sway.x += (mouse.x * 0.6 - sway.x) * 0.05; sway.y += (mouse.y * 0.35 - sway.y) * 0.05;
    camera.position.lerp(v.copy(camPos).add(new THREE.Vector3(sway.x, sway.y, 0)), k);
    look.lerp(target, k);
    camera.lookAt(look);
    camera.up.copy(up);
    if (dof) (dof.uniforms as Record<string, THREE.IUniform>).focus.value = camera.position.distanceTo(look);
    key.target.position.copy(look); key.position.copy(look).add(new THREE.Vector3(-5, 11, 7));
    rim.target.position.copy(look); rim.position.copy(look).add(new THREE.Vector3(4, 5, -9));
    finish.uniforms.time.value = time % 10;
    composer.render();
  };
  const look = new THREE.Vector3();
  const mouse = new THREE.Vector2(), sway = new THREE.Vector2();
  const onMove = (e: PointerEvent) => { mouse.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)); };
  if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', onMove, { passive: true });
  const wake = () => { if (active && !running) { running = true; prevT = clock.getElapsedTime(); loop(); } };

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    portrait = w / h < 0.85;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false); composer.setSize(w, h);
    gtao?.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
  };
  resize();
  setProgress(0);
  camera.position.copy(camPos); look.copy(target);

  return {
    setProgress,
    setActive(on) { active = on; if (on) wake(); else running = false; },
    resize,
    destroy() { running = false; removeEventListener('pointermove', onMove); renderer.dispose(); },
  };
}
