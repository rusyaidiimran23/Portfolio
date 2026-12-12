// Night-race light trails behind the page: neon streaks that react to scroll speed. A gentle
// scroll gives a faint shimmer; flinging the page gives a warp-speed rush. A few streaks drift
// when idle. One fixed 2D canvas behind the content, additive blending, no work when hidden.
type Streak = { x: number; y: number; len: number; v: number; w: number; c: string; a: number };

const COLORS = ['#ff2bd6', '#ffb000', '#00d2be', '#e10600', '#b14cff', '#5ff7ff'];

export function speedTrails() {
  // skip on touch devices (save their battery) and for reduced motion
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches) return;
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '1', pointerEvents: 'none' });
  document.body.prepend(cv);
  const g = cv.getContext('2d')!;
  let W = 0, H = 0;
  const resize = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  resize();
  addEventListener('resize', resize);

  const N = innerWidth < 700 ? 26 : 46;
  const spawn = (s?: Streak): Streak => Object.assign(s ?? ({} as Streak), {
    x: W + Math.random() * W, y: Math.random() * H, len: 40 + Math.random() * 120, v: 0.4 + Math.random() * 0.8,
    w: Math.random() < 0.15 ? 2 : 1, c: COLORS[(Math.random() * COLORS.length) | 0], a: 0.25 + Math.random() * 0.5,
  });
  const streaks = Array.from({ length: N }, () => { const s = spawn(); s.x = Math.random() * W; return s; });

  // scroll speed, smoothed: 0 = still, 1 = flinging
  let lastY = scrollY, lastT = performance.now(), speed = 0, dyAcc = 0;
  addEventListener('scroll', () => {
    const now = performance.now(), dy = scrollY - lastY, dt = Math.max(8, now - lastT);
    speed = Math.max(speed, Math.min(1, Math.abs(dy / dt) / 4));
    dyAcc += dy; lastY = scrollY; lastT = now;
  }, { passive: true });

  // each colour's fade-out strip is drawn once; a streak is that strip stretched to its length
  // (no gradient objects built per streak per frame)
  const strips = new Map(COLORS.map((c) => {
    const s = document.createElement('canvas'); s.width = 256; s.height = 1;
    const x = s.getContext('2d')!, gr = x.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, c); gr.addColorStop(1, 'transparent');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 1);
    return [c, s] as const;
  }));
  let prev = performance.now();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden) { prev = now; return; }
    // idle (not scrolling): a calm drift at ~20 fps is plenty
    if (speed < 0.02 && now - prev < 48) return;
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    speed *= Math.pow(0.04, dt);              // eases off in about a second
    const k = speed, drift = dyAcc * 0.35; dyAcc = 0;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    for (const s of streaks) {
      s.x -= (40 + s.v * 60 + k * 2600 * s.v) * dt;   // idle drift → warp
      s.y -= drift * s.v;                               // streaks slide with the scroll direction
      if (s.y < -20) s.y += H + 40; else if (s.y > H + 20) s.y -= H + 40;
      if (s.x + s.len * (1 + k * 6) < 0) spawn(s);
      const len = s.len * (1 + k * 6);
      const alpha = s.a * (0.12 + k * 0.88);
      if (alpha < 0.01 || s.x > W) continue;
      const lw = s.w + k * 1.5;
      g.globalAlpha = alpha;
      g.drawImage(strips.get(s.c)!, s.x, s.y - lw / 2, len, lw);
    }
    g.globalAlpha = 1;
  };
  requestAnimationFrame(frame);
}
