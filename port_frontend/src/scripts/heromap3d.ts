// Hero deployment map in 3D: Malaysia as ~13k dots lifted on real terrain, with a beam of
// light, rising data packets and pulse rings at each project site. Ported from
// reference/deployment-map-prototype.html. The map data lives in public/map/ as Int16 binaries
// (see index.json) and is fetched only when this module runs, after first paint.
//
// The canvas fills the whole hero; a view offset slides Malaysia to the right of the name.
// Phones: the map sits under the name, every 2nd dot, no bloom.
//
// "The dive" (desktop): setDive(0..1), driven by scroll, flies the camera from the map down
// to the featured site. Dots near the camera's track rise and part like clouds, the site's
// beam shoots up past the lens, and the camera lands low over a dense patch of local terrain
// with the site's station model (lazy-loaded from the Under-the-hood kit).
//
// "The morph" (desktop, before the Garage): enterMorph(slot) moves this same canvas (same WebGL
// context) into the slot; setMorph(0..1), driven by scroll, lifts the Malaysia dots off the map,
// swirls them and re-forms them into the Sepang International Circuit, then slides the track aside.
import {
  WebGLRenderer, Scene, Fog, PerspectiveCamera, ShaderMaterial, AdditiveBlending, BufferGeometry,
  BufferAttribute, Points, LineSegments, LineBasicMaterial, GridHelper, Group, Color, Vector2, Vector3,
  MeshBasicMaterial, Mesh, PlaneGeometry, SphereGeometry, RingGeometry, CanvasTexture, DoubleSide,
  ACESFilmicToneMapping, Box3, HemisphereLight, DirectionalLight, type Object3D,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MAPS } from './garage/maps';
import { sampleTrack } from './trackdots';

export type HeroSite = {
  id: string; tag: string; color: string; lat: number; lon: number; href: string; label: string;
  model?: string; // Under-the-hood station model for the dive, e.g. 'station' -> /under-the-hood/models/station.glb
};
export type HeroMap3D = {
  setActive(i: number): void;
  /** 0 = the hero map, 1 = landed over the active site. */
  setDive(p: number): void;
  /** Stop drawing (e.g. the hero is cut away after the dive). */
  setHidden(hidden: boolean): void;
  /** Measure the layout again (e.g. once the lights-out intro has cleared). */
  refit(): void;
  /** Lights-out hand-off: sweep in from high above onto the hero framing. */
  intro(): void;
  /** Move the canvas into `slot` and draw the dot morph there (desktop only). */
  enterMorph(slot: HTMLElement): void;
  /** Put the canvas back in the hero. */
  leaveMorph(): void;
  /** 0 = the map, ~0.5 = the circuit, 1 = the circuit slid aside. */
  setMorph(p: number): void;
  destroy(): void;
};

type Index = { lon0: number; lat0: number; q: number; hq: number; step: number; my: number; nb: number; myRings: number[]; nbRings: number[] };

const LON0 = 109.6, LAT0 = 4.1, KX = Math.cos((LAT0 * Math.PI) / 180), HS = 1.15;
const px = (lon: number) => (lon - LON0) * KX;
const pz = (lat: number) => -(lat - LAT0);
const elev = (h: number) => Math.pow(h, 0.85) * HS;
const BEAM_H = 2.6;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** True if this browser can make a WebGL context (cheap check, no renderer). */
export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

async function bin(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return new Int16Array(await r.arrayBuffer());
}

export async function initHeroMap3D(opts: {
  canvas: HTMLCanvasElement;       // fills `box`
  box: HTMLElement;                // the element the canvas covers (tags are positioned in it)
  tags: HTMLElement;               // layer for the site tags
  sites: HeroSite[];
  mobile: () => boolean;           // phone layout: no view offset, wider lens, fewer dots, no bloom
  clearLeft?: () => number;        // desktop: px from the box's left edge the map must stay right of
  onHover: (i: number) => void;    // a tag was hovered / focused
  onReady?: () => void;            // first frame is on screen
}): Promise<HeroMap3D> {
  const { canvas, box, tags, sites } = opts;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = opts.mobile();

  const [idx, myQ, nbQ, coQ] = await Promise.all([
    fetch('/map/index.json').then((r) => r.json() as Promise<Index>),
    bin('/map/my.bin'), bin('/map/nb.bin'), bin('/map/coast.bin'),
  ]);
  const Q = idx.q;

  // no MSAA backbuffer: desktop draws through the bloom composer into its own (non-MSAA) targets,
  // so a multisampled default framebuffer would only cost memory and bandwidth; dots are soft anyway
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  let dpr = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = ACESFilmicToneMapping;
  // shader error checks wait for each program to finish linking (a main-thread stall); dev keeps them
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const scene = new Scene();
  scene.fog = new Fog(0x07070a, 26, 52);
  const camera = new PerspectiveCamera(32, 1, 0.02, 200);

  let bloomOn = !phone;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.6, 0.45, 0.45);
  composer.addPass(bloom);
  const outPass = new OutputPass();
  composer.addPass(outPass);

  // round, additive dots; size grows a little with height and shrinks with distance.
  // Shared dive uniforms: dots near the camera's ground track rise and part (uPart), and
  // dots right in front of the lens fade instead of filling the screen (uLand).
  const dive = { uPart: { value: 0 }, uCam: { value: new Vector3() }, uLand: { value: 0 }, uMax: { value: 24 * dpr }, uMorph: { value: 0 }, uMC: { value: new Vector3() } };
  const sized: { u: { value: number }; base: number }[] = [];
  const dotMat = (size: number, opacity: number, part = true) => {
    const u = { value: size * renderer.getPixelRatio() };
    sized.push({ u, base: size });
    return new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { size: u, op: { value: opacity }, ...dive, uDoPart: { value: part ? 1 : 0 } },
      vertexShader: `attribute vec3 color; attribute float h; varying vec3 vC; varying float vA;
        uniform float size, uPart, uLand, uMax, uDoPart; uniform vec3 uCam;
        #ifdef MORPH
        attribute vec3 aTo; attribute vec4 aToC; attribute float aSeed; uniform float uMorph; uniform vec3 uMC;
        #endif
        void main(){
          vC=color; vec3 p=position; float sz=1.+h*.8;
          #ifdef MORPH
          // lift off, swirl round the circuit, land on the dot's place in the track (staggered)
          if(uMorph>0.){
            float t=clamp((uMorph-aSeed*.4)/.6,0.,1.), e=t*t*(3.-2.*t), lift=sin(3.14159*t);
            vec3 q=mix(p,aTo,e);
            vec2 rel=q.xz-uMC.xz; float r=length(rel);
            float a=lift*(1.1+fract(aSeed*7.31)*1.3)/(1.+r*.09), cs=cos(a), sn=sin(a);
            q.xz=uMC.xz+vec2(rel.x*cs-rel.y*sn, rel.x*sn+rel.y*cs)*(1.+.18*lift);
            q.y+=lift*(.5+fract(aSeed*3.17)*1.3)*(1.+r*.06);
            p=q; vC=mix(color,aToC.rgb,e); sz=mix(sz,aToC.w,e);
          }
          #endif
          vec2 d=p.xz-uCam.xz; float r=length(d); float R=.45+uCam.y*.22;
          float f=uPart*uDoPart*(1.-smoothstep(0.,R,r));
          p.y+=f*(.35+uCam.y*.2); p.xz+=(r>1e-4?d/r:vec2(0.))*f*R*.75;
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
          float z=-mv.z;
          gl_PointSize=min(size*sz*(18./z), uMax);
          vA=(1.-f*.6)*mix(1., smoothstep(.25,2.2,z), uLand)*smoothstep(.03,.2,z);
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; uniform float op;
        void main(){ vec2 d=gl_PointCoord-.5; float r=length(d); if(r>.5) discard; gl_FragColor=vec4(vC, smoothstep(.5,.15,r)*op*vA); }`,
    });
  };

  // terrain colour ramp: slate -> purple -> pink -> warm white on the peaks
  const stops: [number, Color][] = [[0, new Color('#2b3550')], [0.18, new Color('#4a3b8f')], [0.4, new Color('#b14cff')], [0.65, new Color('#ff2bd6')], [1, new Color('#ffd9f4')]];
  const rc = new Color();
  const ramp = (h: number) => {
    for (let i = 0; i < stops.length - 1; i++)
      if (h <= stops[i + 1][0]) return rc.copy(stops[i][1]).lerp(stops[i + 1][1], (h - stops[i][0]) / (stops[i + 1][0] - stops[i][0]));
    return rc.copy(stops[stops.length - 1][1]);
  };

  // Malaysia, plus a height lookup on its grid (for the dive's local terrain)
  const step = idx.step;
  let gLon = Infinity, gLat = Infinity;
  for (let i = 0; i < idx.my; i++) { gLon = Math.min(gLon, myQ[i * 3] / Q + LON0); gLat = Math.min(gLat, myQ[i * 3 + 1] / Q + LAT0); }
  const grid = new Map<number, number>();
  let mapGeo!: BufferGeometry, mapMat!: ShaderMaterial, nbMat!: ShaderMaterial;
  {
    const pos: number[] = [], col: number[] = [], hh: number[] = [];
    for (let i = 0; i < idx.my; i++) {
      const lon = myQ[i * 3] / Q + LON0, lat = myQ[i * 3 + 1] / Q + LAT0, h = myQ[i * 3 + 2] / idx.hq;
      const ix = Math.round((lon - gLon) / step), iy = Math.round((lat - gLat) / step);
      grid.set(ix * 4096 + iy, h);
      // phones: a checkerboard of the grid — half the dots, still even
      if (phone && (ix + iy) & 1) continue;
      pos.push(px(lon), elev(h), pz(lat));
      const k = ramp(Math.min(1, h * 1.25));
      col.push(k.r, k.g, k.b);
      hh.push(h);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('h', new BufferAttribute(new Float32Array(hh), 1));
    mapGeo = g; mapMat = dotMat(phone ? 2.9 : 2.2, 0.95);
    if (!phone) mapMat.defines = { MORPH: '' };   // the morph's variant from the start (uMorph = 0 skips it), so it never recompiles
    scene.add(new Points(g, mapMat));
  }
  /** Terrain height (0..1) at lon/lat, bilinear on the dot grid; null over the sea. */
  const heightAt = (lon: number, lat: number) => {
    const fx = (lon - gLon) / step, fy = (lat - gLat) / step, x0 = Math.floor(fx), y0 = Math.floor(fy);
    let sum = 0, w = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const h = grid.get((x0 + dx) * 4096 + y0 + dy);
      if (h == null) continue;
      const k = (dx ? fx - x0 : 1 - (fx - x0)) * (dy ? fy - y0 : 1 - (fy - y0));
      sum += h * k; w += k;
    }
    return w < 0.3 ? null : sum / w;
  };

  // neighbours: faint flat dots
  {
    const n = idx.nb, stride = phone ? 2 : 1, m = Math.ceil(n / stride);
    const pos = new Float32Array(m * 3), col = new Float32Array(m * 3), c = new Color('#2a2a3a');
    for (let i = 0, j = 0; i < n; i += stride, j++) {
      pos[j * 3] = px(nbQ[i * 2] / Q + LON0); pos[j * 3 + 2] = pz(nbQ[i * 2 + 1] / Q + LAT0);
      col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('h', new BufferAttribute(new Float32Array(m), 1));
    nbMat = dotMat(1.6, 0.8);
    scene.add(new Points(g, nbMat));
  }
  // coastlines: every ring as one segment list per colour (two draw calls instead of 41)
  const coastMats: LineBasicMaterial[] = [];
  {
    let at = 0;
    const segs = (rings: number[], y: number) => {
      const out: number[] = [];
      for (const len of rings) {
        for (let k = 0; k < len - 1; k++) {
          const a = (at + k) * 2, b = a + 2;
          out.push(px(coQ[a] / Q + LON0), y, pz(coQ[a + 1] / Q + LAT0), px(coQ[b] / Q + LON0), y, pz(coQ[b + 1] / Q + LAT0));
        }
        at += len;
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
      return g;
    };
    const mm = new LineBasicMaterial({ color: 0x6a4cc8, transparent: true, opacity: 0.55 });
    const nm = new LineBasicMaterial({ color: 0x1c1c28, transparent: true, opacity: 0.9 });
    coastMats.push(mm, nm);
    scene.add(new LineSegments(segs(idx.myRings, 0.01), mm));
    scene.add(new LineSegments(segs(idx.nbRings, 0), nm));
  }
  // faint sea grid
  const sea = new GridHelper(60, 60, 0x15151e, 0x101018); sea.position.y = -0.02; scene.add(sea);
  const seaMat = sea.material as LineBasicMaterial; seaMat.transparent = true;

  // sites: beam + rising packets + pulse rings
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const x = c.getContext('2d')!; const gr = x.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
    return new CanvasTexture(c);
  })();
  const beamGeo = new PlaneGeometry(0.07, BEAM_H).translate(0, BEAM_H / 2, 0), coreGeo = new SphereGeometry(0.06, 16, 12);
  const ringGeo = new RingGeometry(0.1, 0.13, 48), pkGeo = new SphereGeometry(0.035, 10, 8);

  // tags of sites that sit close together (KL / Sepang) are pushed apart sideways
  const nudge = sites.map(() => ({ dx: 0, dy: 0 }));
  for (let a = 0; a < sites.length; a++)
    for (let b = a + 1; b < sites.length; b++) {
      if (Math.hypot(sites[a].lon - sites[b].lon, sites[a].lat - sites[b].lat) > 1.2) continue;
      const [n, s] = sites[a].lat >= sites[b].lat ? [a, b] : [b, a];
      nudge[n] = { dx: 1.6, dy: 0.25 }; nudge[s] = { dx: -1.6, dy: -0.1 };
    }

  const tagFrag = document.createDocumentFragment();
  const objs = sites.map((s, i) => {
    const ground = elev(heightAt(s.lon, s.lat) ?? 0);
    const grp = new Group(); grp.position.set(px(s.lon), 0, pz(s.lat)); scene.add(grp);
    const col = new Color(s.color);
    const beamMat = new MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6), map: beamTex, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    const beam = new Group(); grp.add(beam);
    for (let k = 0; k < 2; k++) { const b = new Mesh(beamGeo, beamMat); b.rotation.y = (k * Math.PI) / 2; beam.add(b); }
    const core = new Mesh(coreGeo, new MeshBasicMaterial({ color: col.clone().multiplyScalar(1.4) })); core.position.y = 0.05; grp.add(core);
    const rings = [0, 1].map(() => {
      const r = new Mesh(ringGeo, new MeshBasicMaterial({ color: col.clone().multiplyScalar(1.5), transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
      r.rotation.x = -Math.PI / 2; r.position.y = 0.02; grp.add(r); return r;
    });
    const pk = [0, 1, 2].map(() => {
      const m = new Mesh(pkGeo, new MeshBasicMaterial({ color: col.clone().lerp(new Color('#fff'), 0.5).multiplyScalar(2), transparent: true }));
      grp.add(m); return m;
    });
    const el = document.createElement('a');
    el.className = 'tg'; el.href = s.href; el.style.setProperty('--c', s.color);
    el.setAttribute('aria-label', s.label);
    const b = document.createElement('b'); b.textContent = s.tag; el.appendChild(b);
    el.addEventListener('pointerenter', () => opts.onHover(i));
    el.addEventListener('focus', () => opts.onHover(i));
    tagFrag.appendChild(el);
    return { grp, beam, beamMat, core, rings, pk, el, ground, phase: i * 0.37, nudge: nudge[i], top: new Vector3(), tf: '' };
  });
  tags.replaceChildren(tagFrag);

  let active = 0;
  const setActive = (i: number) => {
    if (diveP > 0.001) return; // the dive locks onto the site it started from
    active = i;
    objs.forEach((o, k) => o.el.classList.toggle('on', k === i));
    kick();
  };

  // --- the dive's landing: a dense patch of local terrain + the site's station model --------
  const R_PATCH = 0.42, FINE = 0.0075; // degrees
  let patch: { site: number; pts: Points; mat: ShaderMaterial } | null = null;
  const buildPatch = (si: number) => {
    if (patch?.site === si) return;
    if (patch) { scene.remove(patch.pts); patch.pts.geometry.dispose(); patch.mat.dispose(); }
    const s = sites[si], pos: number[] = [], col: number[] = [], hh: number[] = [];
    for (let lat = s.lat - R_PATCH; lat <= s.lat + R_PATCH; lat += FINE)
      for (let lon = s.lon - R_PATCH; lon <= s.lon + R_PATCH; lon += FINE) {
        const r = Math.hypot(lon - s.lon, lat - s.lat);
        if (r > R_PATCH) continue;
        let h = heightAt(lon, lat);
        if (h == null) continue;
        h = Math.max(0, h + 0.012 * Math.sin(lon * 310) * Math.cos(lat * 270) + 0.008 * Math.sin((lon + lat) * 900));
        const j = 0.25 * FINE; // a touch of jitter so the patch doesn't read as a grid
        pos.push(px(lon + (Math.sin(lat * 7e3) * j)), elev(h), pz(lat + (Math.cos(lon * 7e3) * j)));
        const k = ramp(Math.min(1, h * 1.25 + 0.08)).clone().multiplyScalar(1 - 0.5 * ss(0.6 * R_PATCH, R_PATCH, r));
        col.push(k.r, k.g, k.b); hh.push(0);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('h', new BufferAttribute(new Float32Array(hh), 1));
    const mat = dotMat(0.2, 0, false);
    const pts = new Points(g, mat); scene.add(pts);
    patch = { site: si, pts, mat };
  };

  const models = new Map<string, Promise<Object3D | null>>();
  // the station's lights are in the scene from the start: adding them later would change the light
  // count and recompile the station's materials at the moment the dive lands (the dots ignore lights)
  const lights = new Group();
  lights.add(new HemisphereLight(0xc9b8ff, 0x201830, 1.6));
  { const sun = new DirectionalLight(0xffd8f0, 2.6); sun.position.set(-2, 3, 2); lights.add(sun); }
  if (!phone) scene.add(lights);
  let station: { site: number; obj: Object3D } | null = null;
  const getModel = (name: string) => {
    if (!models.has(name)) models.set(name, (async () => {
      try {
        const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/libs/meshopt_decoder.module.js'),
        ]);
        const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
        const g = await l.loadAsync(`/under-the-hood/models/${name}.glb`);
        const obj = g.scene;
        const b = new Box3().setFromObject(obj), size = b.getSize(new Vector3());
        const k = 0.2 / size.y;
        obj.scale.setScalar(k);
        obj.position.set(-(b.min.x + size.x / 2) * k, -b.min.y * k, -(b.min.z + size.z / 2) * k);
        const wrap = new Group(); wrap.add(obj);
        return wrap;
      } catch (e) { console.warn('dive: station model failed', e); return null; }
    })());
    return models.get(name)!;
  };
  const loadStation = (si: number) => {
    const name = sites[si].model;
    if (!name || station?.site === si) return;
    getModel(name).then((wrap) => {
      if (!wrap || diveSite !== si) return;
      const o = objs[si];
      wrap.position.set(o.grp.position.x, o.ground, o.grp.position.z);
      wrap.rotation.y = -0.6;
      scene.add(wrap);
      if (station && station.obj !== wrap) scene.remove(station.obj);
      station = { site: si, obj: wrap };
      kick();
    });
  };

  // --- the morph: every Malaysia dot gets a place in the Sepang circuit ----------------------
  // Targets: ~62% of the dots form the track (4 lanes, lap-gradient colours, red/white kerbs on
  // the pit straight, a white start line); the rest lay a faint dot grid around it. Dots and
  // targets are paired west-to-east so the flow reads as one movement, not noise.
  const SEPANG = new Vector3(px(101.738), 0, pz(2.761)); // the circuit sits where Sepang is on the map
  const TS = 6.5 / 610;                                    // path units (garage/maps.ts) -> world
  const M_DIR = new Vector3(0.4, 9, 7.2);                  // camera direction over the circuit
  const trackOutline: Vector3[] = [];
  let morphBuilt = false;
  const buildMorph = () => {
    if (morphBuilt) return;
    morphBuilt = true;
    const P = mapGeo.getAttribute('position').array as Float32Array, n = P.length / 3;
    const wx = (x: number) => SEPANG.x + (x - 500) * TS, wz = (y: number) => SEPANG.z + (y - 310) * TS;
    let rs = 11;
    const rand = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
    const T: { x: number; y: number; z: number; c: [number, number, number, number]; seed: number }[] = [];

    const fine = sampleTrack(MAPS.sepang.d, 6);
    fine.pts.forEach((q, i) => { if (i % 8 === 0) trackOutline.push(new Vector3(wx(q.x), 0, wz(q.y))); });
    // 1) ground: a jittered grid around the circuit, kept off the tarmac, dimming to the edges
    const area = 700 * 580, g = Math.sqrt(area / (n * 0.36));
    for (let y = 20; y <= 600; y += g)
      for (let x = 150; x <= 850; x += g) {
        let near = Infinity;
        for (const q of fine.pts) { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d < near) near = d; }
        if (near < 13 * 13) continue;
        const r = Math.hypot((x - 500) / 350, (y - 310) / 290);
        const k = 0.17 * (1 - ss(0.55, 1.05, r)) * (0.7 + 0.3 * rand());
        if (k <= 0.01) continue;
        T.push({ x: wx(x + (rand() - 0.5) * g * 0.3), y: 0, z: wz(y + (rand() - 0.5) * g * 0.3), c: [k * 0.9, k * 0.9, k * 1.2, 0.7], seed: rand() * 0.85 });
      }
    // 2) the track: 4 lanes across the racing line with whatever dots are left
    const LANES = [-1.5, -0.5, 0.5, 1.5], per = Math.max(8, Math.floor((n - T.length) / LANES.length));
    const lap = sampleTrack(MAPS.sepang.d, fine.length / per);
    const c = new Color(), a = new Color('#b14cff'), b = new Color('#ff2bd6');
    for (const q of lap.pts)
      for (const l of LANES) {
        if (T.length >= n) break;
        const edge = Math.abs(l) > 1, start = q.s < lap.length / per * 1.5;
        let w = edge ? 0.95 : 1.05;
        if (start) { c.setRGB(1, 1, 1); w = 1.5; }
        else if (q.pit) {
          if (edge) { if (Math.floor(q.s / 14) % 2) c.setRGB(0.95, 0.03, 0.01); else c.setRGB(0.48, 0.48, 0.52); w = 1.1; }
          else c.setRGB(0.2, 0.19, 0.24);
        } else c.copy(a).lerp(b, 0.5 + 0.5 * Math.cos(q.f * Math.PI * 2)).multiplyScalar(edge ? 0.62 : 0.85);
        T.push({ x: wx(q.x + q.nx * l * 3), y: 0.012, z: wz(q.y + q.ny * l * 3), c: [c.r, c.g, c.b, w], seed: 0.55 * q.f + 0.45 * rand() });
      }
    // rounding leftovers: more faint ground
    while (T.length < n) T.push({ x: wx(150 + rand() * 700), y: 0, z: wz(20 + rand() * 580), c: [0.05, 0.05, 0.07, 0.6], seed: rand() });
    T.length = n;

    // pair west-to-east
    const key = (x: number, z: number) => x + 0.35 * z;
    const src = Array.from({ length: n }, (_, i) => i).sort((i, j) => key(P[i * 3], P[i * 3 + 2]) - key(P[j * 3], P[j * 3 + 2]));
    T.sort((p, q) => key(p.x, p.z) - key(q.x, q.z));
    const to = new Float32Array(n * 3), tc = new Float32Array(n * 4), sd = new Float32Array(n);
    src.forEach((i, k) => {
      const t = T[k];
      to.set([t.x, t.y, t.z], i * 3); tc.set(t.c, i * 4); sd[i] = t.seed;
    });
    mapGeo.setAttribute('aTo', new BufferAttribute(to, 3));
    mapGeo.setAttribute('aToC', new BufferAttribute(tc, 4));
    mapGeo.setAttribute('aSeed', new BufferAttribute(sd, 1));
  };

  // --- framing ------------------------------------------------------------------------------
  // the prototype's camera and view-offset trick, but fitted to the screen — the whole country
  // (west tip of the Peninsula to east Sabah) lands in the space right of the name on desktop,
  // and fills the block under it on phones
  const v = new Vector3();
  const target = new Vector3(0.9, 0, 0.6), baseDir = new Vector3(-2, 19.5, 16).sub(target);
  const basePos = new Vector3();
  const EDGE = [[99.65, 6.45], [103.4, 1.25], [119.3, 5.3], [116.9, 7.05], [104.3, 1.45], [116.6, 6.4]].map(([lon, lat]) => new Vector3(px(lon), 0, pz(lat)));
  let W = 0, H = 0, sizedDpr = 0, isPhone = phone, offX = 0, offY = 0;
  let stage: 'hero' | 'morph' = 'hero', host: HTMLElement = box, morphP = 0;
  const mPos0 = new Vector3(), mPos1 = new Vector3(), mOff0 = new Vector2(), mOff1 = new Vector2();
  /** Camera offset from `c` along `dir` that fits `pts` into fw x fh of the canvas, + the 2D nudge to centre them. */
  const fitTo = (c: Vector3, dir: Vector3, pts: Vector3[], fw: number, fh: number, out: Vector3, off: Vector2) => {
    const bounds = () => {
      camera.position.copy(c).add(out); camera.lookAt(c); camera.updateMatrixWorld();
      let lo = Infinity, hi = -Infinity, top = Infinity, bot = -Infinity;
      for (const e of pts) { v.copy(e).project(camera); lo = Math.min(lo, v.x); hi = Math.max(hi, v.x); top = Math.min(top, -v.y); bot = Math.max(bot, -v.y); }
      return [((lo + 1) / 2) * W, ((hi + 1) / 2) * W, ((top + 1) / 2) * H, ((bot + 1) / 2) * H];
    };
    out.copy(dir);
    for (let k = 0; k < 3; k++) { const [a, b, cc, d] = bounds(); out.multiplyScalar(Math.max((b - a) / (W * fw), (d - cc) / (H * fh))); }
    const [a, b, cc, d] = bounds();
    off.set(W / 2 - (a + b) / 2, H * 0.47 - (cc + d) / 2);
  };
  const span = () => {
    camera.position.copy(target).add(basePos); camera.lookAt(target); camera.updateMatrixWorld();
    let lo = Infinity, hi = -Infinity, top = Infinity, bot = -Infinity;
    for (const e of EDGE) {
      v.copy(e).project(camera);
      lo = Math.min(lo, v.x); hi = Math.max(hi, v.x); top = Math.min(top, -v.y); bot = Math.max(bot, -v.y);
    }
    return [((lo + 1) / 2) * W, ((hi + 1) / 2) * W, ((top + 1) / 2) * H, ((bot + 1) / 2) * H];
  };
  const size = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    // same size (e.g. moving between the hero and the morph slot): keep the GPU buffers
    if (w !== W || h !== H || renderer.getPixelRatio() !== sizedDpr) {
      W = w; H = h; sizedDpr = renderer.getPixelRatio();
      renderer.setSize(W, H, false); composer.setSize(W, H); bloom.setSize(W, H);
    }
    isPhone = opts.mobile();
    camera.aspect = W / H;
    if (stage === 'morph') {
      camera.fov = 34; camera.clearViewOffset(); camera.updateProjectionMatrix();
      fitTo(target, baseDir, EDGE, 0.86, 0.66, mPos0, mOff0);
      fitTo(SEPANG, M_DIR, trackOutline, 0.6, 0.6, mPos1, mOff1);
      kick();
      return;
    }
    camera.fov = isPhone ? 46 : 32;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // room for the map: right of the name, short of the right edge (drift + parallax need a margin)
    const L = isPhone ? W * 0.04 : Math.min(W * 0.55, (opts.clearLeft?.() ?? W * 0.3) + W * 0.03);
    const R = isPhone ? W * 0.96 : W - Math.max(24, W * 0.035);
    basePos.copy(baseDir);
    for (let k = 0; k < 3; k++) {
      const [a, b, c, d] = span();
      basePos.multiplyScalar(Math.max((b - a) / (R - L), (d - c) / (H * 0.8)));
    }
    const [a, b, c, d] = span();
    offX = (L + R) / 2 - (a + b) / 2;           // centre the country in [L, R]
    offY = (isPhone ? H * 0.52 : H * 0.47) - (c + d) / 2;
    kick();
  };

  let mx = 0, my = 0, smx = 0, smy = 0;
  const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; } };
  if (!reduce) addEventListener('pointermove', onMove, { passive: true });

  // --- the dive -----------------------------------------------------------------------------
  let diveP = 0, diveSite = -1, introAt = -1;
  const heroPos = new Vector3(), look = new Vector3(), siteV = new Vector3(), landPos = new Vector3(), landLook = new Vector3();
  const b1 = new Vector3(), b2 = new Vector3(), camTrack = new Vector3();
  const bez = (out: Vector3, p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number) => {
    const u = 1 - t;
    return out.set(0, 0, 0).addScaledVector(p0, u * u * u).addScaledVector(p1, 3 * u * u * t).addScaledVector(p2, 3 * u * t * t).addScaledVector(p3, t * t * t);
  };

  let last = performance.now();
  function draw(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (stage === 'morph') { drawMorph(); return; }
    const t = now / 1000;
    smx += (mx - smx) * Math.min(1, dt * 3); smy += (my - smy) * Math.min(1, dt * 3);
    const calm = 1 - ss(0, 0.25, diveP);                    // drift + parallax die away as the dive starts
    const drift = reduce ? 0 : Math.sin(t * 0.12) * 1.4 * calm;
    const k = basePos.length() / baseDir.length();          // drift + parallax scale with the fitted distance
    const par = isPhone ? 0 : calm;
    heroPos.set(
      target.x + basePos.x + k * (drift * (isPhone ? 0.3 : 0.6) + smx * 1.1 * par),
      target.y + basePos.y - k * smy * 1.2 * par,
      target.z + basePos.z + k * (reduce ? 0 : Math.cos(t * 0.12) * (isPhone ? 0.4 : 0.6) * calm));
    look.copy(target);
    let fov = isPhone ? 46 : 32, ox = offX, oy = offY;

    // lights-out hand-off: start high and further out, settle onto the hero framing
    if (introAt >= 0) {
      const q = clamp01((now - introAt) / 1900), e = 1 - Math.pow(1 - q, 3);
      v.copy(basePos).multiplyScalar(1.6).applyAxisAngle(camera.up, -0.1).add(target); v.y += basePos.length() * 0.35; // higher + further out, same side
      heroPos.lerpVectors(v, heroPos, e);
      if (q >= 1) introAt = -1;
    }

    if (diveP > 0 && diveSite >= 0) {
      const o = objs[diveSite], p = diveP;
      siteV.set(o.grp.position.x, o.ground, o.grp.position.z);
      landPos.set(siteV.x - 0.34, siteV.y + 0.3, siteV.z + 0.64);
      landLook.set(siteV.x + 0.02, siteV.y + 0.075, siteV.z);
      // tilt down + fly in: high over the site first, then sink to the landing pose
      b1.copy(siteV).addScaledVector(v.copy(heroPos).sub(look), 0.42);
      b2.set(siteV.x - 0.25, siteV.y + 2.4, siteV.z + 1.3);
      const u = easeInOut(clamp01(p / 0.86));
      bez(camera.position, heroPos, b1, b2, landPos, u);
      look.lerp(landLook, 1 - Math.pow(1 - clamp01(p / 0.5), 2));
      const off = 1 - ss(0, 0.4, p);
      ox *= off; oy *= off;
      fov += (40 - fov) * ss(0.2, 0.85, p);
      camTrack.copy(camera.position);
    } else {
      camera.position.copy(heroPos);
      camTrack.set(0, 99, 0);
    }
    camera.lookAt(look);
    if (camera.fov !== fov || !camera.view?.enabled || camera.view.offsetX !== -ox || camera.view.offsetY !== -oy) {
      camera.fov = fov;
      camera.setViewOffset(W, H, -ox, -oy, W, H);
      camera.updateProjectionMatrix();
    }

    // clouds of dots part around the camera's track; they settle before the landing
    dive.uCam.value.copy(camTrack);
    dive.uPart.value = diveP > 0 ? Math.sin(Math.PI * clamp01(diveP / 0.8)) * ss(0, 0.12, diveP) : 0;
    dive.uLand.value = ss(0.32, 0.7, diveP);
    dive.uMax.value = (24 - 17 * dive.uLand.value) * renderer.getPixelRatio();
    coastMats[0].opacity = 0.55 * (1 - 0.7 * dive.uLand.value);
    if (patch) patch.mat.uniforms.op.value = 0.95 * ss(0.5, 0.82, diveP);
    if (station) station.obj.visible = diveP > 0.45;

    objs.forEach((o, i) => {
      const on = i === active ? 1 : 0;
      const isDive = i === diveSite && diveP > 0;
      const shoot = isDive ? ss(0.12, 0.6, diveP) : 0;           // the beam shoots up past the lens
      const others = diveP > 0 && !isDive ? 1 - ss(0, 0.3, diveP) : 1;
      o.grp.position.y = isDive ? o.ground * ss(0.3, 0.7, diveP) : 0; // the site settles onto its terrain
      const near = isDive ? ss(0.28, 0.6, diveP) : 0;             // close up: thin beam, no core / rings
      o.beam.scale.set(1 - 0.88 * near, 1 + shoot * 9, 1 - 0.88 * near);
      o.core.scale.setScalar(1 - 0.85 * near);
      o.beamMat.opacity = (0.45 + on * 0.55) * others;
      o.core.visible = others > 0.05;
      o.rings.forEach((r, k) => {
        const p = reduce ? 0.5 : (t * 0.6 + k * 0.5 + o.phase) % 1;
        r.scale.setScalar((1 + p * (2.5 + on * 2)) * (1 - 0.8 * near));
        (r.material as MeshBasicMaterial).opacity = (1 - p) * (0.5 + on * 0.5) * others * (1 - 0.9 * near);
      });
      o.pk.forEach((m, k) => {
        const p = reduce ? k / 3 : (t * (0.35 + on * 0.25) + k / 3 + o.phase) % 1;
        m.position.y = 0.1 + p * 2.5 * (1 + shoot * 3);
        (m.material as MeshBasicMaterial).opacity = (1 - p) * others;
        m.scale.setScalar((1 - p * 0.6) * (1 + on * 0.6) * (1 - 0.8 * near));
      });
      o.top.copy(o.grp.position);
      o.top.x += o.nudge.dx * 0.35;
      o.top.y = 0.55 + on * 0.35 + o.nudge.dy;
      v.copy(o.top).project(camera);
      const tf = `translate3d(${(((v.x + 1) / 2) * W).toFixed(1)}px, ${(((1 - v.y) / 2) * H).toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (tf !== o.tf) { o.el.style.transform = tf; o.tf = tf; }
    });
    if (bloomOn && !isPhone) composer.render(); else renderer.render(scene, camera);
  }

  // the morph, scrubbed by scroll: country -> lift + swirl -> Sepang -> slide aside
  function drawMorph() {
    const p = morphP;
    const u = easeInOut(clamp01((p - 0.03) / 0.47));
    const slide = ss(0.55, 0.88, p);
    look.lerpVectors(target, SEPANG, u);
    v.lerpVectors(mPos0, mPos1, u).multiplyScalar(1 + 0.22 * Math.sin(Math.PI * u));
    v.applyAxisAngle(camera.up, 0.3 * Math.sin(Math.PI * u) - 0.4 * slide);
    camera.position.copy(look).add(v);
    camera.lookAt(look);
    const ox = mOff0.x + (mOff1.x - mOff0.x) * u - W * 0.45 * slide, oy = mOff0.y + (mOff1.y - mOff0.y) * u;
    camera.fov = 34;
    camera.setViewOffset(W, H, -ox, -oy, W, H);
    camera.updateProjectionMatrix();

    dive.uMorph.value = ss(0.05, 0.48, p);
    dive.uMC.value.copy(SEPANG);
    dive.uPart.value = 0; dive.uLand.value = 0; dive.uMax.value = 24 * renderer.getPixelRatio();
    const fade = 1 - ss(0.02, 0.2, p);   // neighbours, coastlines and the sea grid go first
    nbMat.uniforms.op.value = 0.8 * fade;
    coastMats[0].opacity = 0.55 * fade; coastMats[1].opacity = 0.9 * fade; seaMat.opacity = fade;
    mapMat.uniforms.op.value = 0.95 * (1 - ss(0.7, 0.95, p));
    objs.forEach((o) => (o.grp.visible = false));
    if (patch) patch.pts.visible = false;
    if (station) station.obj.visible = false;
    if (bloomOn) composer.render(); else renderer.render(scene, camera);
  }

  // frame loop: only while the hero is on screen and the tab is visible. A slow GPU first drops
  // resolution, then bloom, so the page stays smooth. Reduced motion: draw on demand only.
  let running = false, raf = 0, visible = true, hidden = false, slow = 0, frames = 0, pending = 0;
  const loop = (now: number) => {
    const dt = now - last;
    if (frames++ > 30 && dt > 22 && dt < 200) slow++; else if (slow > 0) slow -= 0.25;
    if (slow > 45) {
      slow = 0; frames = 0;
      if (dpr > 1) { dpr = 1; renderer.setPixelRatio(1); sized.forEach((s) => (s.u.value = s.base)); size(); }
      else bloomOn = false;
    }
    draw(now);
    raf = requestAnimationFrame(loop);
  };
  /** Redraw once soon (reduced motion, or anything that changes while the loop is paused). */
  function kick() {
    if (running || (hidden && stage === 'hero') || (!visible && stage === 'morph') || pending) return;
    pending = requestAnimationFrame((n) => { pending = 0; draw(n); });
  }
  const sync = () => {
    // the morph has no motion of its own: it draws only when setMorph() changes it (kick)
    const want = visible && stage === 'hero' && !hidden && !document.hidden && (!reduce || introAt >= 0);
    if (want && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(loop); }
    else if (!want && running) { running = false; cancelAnimationFrame(raf); }
  };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); kick(); });
  io.observe(box);
  document.addEventListener('visibilitychange', sync);
  const ro = new ResizeObserver(size);
  ro.observe(box);
  const home = canvas.parentElement!, homeNext = canvas.nextSibling;
  const rehost = (el: HTMLElement) => {
    io.unobserve(host); ro.unobserve(host);
    host = el; io.observe(el); ro.observe(el);
    size(); sync(); kick();
  };
  // --- warm-up: compile every shader the page will use in the background (parallel compile) before
  //     the first frame, instead of stalling the page when each is first drawn. Each pass is
  //     compiled where it really renders: scene + bloom into a render target, the output pass to screen.
  const compileTo = (sc: Scene | Object3D, rt: typeof composer.readBuffer | null, into: Scene = scene) => {
    renderer.setRenderTarget(rt);
    const p = renderer.compileAsync(sc, camera, into);
    renderer.setRenderTarget(null);
    return p;
  };
  const warm = async () => {
    const quad = new PlaneGeometry(2, 2), passes = new Scene(), out = new Scene();
    for (const m of [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]) passes.add(new Mesh(quad, m));
    // the output pass sets its defines on its first render; set them now so that render reuses this program
    const op = outPass as unknown as { _outputColorSpace: string | null; _toneMapping: number | null };
    op._outputColorSpace = renderer.outputColorSpace; op._toneMapping = renderer.toneMapping;
    outPass.material.defines = { SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' };
    outPass.material.needsUpdate = true;
    out.add(new Mesh(quad, outPass.material));
    const desk = !phone;
    await Promise.all(desk
      ? [compileTo(scene, composer.readBuffer), compileTo(passes, composer.readBuffer, passes), compileTo(out, null, out)]
      : [compileTo(scene, null)]);
  };
  try { await warm(); } catch (e) { console.warn('hero map: warm-up skipped', e); }

  size();
  setActive(0);
  draw(performance.now());
  sync();
  requestAnimationFrame(() => opts.onReady?.());

  // desktop, once the page is idle: build the morph's targets and fetch + compile the dive's station,
  // so neither stalls the page the moment it starts
  if (!phone && !reduce) {
    const later = (fn: () => void, ms: number) => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : fn()), ms);
    later(buildMorph, 1500);
    const name = sites.find((x) => x.model)?.model;
    if (name) later(() => getModel(name).then(async (wrap) => {
      if (!wrap) return;
      await compileTo(wrap, composer.readBuffer);
      wrap.traverse((o) => { const m = (o as Mesh).material as MeshBasicMaterial | undefined; if (m?.map) renderer.initTexture(m.map); });
    }), 3500);
  }

  return {
    setActive,
    setDive(p: number) {
      p = clamp01(p);
      if (p > 0 && diveP === 0) {
        diveSite = active;                 // lock onto the featured site
        buildPatch(diveSite);
        loadStation(diveSite);
      }
      diveP = p;
      kick();
    },
    refit: () => size(),
    setHidden(h: boolean) { if (h !== hidden) { hidden = h; sync(); kick(); } },
    intro() { if (!reduce && !isPhone) { introAt = performance.now(); sync(); } },
    enterMorph(slot: HTMLElement) {
      if (stage === 'morph') return;
      buildMorph();
      stage = 'morph';
      slot.appendChild(canvas);   // same canvas, same WebGL context
      rehost(slot);
    },
    leaveMorph() {
      if (stage === 'hero') return;
      stage = 'hero';
      home.insertBefore(canvas, homeNext);
      objs.forEach((o) => (o.grp.visible = true));
      if (patch) patch.pts.visible = true;
      nbMat.uniforms.op.value = 0.8; coastMats[1].opacity = 0.9; seaMat.opacity = 1;
      mapMat.uniforms.op.value = 0.95; dive.uMorph.value = 0;
      rehost(box);
    },
    setMorph(p: number) { morphP = clamp01(p); kick(); },
    destroy() {
      running = false; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', sync);
      renderer.dispose();
    },
  };
}
