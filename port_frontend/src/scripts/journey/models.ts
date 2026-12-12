// Product-render style stand-ins for each kind of component: white plastic, brushed aluminium,
// frosted glass and graphite, with colour kept to small LED accents. Everything is bevelled and
// casts soft shadows. Each model returns a group plus update(t, focus) for idle motion (focus 0..1).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dot } from './scene';
import { loadModel, fit } from './assets';

const FLOOR_Y = -2.42; // the floor, in each model's local space

// ---- one art direction for everything ----
// 'clay': matte off-white ceramic; 'dark': graphite + brushed metal. Each part keeps its relative
// lightness (so forms still read) and any normal map (so scanned detail survives); colour is
// left to LEDs, screens and the scene around it.
export type Look = 'clay' | 'dark';
let LOOK: Look = 'clay';
export const setLook = (l: Look) => { LOOK = l; };
const lumOf = (m: THREE.MeshStandardMaterial) => (m.map ? 0.55 : 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b);
const restyle = (m: THREE.Material): THREE.Material => {
  const sm = m as THREE.MeshPhysicalMaterial;
  if (!(sm as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;           // LEDs, screens, lines: untouched
  if (LOOK === 'dark' && sm.transmission > 0) return m;                               // keep glass in the dark look
  const l = Math.min(1, Math.max(0, lumOf(sm)));
  const out = LOOK === 'clay'
    ? new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#bdb8b0').lerp(new THREE.Color('#f5f2ed'), Math.pow(l, 0.6)), roughness: 0.66, metalness: 0, sheen: 0.5, sheenRoughness: 0.9, sheenColor: '#ffffff' })
    : new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#17181c').lerp(new THREE.Color('#8d9098'), Math.pow(l, 0.8)), metalness: 0.85, roughness: 0.3 + (1 - l) * 0.12, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  if (sm.normalMap) { out.normalMap = sm.normalMap; out.normalScale.copy(sm.normalScale); }
  return out;
};
export function stylize(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(restyle) : restyle(mesh.material);
  });
}

export type Model = { group: THREE.Group; update: (t: number, focus: number) => void };

const M = {
  white: () => new THREE.MeshPhysicalMaterial({ color: '#d4d6db', roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.3, sheenRoughness: 0.8 }),
  alu: () => new THREE.MeshPhysicalMaterial({ color: '#b9bcc3', metalness: 1, roughness: 0.3 }),
  darkAlu: () => new THREE.MeshPhysicalMaterial({ color: '#4a4c53', metalness: 1, roughness: 0.38 }),
  graphite: () => new THREE.MeshPhysicalMaterial({ color: '#1c1d22', metalness: 0.25, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
  blackGlass: () => new THREE.MeshPhysicalMaterial({ color: '#060608', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }),
  frost: (c: THREE.Color) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#ffffff').lerp(c, 0.12), transmission: 0.55, roughness: 0.38, thickness: 1.4, clearcoat: 1, clearcoatRoughness: 0.1, ior: 1.45, attenuationColor: new THREE.Color('#ffffff').lerp(c, 0.35), attenuationDistance: 3 }),
  concrete: () => new THREE.MeshStandardMaterial({ color: '#6f7075', roughness: 0.92 }),
  gold: () => new THREE.MeshPhysicalMaterial({ color: '#d6b064', metalness: 1, roughness: 0.25 }),
  led: (c: THREE.Color, k = 1.8) => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(k), toneMapped: false }),
};
const rbox = (w: number, h: number, d: number, r: number, m: THREE.Material) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), m);
const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 48) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
const fineRing = (r: number, c: THREE.Color, opacity = 0.35) =>
  new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 6, 160), new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color('#ffffff'), 0.4), transparent: true, opacity, toneMapped: false }));
// a few soft motes, for things that deal with air or data
const motes = (count: number, rIn: number, rOut: number, c: THREE.Color, size = 0.05, opacity = 0.5) => {
  const p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = rIn + Math.random() * (rOut - rIn), s = Math.sqrt(1 - u * u);
    p.set([r * s * Math.cos(th), r * u * 0.8, r * s * Math.sin(th)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ map: dot(), color: new THREE.Color('#ffffff').lerp(c, 0.5), size, transparent: true, opacity, depthWrite: false, toneMapped: false }));
};
const shadows = (g: THREE.Object3D) => g.traverse((o) => { if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material as THREE.Material).transparent) { o.castShadow = true; o.receiveShadow = true; } });

// a weather-station radiation shield: stacked white louvres on an aluminium bracket
function sensor(c: THREE.Color): Model {
  const g = new THREE.Group(), white = M.white(), alu = M.alu();
  const stem = cyl(0.045, 0.045, 1.9, alu, 24); stem.position.y = -1.2; g.add(stem);
  const bracket = rbox(0.5, 0.08, 0.12, 0.03, alu); bracket.position.set(0.18, -0.3, 0); g.add(bracket);
  for (let k = 0; k < 9; k++) {
    const r = 0.6 - k * 0.018;
    const plate = cyl(r * 0.92, r, 0.045, white, 72); plate.position.y = -0.25 + k * 0.105; g.add(plate);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.5, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), white); top.position.y = 0.7; top.scale.y = 0.28; g.add(top);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), M.led(c, 2.4)); led.position.set(0.2, -0.3, 0.07); g.add(led);
  const air = motes(140, 0.9, 2.0, c, 0.045, 0.35); g.add(air);
  shadows(g);
  return { group: g, update: (t, f) => { g.rotation.y = 0.4 + t * 0.12; air.rotation.y = -t * 0.08; (air.material as THREE.PointsMaterial).opacity = 0.15 + f * 0.3; } };
}

function solarTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320;
  const x = cv.getContext('2d')!;
  const gr = x.createLinearGradient(0, 0, 512, 320); gr.addColorStop(0, '#141a2c'); gr.addColorStop(1, '#0a0d17');
  x.fillStyle = gr; x.fillRect(0, 0, 512, 320);
  x.strokeStyle = 'rgba(190,200,230,.18)'; x.lineWidth = 1.5;
  for (let i = 1; i < 10; i++) { x.beginPath(); x.moveTo(i * 51.2, 0); x.lineTo(i * 51.2, 320); x.stroke(); }
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(0, i * 53.3); x.lineTo(512, i * 53.3); x.stroke(); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
// the monitoring station: concrete block, aluminium mast, white enclosure, solar panel, sensor head
function station(c: THREE.Color): Model {
  const g = new THREE.Group(), white = M.white(), alu = M.alu();
  const block = rbox(1.25, 0.42, 0.9, 0.05, M.concrete()); block.position.y = -2.2; g.add(block);
  const mast = cyl(0.055, 0.06, 3.8, alu, 32); mast.position.y = -0.3; g.add(mast);
  const flange = cyl(0.14, 0.14, 0.05, alu); flange.position.y = -0.6; g.add(flange);
  const box = rbox(0.82, 1.0, 0.36, 0.06, white); box.position.set(0, -0.15, 0.24); g.add(box);
  const door = rbox(0.7, 0.88, 0.02, 0.04, M.white()); door.position.set(0, -0.15, 0.43); g.add(door);
  const badge = rbox(0.2, 0.05, 0.01, 0.01, M.graphite()); badge.position.set(0, 0.18, 0.445); g.add(badge);
  const led = rbox(0.08, 0.012, 0.01, 0.004, M.led(c, 2.2)); led.position.set(0.22, -0.52, 0.445); g.add(led);
  const arm = rbox(1.5, 0.05, 0.05, 0.015, alu); arm.position.y = 1.15; g.add(arm);
  const head = sensor(c); head.group.scale.setScalar(0.33); head.group.position.set(0.72, 1.45, 0); g.add(head.group);
  const panel = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.035, 0.9, 3, 0.012),
    [M.darkAlu(), M.darkAlu(), new THREE.MeshPhysicalMaterial({ map: solarTexture(), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0.2 }), M.darkAlu(), M.darkAlu(), M.darkAlu()]);
  panel.position.set(-0.25, 1.75, -0.1); panel.rotation.x = -0.6; g.add(panel);
  shadows(g);
  // real scanned parts (Poly Haven, CC0) replace the stand-ins once loaded
  loadModel('concrete_road_barrier_02').then((m) => {
    const w = fit(m, 1.6, 'x'); w.position.y = FLOOR_Y; w.rotation.y = Math.PI / 2; stylize(w); g.add(w); block.visible = false;
  }).catch(() => {});
  loadModel('power_box_01').then((m) => {
    m.traverse((o) => { if (/door/i.test(o.name)) o.quaternion.identity(); });
    const w = fit(m, 1.05, 'y'); w.position.set(0, -0.68, 0.27); stylize(w); g.add(w);
    [box, door, badge, led].forEach((o) => (o.visible = false));
  }).catch(() => {});
  return { group: g, update: (t, f) => { g.rotation.y = -0.55 + Math.sin(t * 0.2) * 0.25; head.update(t, f); (led.material as THREE.MeshBasicMaterial).color.copy(c).multiplyScalar(Math.sin(t * 3) > 0.6 ? 2.6 : 0.6); } };
}

// a SIM card: matte black, gold contacts, faint signal rings
function sim(c: THREE.Color): Model {
  const g = new THREE.Group();
  const s = new THREE.Shape(), w = 1.25, h = 1.65, cut = 0.34, r = 0.07;
  s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - cut); s.lineTo(w / 2 - cut, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const card = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 4 }), M.graphite());
  card.position.z = -0.02; g.add(card);
  const gold = M.gold();
  const plate = rbox(0.62, 0.72, 0.02, 0.06, gold); plate.position.set(0, -0.12, 0.045); g.add(plate);
  const grooves = M.graphite();
  [[-0.1, 0, 0.02, 0.72], [0.1, 0, 0.02, 0.72], [0, -0.12, 0.62, 0.02], [0, 0.12, 0.62, 0.02], [0, -0.36, 0.62, 0.02]].forEach(([x, y, gw, gh]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 0.012), grooves); b.position.set(x, y - 0.12 + 0.12, 0.052); g.add(b);
  });
  const rings = Array.from({ length: 3 }, () => { const rr = fineRing(1, c, 0.3); rr.position.z = -0.15; g.add(rr); return rr; });
  shadows(g);
  return { group: g, update: (t) => {
    g.rotation.y = -0.35 + Math.sin(t * 0.4) * 0.35; g.rotation.x = -0.1 + Math.sin(t * 0.3) * 0.08;
    rings.forEach((rr, i) => { const k = (t * 0.3 + i / 3) % 1; rr.scale.setScalar(1 + k * 1.4); (rr.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.3; });
  } };
}

function chip(c: THREE.Color): Model {
  const g = new THREE.Group(), alu = M.alu();
  g.add(rbox(1.5, 0.16, 1.5, 0.04, M.graphite()));
  const lid = rbox(0.9, 0.06, 0.9, 0.03, alu); lid.position.y = 0.1; g.add(lid);
  const led = rbox(0.12, 0.012, 0.012, 0.004, M.led(c, 2.2)); led.position.set(0.55, 0.09, 0.62); g.add(led);
  for (let side = 0; side < 4; side++) for (let k = 0; k < 10; k++) {
    const pin = rbox(0.045, 0.025, 0.2, 0.008, alu), o = -0.62 + k * 0.137;
    if (side < 2) pin.position.set(o, -0.02, side ? 0.84 : -0.84); else { pin.rotation.y = Math.PI / 2; pin.position.set(side === 2 ? 0.84 : -0.84, -0.02, o); }
    g.add(pin);
  }
  g.rotation.x = 0.45; shadows(g);
  return { group: g, update: (t) => { g.rotation.y = 0.5 + t * 0.15; } };
}

function antenna(c: THREE.Color): Model {
  const g = new THREE.Group(), alu = M.alu(), white = M.white();
  const mast = cyl(0.05, 0.08, 3.4, alu, 32); mast.position.y = -0.4; g.add(mast);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, p = rbox(0.24, 1.0, 0.09, 0.04, white);
    p.position.set(Math.cos(a) * 0.24, 0.85, Math.sin(a) * 0.24); p.rotation.y = -a + Math.PI / 2; g.add(p);
  }
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 16), M.led(c, 2.4)); tip.position.y = 1.45; g.add(tip);
  const rings = Array.from({ length: 3 }, () => { const rr = fineRing(1, c, 0.25); rr.rotation.x = Math.PI / 2; rr.position.y = 0.85; g.add(rr); return rr; });
  shadows(g);
  return { group: g, update: (t) => { g.rotation.y = t * 0.12; rings.forEach((rr, i) => { const k = (t * 0.3 + i / 3) % 1; rr.scale.setScalar(0.5 + k * 1.6); (rr.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.28; }); } };
}

// the cloud: frosted glass forms, softly lit from inside
function cloud(c: THREE.Color): Model {
  const g = new THREE.Group(), frost = M.frost(c);
  const blobs: [number, number, number, number][] = [[0, 0.05, 0, 0.82], [0.82, -0.18, 0.05, 0.6], [-0.82, -0.2, 0, 0.58], [0.38, 0.5, -0.12, 0.55], [-0.42, 0.38, 0.12, 0.52]];
  blobs.forEach(([x, y, z, r]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), frost); b.position.set(x, y, z); g.add(b); });
  const glow = new THREE.PointLight(c, 3, 3, 2); g.add(glow);
  const inner = motes(90, 0.05, 0.6, c, 0.07, 0.7); g.add(inner);
  const orbit = fineRing(1.7, c, 0.3); orbit.rotation.x = Math.PI / 2.3; g.add(orbit);
  const bits = new THREE.Group(); const bitMat = M.alu();
  for (let k = 0; k < 8; k++) { const b = rbox(0.08, 0.08, 0.08, 0.015, bitMat); const a = (k / 8) * Math.PI * 2; b.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7); bits.add(b); }
  bits.rotation.x = Math.PI / 2.3 - Math.PI / 2; g.add(bits);
  return { group: g, update: (t, f) => { inner.rotation.y = -t * 0.25; bits.rotation.y = t * 0.3; g.rotation.y = Math.sin(t * 0.15) * 0.25; glow.intensity = 1.5 + f * 2.5; } };
}

function screenTexture(c: THREE.Color) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 600;
  const x = cv.getContext('2d')!, hex = `#${c.getHexString()}`;
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  const draw = (t: number) => {
    x.fillStyle = '#0b0c10'; x.fillRect(0, 0, 1024, 600);
    x.fillStyle = '#ffffff10'; x.fillRect(0, 0, 1024, 54);
    x.fillStyle = '#ffffffcc'; x.font = '600 22px sans-serif'; x.textAlign = 'left'; x.fillText('Air quality', 34, 35);
    x.fillStyle = '#ffffff55'; x.font = '18px sans-serif'; x.fillText('Live · updated every 5 min', 180, 35);
    // cards
    const card = (cx: number, cy: number, cw: number, ch: number) => { x.fillStyle = '#ffffff0a'; x.beginPath(); x.roundRect(cx, cy, cw, ch, 14); x.fill(); };
    card(30, 80, 300, 240); card(350, 80, 644, 240); card(30, 340, 964, 230);
    x.lineWidth = 18; x.lineCap = 'round'; x.strokeStyle = '#ffffff12'; x.beginPath(); x.arc(180, 230, 95, Math.PI, Math.PI * 2); x.stroke();
    x.strokeStyle = hex; x.beginPath(); x.arc(180, 230, 95, Math.PI, Math.PI * (1.4 + 0.08 * Math.sin(t * 0.7))); x.stroke();
    x.fillStyle = '#fff'; x.font = '700 54px sans-serif'; x.textAlign = 'center'; x.fillText(String(Math.round(41 + 4 * Math.sin(t * 0.7))), 180, 222);
    x.fillStyle = '#ffffff66'; x.font = '18px sans-serif'; x.fillText('AQI · Good', 180, 262);
    x.strokeStyle = hex; x.lineWidth = 4; x.beginPath();
    for (let i = 0; i <= 60; i++) { const px = 380 + i * 10, py = 230 - 50 * Math.sin(i * 0.22 + t * 0.6) * Math.cos(i * 0.07) - i * 0.4; i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke();
    for (let i = 0; i < 24; i++) { const bh = 40 + 90 * Math.abs(Math.sin(i * 0.9 + t * 0.3)); x.fillStyle = i === 23 ? hex : '#ffffff1c'; x.beginPath(); x.roundRect(60 + i * 38, 540 - bh, 22, bh, 5); x.fill(); }
    tx.needsUpdate = true;
  };
  draw(0);
  return { tx, draw };
}
// a thin aluminium display on a stand
function screen(c: THREE.Color): Model {
  const g = new THREE.Group(), alu = M.alu();
  g.add(rbox(2.8, 1.66, 0.06, 0.04, alu));
  const st = screenTexture(c);
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.56), new THREE.MeshBasicMaterial({ map: st.tx, toneMapped: false }));
  disp.position.z = 0.031; g.add(disp);
  const gloss = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.56), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, color: '#ffffff' }));
  gloss.visible = false; g.add(gloss);
  const neck = rbox(0.28, 0.9, 0.05, 0.02, alu); neck.position.set(0, -1.2, -0.12); neck.rotation.x = 0.12; g.add(neck);
  const foot = rbox(0.9, 0.03, 0.6, 0.015, alu); foot.position.set(0, -1.66, -0.05); g.add(foot);
  shadows(g);
  let last = -1;
  return { group: g, update: (t) => { g.rotation.y = -0.25 + Math.sin(t * 0.2) * 0.2; const k = Math.floor(t * 6); if (k !== last) { last = k; st.draw(t); } } };
}

function windowsTexture(c: THREE.Color) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 512;
  const x = cv.getContext('2d')!;
  x.fillStyle = '#0d0e12'; x.fillRect(0, 0, 128, 512);
  for (let r = 0; r < 40; r++) for (let k = 0; k < 6; k++) {
    const on = Math.random() < 0.28;
    x.fillStyle = on ? (Math.random() < 0.15 ? `#${c.getHexString()}aa` : 'rgba(255,236,200,.55)') : 'rgba(255,255,255,.04)';
    x.fillRect(6 + k * 20, 6 + r * 12.6, 14, 7);
  }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
// the client / the public: a small plaza (real scanned plants + street lamp, a concrete bench)
function people(c: THREE.Color): Model {
  const g = new THREE.Group();
  const conc = M.concrete();
  const bench = rbox(2.0, 0.42, 0.55, 0.05, conc); bench.position.set(-0.15, FLOOR_Y + 0.21, 0.55); g.add(bench);
  const seat = rbox(1.9, 0.05, 0.5, 0.02, new THREE.MeshPhysicalMaterial({ color: '#6b4a32', roughness: 0.6, clearcoat: 0.3 })); seat.position.set(-0.15, FLOOR_Y + 0.445, 0.55); g.add(seat);
  const slab = rbox(3.4, 0.06, 2.4, 0.03, new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 0.8 })); slab.position.y = FLOOR_Y + 0.03; g.add(slab);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), M.led(c, 2.4)); led.position.set(-1.05, FLOOR_Y + 0.43, 0.83); g.add(led);
  shadows(g);
  loadModel('potted_plant_02').then((m) => {
    const a1 = fit(m, 1.25, 'y'); a1.position.set(-1.25, FLOOR_Y + 0.06, -0.45); stylize(a1); g.add(a1);
    loadModel('potted_plant_02').then((m2) => { const a2 = fit(m2, 0.95, 'y'); a2.position.set(1.35, FLOOR_Y + 0.06, 0.55); a2.rotation.y = 1.7; stylize(a2); g.add(a2); });
  }).catch(() => {});
  return { group: g, update: (t) => { g.rotation.y = 0.35 + Math.sin(t * 0.12) * 0.25; (led.material as THREE.MeshBasicMaterial).color.copy(c).multiplyScalar(Math.sin(t * 2.5) > 0.4 ? 2.6 : 0.4); } };
}

function cctv(c: THREE.Color): Model {
  const g = new THREE.Group(), white = M.white(), alu = M.alu();
  g.add(rbox(1.7, 0.56, 0.56, 0.14, white));
  const hood = rbox(1.85, 0.05, 0.7, 0.02, M.white()); hood.position.set(0.05, 0.33, 0); g.add(hood);
  const bezel = cyl(0.22, 0.24, 0.1, M.graphite(), 64); bezel.rotation.z = Math.PI / 2; bezel.position.x = 0.88; g.add(bezel);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 48), M.blackGlass()); lens.position.x = 0.9; lens.scale.x = 0.45; g.add(lens);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 12), M.led(c, 2.4)); led.position.set(0.93, 0.17, 0.12); g.add(led);
  const arm = cyl(0.05, 0.05, 0.9, alu, 24); arm.position.set(-0.4, -0.7, 0); g.add(arm);
  shadows(g);
  const stand = g.children.slice();
  loadModel('security_camera_01').then((m) => {
    const w = fit(m, 2.2, 'max'); w.position.y = -1.1; stylize(w); g.add(w); stand.forEach((o) => (o.visible = false));
  }).catch(() => {});
  return { group: g, update: (t) => { g.rotation.y = -0.7 + Math.sin(t * 0.3) * 0.4; } };
}

function ai(c: THREE.Color): Model {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 96, 96), M.graphite()); g.add(core);
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 2), M.frost(c)); g.add(shell);
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.22, 1)), new THREE.LineBasicMaterial({ color: '#c9ccd4', transparent: true, opacity: 0.25 }));
  g.add(wire);
  const band = rbox(1.42, 0.012, 1.42, 0.005, M.led(c, 2)); band.visible = false; g.add(band);
  const glow = new THREE.PointLight(c, 2, 2.5, 2); g.add(glow);
  shadows(g);
  return { group: g, update: (t, f) => { wire.rotation.y = shell.rotation.y = t * 0.15; glow.intensity = 1 + f * 2; } };
}

function db(c: THREE.Color): Model {
  const g = new THREE.Group(), alu = M.alu();
  for (let k = 0; k < 3; k++) {
    const d = cyl(0.88, 0.88, 0.48, alu, 96); d.position.y = -0.6 + k * 0.6; g.add(d);
    const seam = cyl(0.885, 0.885, 0.02, M.led(c, 1.6), 96); seam.position.y = -0.6 + k * 0.6 + 0.26; g.add(seam);
  }
  shadows(g);
  return { group: g, update: (t) => { g.rotation.y = t * 0.1; } };
}

function core(c: THREE.Color): Model {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 96, 96), M.frost(c)));
  const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), M.alu()); g.add(inner);
  g.add(new THREE.PointLight(c, 2, 2.5, 2));
  shadows(g);
  return { group: g, update: (t) => { inner.rotation.set(t * 0.3, t * 0.45, 0); } };
}

const BY_ICON: Record<string, (c: THREE.Color) => Model> = {
  sensor, particles: sensor, gas: sensor, weather: sensor, rain: sensor, wind: sensor,
  station, tripod: station, solar: station, battery: station,
  sim, logger: chip, edge: chip, api: chip, file: chip,
  cell: antenna, radio: antenna, wifi: antenna,
  cloud, server: db, database: db,
  dashboard: screen, map: screen, report: screen, alert: screen, phone: screen,
  camera: cctv, ai, people, flag: core,
};
export const makeModel = (icon: string, color: string): Model => { const m = (BY_ICON[icon] ?? core)(new THREE.Color(color)); stylize(m.group); return m; };
