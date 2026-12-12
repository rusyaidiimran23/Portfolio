// Sample a drawn track layout (an "M x y L x y … Z" path from garage/maps.ts) into evenly spaced
// points along the racing line. Used by the hero map's dot morph (3D) and the static dotted track
// image (/sepang-dots.svg), so both draw the same circuit.

export type TrackPt = {
  x: number; y: number;   // path units (viewBox 0 0 1000 620)
  s: number;              // distance from the start line along the lap
  f: number;              // s / lap length, 0..1
  nx: number; ny: number; // unit normal (left of the race direction)
  pit: boolean;           // on the start/finish (pit) straight
};

export function parsePath(d: string): [number, number][] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) {
    const p = out[out.length - 1];
    if (!p || Math.hypot(n[i] - p[0], n[i + 1] - p[1]) > 1e-6) out.push([n[i], n[i + 1]]);
  }
  const a = out[0], b = out[out.length - 1];
  if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) out.push([a[0], a[1]]); // close the lap
  return out;
}

/** Points every `spacing` path units around the lap, from the start line in race direction. */
export function sampleTrack(d: string, spacing: number) {
  const v = parsePath(d);
  const seg = v.slice(0, -1).map((p, i) => {
    const q = v[i + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return { p, q, len, head: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  });
  const at: number[] = [];
  let length = 0;
  for (const s of seg) { at.push(length); length += s.len; }

  // the pit straight: the run of near-straight segments either side of the start line
  const TOL = (6 * Math.PI) / 180, h0 = seg[0].head;
  const off = (h: number) => Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0)));
  let fwd = 0; while (fwd + 1 < seg.length && off(seg[fwd + 1].head) < TOL) fwd++;
  let back = seg.length - 1; while (back > fwd && off(seg[back].head) < TOL) back--;
  const pitTo = at[fwd] + seg[fwd].len, pitFrom = back + 1 < seg.length ? at[back + 1] : length;

  const pts: TrackPt[] = [];
  const n = Math.max(8, Math.round(length / spacing));
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (i / n) * length;
    while (k + 1 < seg.length && at[k + 1] <= s) k++;
    const g = seg[k], u = g.len ? (s - at[k]) / g.len : 0;
    pts.push({
      x: g.p[0] + (g.q[0] - g.p[0]) * u, y: g.p[1] + (g.q[1] - g.p[1]) * u,
      s, f: s / length, nx: Math.sin(g.head), ny: -Math.cos(g.head),
      pit: s <= pitTo || s >= pitFrom,
    });
  }
  return { pts, length, verts: v };
}
