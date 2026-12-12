// The night look: one family of abstract sculpted forms instead of literal props. Polished
// obsidian and dark brushed metal; the only colour is a precise LED line in the stage colour,
// which stays dark until the data reaches it ("power", 0..1) and then lights up.
// Each form sits on y = 0 (the plinth top) in its own local space.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { ICONS, DEFAULT_ICON } from '../../lib/archIcons';

export type Form = { group: THREE.Group; update: (t: number, focus: number, power: number) => void };

const obsidian = () => new THREE.MeshPhysicalMaterial({ color: '#0a0a0d', roughness: 0.16, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.04 });
const metal = () => new THREE.MeshPhysicalMaterial({ color: '#2b2c31', roughness: 0.34, metalness: 1 });
const ledMat = (c: THREE.Color) => new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false });
const shadow = (g: THREE.Object3D) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial) { m.castShadow = true; m.receiveShadow = true; } });

// LED parts brighten with power; a slow breathing when lit
function lights(c: THREE.Color, mats: THREE.MeshBasicMaterial[]) {
  return (t: number, power: number, focus: number) => {
    const k = 0.05 + power * (2.0 + 0.5 * focus) * (0.92 + 0.08 * Math.sin(t * 1.6));
    mats.forEach((m) => m.color.copy(c).multiplyScalar(k));
  };
}

// a tall slim pillar with a vertical light slit — sensing
function pillar(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.62, 3.1, 0.62, 6, 0.05), obsidian()); body.position.y = 1.55; g.add(body);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.5, 0.01), led); slit.position.set(0, 1.6, 0.312); g.add(slit);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 64), metal()); cap.position.y = 3.12; g.add(cap);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); g.rotation.y = 0.5 + Math.sin(t * 0.15) * 0.15; } };
}

// a broad monolith with a light band and a thin plate floating above it — the field station
function monolith(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.25, 2.3, 0.7, 6, 0.06), obsidian()); body.position.y = 1.15; g.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.255, 0.03, 0.705), led); band.position.y = 1.55; g.add(band);
  const plate = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.05, 1.0, 3, 0.02), metal()); plate.position.y = 2.75; plate.rotation.x = -0.18; g.add(plate);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.012, 0.012), led); edge.position.set(0, 2.71, 0.49); edge.rotation.x = -0.18; g.add(edge);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); plate.position.y = 2.75 + Math.sin(t * 0.8) * 0.04; g.rotation.y = -0.45 + Math.sin(t * 0.12) * 0.12; } };
}

// a standing ring with a lit inner edge — a gateway the data passes through
function gate(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 48, 160), obsidian()); ring.position.y = 1.4; g.add(ring);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.012, 12, 200), led); inner.position.y = 1.4; g.add(inner);
  const foot = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.16, 0.42, 3, 0.04), metal()); foot.position.y = 0.08; g.add(foot);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); g.rotation.y = 0.35 + Math.sin(t * 0.2) * 0.25; } };
}

// a floating sphere with a thin orbiting light ring — the cloud, without the cartoon cloud
function orb(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.95, 128, 96), obsidian()); ball.position.y = 1.75; g.add(ball);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.008, 8, 220), led); ringA.position.y = 1.75; ringA.rotation.x = Math.PI / 2.25; g.add(ringA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.004, 8, 220), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18 }));
  ringB.position.y = 1.75; ringB.rotation.set(Math.PI / 1.8, 0.4, 0); g.add(ringB);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 16), metal()); stem.position.y = 0.4; g.add(stem);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); ball.position.y = ringA.position.y = ringB.position.y = 1.75 + Math.sin(t * 0.7) * 0.05; ringA.rotation.z = t * 0.25; ringB.rotation.z = -t * 0.12; } };
}

// a thin upright slab of black glass with light rising inside it — the screen, abstracted
function slab(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const glass = new THREE.Mesh(new RoundedBoxGeometry(2.0, 2.7, 0.08, 4, 0.03), new THREE.MeshPhysicalMaterial({ color: '#08080b', roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 }));
  glass.position.y = 1.5; g.add(glass);
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { c: { value: c.clone() }, k: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 c; uniform float k; uniform float t; void main(){ float bars = step(.5, fract(vUv.x * 18.)) * smoothstep(.15 + .25 * fract(sin(floor(vUv.x * 18.) * 12.9) * 43758. + t * .05), 0., vUv.y - .12); float base = smoothstep(.9, .0, vUv.y) * .25; gl_FragColor = vec4(c * k * 1.6, (base + bars * .5) * k * .55); }',
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5), glowMat); glow.position.set(0, 1.5, 0.045); g.add(glow);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.015, 0.09), led); sill.position.set(0, 0.16, 0); g.add(sill);
  const foot = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.14, 0.5, 3, 0.04), metal()); foot.position.y = 0.07; g.add(foot);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); glowMat.uniforms.k.value = p; glowMat.uniforms.t.value = t; g.rotation.y = -0.3 + Math.sin(t * 0.15) * 0.15; } };
}

// a cluster of pillars at different heights, each with a lit top — the many people it's for
function cluster(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const spots: [number, number, number][] = [[0, 0, 2.4], [-0.75, 0.35, 1.6], [0.7, -0.25, 1.9], [-0.25, -0.75, 1.1], [0.45, 0.7, 1.3]];
  spots.forEach(([x, z, h]) => {
    const p = new THREE.Mesh(new RoundedBoxGeometry(0.42, h, 0.42, 4, 0.04), obsidian()); p.position.set(x, h / 2, z); g.add(p);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.3), led); top.position.set(x, h + 0.008, z); g.add(top);
  });
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); g.rotation.y = 0.4 + Math.sin(t * 0.12) * 0.2; } };
}

// a cube balanced on a corner — anything without its own form
function facet(c: THREE.Color): Form {
  const g = new THREE.Group(), led = ledMat(c);
  const cube = new THREE.Mesh(new RoundedBoxGeometry(1.2, 1.2, 1.2, 4, 0.04), obsidian());
  cube.rotation.set(Math.atan(Math.SQRT1_2), 0, Math.PI / 4); cube.position.y = 1.6; g.add(cube);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.008, 8, 200), led); ring.rotation.x = Math.PI / 2; ring.position.y = 1.6; g.add(ring);
  shadow(g); const light = lights(c, [led]);
  return { group: g, update: (t, f, p) => { light(t, p, f); cube.rotation.y = t * 0.2; } };
}

// ---- neon-sign icons: the site's own line icon for the component, bent from glowing glass tube ----

function neonIcon(icon: string, c: THREE.Color): Form {
  const g = new THREE.Group();
  const sign = new THREE.Group(); sign.position.y = 1.85; g.add(sign);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff">${ICONS[icon] ?? ICONS[DEFAULT_ICON.field]}</svg>`;
  const data = new SVGLoader().parse(svg);
  const S = 0.12;                                   // 24 svg units -> ~2.9 world units
  const core = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false });
  const halo = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1a1b22', roughness: 0.15, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.55 });
  const toV = (p: THREE.Vector2) => new THREE.Vector3((p.x - 12) * S, (12 - p.y) * S, 0);
  for (const path of data.paths) for (const sub of path.subPaths) {
    const pts = sub.getPoints(24).map(toV);
    if (sub.autoClose && pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) > 1e-3) pts.push(pts[0].clone());
    const len = pts.reduce((a, p, i) => (i ? a + p.distanceTo(pts[i - 1]) : 0), 0);
    if (len < 0.05) {                               // a dot in the icon: a little bead of light
      [[core, 0.05], [halo, 0.12]].forEach(([m, r]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r as number, 16, 16), m as THREE.Material); b.position.copy(pts[0]); sign.add(b); });
      continue;
    }
    const curve = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < pts.length; i++) if (pts[i].distanceTo(pts[i - 1]) > 1e-4) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    const seg = Math.max(8, Math.round(len * 40));
    sign.add(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, 0.03, 10, false), core));
    sign.add(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, 0.055, 10, false), glass));
    sign.add(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, 0.13, 8, false), halo));
  }
  // a thin hairline stand, so the sign isn't just floating
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.85 - 1.45, 8), new THREE.MeshBasicMaterial({ color: '#3a3b44' }));
  stand.position.y = 0.2; g.add(stand);
  return { group: g, update: (t, f, p) => {
    // dark glass until powered; then neon, with the faint flicker real neon has as it strikes
    const strike = p > 0.02 && p < 0.9 ? (Math.sin(t * 60) > 0.2 ? 1 : 0.55) : 1;
    const k = (0.04 + p * (2.2 + 0.4 * f)) * strike;
    core.color.copy(c).multiplyScalar(k);
    halo.opacity = 0.03 + p * 0.16;
    sign.position.y = 1.85 + Math.sin(t * 0.8) * 0.05;
    sign.rotation.y = Math.sin(t * 0.3) * 0.35;
  } };
}
export const makeNeon = (icon: string, color: string): Form => neonIcon(icon, new THREE.Color(color));

// ---- the orb: a floating sphere of dark glass with the component's icon and a core of light inside ----
function glassOrb(icon: string, c: THREE.Color): Form {
  const g = new THREE.Group();
  const orb = new THREE.Group(); orb.position.y = 1.9; g.add(orb);
  const R = 1.0;
  // the glass: clear, slightly smoky, sharp studio reflections on the surface
  // see-through so the light inside shows; depthWrite off so the core and icon aren't hidden by the shell
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0c0d14', transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.22, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), glassMat); glass.renderOrder = 2;
  orb.add(glass);
  // rim light: a fresnel glow in the stage colour around the edge
  const rimMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: false,
    uniforms: { c: { value: c.clone() }, k: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vN; varying vec3 vV; uniform vec3 c; uniform float k; void main(){ float f = pow(1. - abs(dot(vN, vV)), 3.); gl_FragColor = vec4(c * 1.4, f * k * .8); }',
  });
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.14, 64, 48), rimMat));
  // the core: a soft ball of light
  const core = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false, transparent: true, opacity: 0.9 });
  const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 32), core); orb.add(coreMesh);
  const coreGlow = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false });
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 32), coreGlow));
  // the icon, drawn in fine light just in front of the core
  const iconMat = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false });
  const icon3d = new THREE.Group(); icon3d.position.z = 0.35; orb.add(icon3d);
  const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff">${ICONS[icon] ?? ICONS[DEFAULT_ICON.field]}</svg>`);
  const S = 0.042, toV = (p: THREE.Vector2) => new THREE.Vector3((p.x - 12) * S, (12 - p.y) * S, 0);
  for (const path of data.paths) for (const sub of path.subPaths) {
    const pts = sub.getPoints(20).map(toV);
    if (sub.autoClose && pts.length > 2) pts.push(pts[0].clone());
    const len = pts.reduce((a, q, i) => (i ? a + q.distanceTo(pts[i - 1]) : 0), 0);
    if (len < 0.02) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), iconMat); b.position.copy(pts[0]); icon3d.add(b); continue; }
    const cp = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < pts.length; i++) if (pts[i].distanceTo(pts[i - 1]) > 1e-4) cp.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    icon3d.add(new THREE.Mesh(new THREE.TubeGeometry(cp, Math.max(6, Math.round(len * 60)), 0.011, 6, false), iconMat));
  }
  // one thin ring of light, tilted, slowly turning
  const ringMat = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false, transparent: true, opacity: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.32, 0.005, 8, 240), ringMat); ring.rotation.x = Math.PI / 2.3; orb.add(ring);
  return { group: g, update: (t, f, p) => {
    const k = p * (0.9 + 0.1 * Math.sin(t * 1.4));
    core.color.copy(c).multiplyScalar(0.05 + k * 2.6); core.opacity = 0.25 + p * 0.75;
    coreGlow.opacity = 0.02 + k * (0.16 + f * 0.06);
    iconMat.color.copy(c).multiplyScalar(0.08 + k * 2.2);
    ringMat.color.copy(c).multiplyScalar(0.05 + k * 1.8); ringMat.opacity = 0.25 + p * 0.65;
    rimMat.uniforms.k.value = 0.08 + k * (0.9 + f * 0.3);
    orb.position.y = 1.9 + Math.sin(t * 0.7) * 0.06;
    ring.rotation.z = t * 0.2;
    icon3d.rotation.y = Math.sin(t * 0.4) * 0.25;
  } };
}
export const makeOrb = (icon: string, color: string): Form => glassOrb(icon, new THREE.Color(color));

const BY_ICON: Record<string, (c: THREE.Color) => Form> = {
  sensor: pillar, particles: pillar, gas: pillar, weather: pillar, rain: pillar, wind: pillar, camera: pillar,
  station: monolith, tripod: monolith, solar: monolith, battery: monolith, logger: monolith, edge: monolith,
  sim: gate, cell: gate, radio: gate, wifi: gate, api: gate,
  cloud: orb, server: orb, database: orb, ai: orb,
  dashboard: slab, map: slab, report: slab, alert: slab, phone: slab, file: slab,
  people: cluster,
};
export const makeForm = (icon: string, color: string): Form => (BY_ICON[icon] ?? facet)(new THREE.Color(color));
