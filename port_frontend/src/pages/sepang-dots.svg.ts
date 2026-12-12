// /sepang-dots.svg: Sepang International Circuit as a dotted line, built at compile time from the
// same OpenStreetMap trace the garage uses. The still version of the dot morph before the Garage
// (reduced motion, phones, no WebGL).
import { MAPS } from '../scripts/garage/maps';
import { sampleTrack } from '../scripts/trackdots';

export function GET() {
  const { pts } = sampleTrack(MAPS.sepang.d, 7.5);
  const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
  // the hero map's purple -> pink, varying around the lap
  const lap = (f: number) => {
    const t = 0.5 + 0.5 * Math.cos(f * Math.PI * 2);
    return hex(177 + (255 - 177) * t, 76 + (43 - 76) * t, 255 + (214 - 255) * t);
  };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const dots: string[] = [];
  for (const p of pts) {
    for (const side of [-1, 1]) {
      const x = r1(p.x + p.nx * 4.2 * side), y = r1(p.y + p.ny * 4.2 * side);
      // pit straight: red/white kerb blocks; elsewhere the lap gradient
      const c = p.pit ? (Math.floor(p.s / 14) % 2 ? '#e10600' : '#d8d8de') : lap(p.f);
      dots.push(`<circle cx="${x}" cy="${y}" r="${p.pit ? 2.9 : 2.5}" fill="${c}"/>`);
    }
  }
  const s = pts[0];
  const line = [-1.5, -0.5, 0.5, 1.5].map((k) => `<circle cx="${r1(s.x + s.nx * 4.2 * k)}" cy="${r1(s.y + s.ny * 4.2 * k)}" r="3.2" fill="#fff"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="150 20 700 580" width="700" height="580">
<defs><pattern id="g" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1.3" fill="#2a2a3a"/></pattern>
<filter id="b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter>
<g id="t">${dots.join('')}</g></defs>
<rect x="150" y="20" width="700" height="580" fill="url(#g)"/>
<use href="#t" filter="url(#b)" opacity=".55"/><use href="#t"/>${line}
</svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
}
