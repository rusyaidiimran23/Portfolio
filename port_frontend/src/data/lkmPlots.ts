// LKM tree-grid surveys: one entry per plot, one string per row of the hardcopy grid, one letter per tree.
//   x = cocoa tree   c = coconut palm   s = sapling (replanting)   m = dead (mati)   o = empty
// PLACEHOLDER DATA: paste the real grids over these. Rows can be any length; the scene lays them out as drawn.
// The stat card counts each plot straight from its grid. Use `stats` only to override those numbers
// (e.g. if a grid is a partial copy of a bigger plot).
export type TreeCode = 'x' | 'c' | 's' | 'm' | 'o';
export type LkmPlot = {
  id: string;            // plot label, as on the estate map
  grid: string[];        // rows of tree codes, north at the top
  stats?: Partial<Record<'total' | 'cocoa' | 'coconut' | 'sapling' | 'dead' | 'empty', number>>;
};

export const LKM_ROAD = 'Jalan Utama Ladang';

export const LKM_PLOTS: LkmPlot[] = [
  {
    id: '3CA',
    grid: [
      'cxxmxxxxxxxx',
      'cxxxxoxxxxxc',
      'cxmxxxmxxxcx',
      'xxxmxxxxxxxx',
      'xxxxxmxxxxmx',
      'xxxxxxxxxxxc',
      'coxcxxxxcxxx',
      'xxcxxxxxxxxc',
      'cxxxxxxxxxxc',
      'xxxxcxxxxxxc',
    ],
  },
  {
    id: '3CT',
    grid: [
      'cxxcxxmxxxxc',
      'cxxxxxxxxcxc',
      'xxmxxxmxxmxc',
      'xxxmxxxxxxxc',
      'xxxxxmxxxxmc',
      'xcxmxxxxxxmc',
      'ccxxxcxxxxxc',
      'cxsxxxmxoxxc',
      'sxsxxxmxxxxc',
      'cxssxxxxxxxc',
    ],
  },
  {
    id: '6CA',
    grid: [
      'coxxxxxmoxxc',
      'xoxxxxxoxxxx',
      'cxxxxxxxxxxc',
      'xxxxxxxxxxxc',
      'cxxxxxxxoxxx',
      'cxmxxxxxxxxx',
      'xxxxxxxxxxxc',
      'ssssxxxxxoxx',
      'ssxsxxxxxxxc',
      'ssscxmoxxxxc',
    ],
  },
  {
    id: '6CF',
    grid: [
      'cxxxxxmxxxxc',
      'xxxxxxxxxxxc',
      'cxxcxxxxxmxc',
      'cxxxxxoxmxxc',
      'xxxxxxxxxxcx',
      'xxxxxxxxxxxc',
      'xxxxxxxcxxxx',
      'sssscoxxxxxx',
      'sxssxxoxxxxc',
      'sxxxxxxxxxxc',
    ],
  },
];

// counts for the stat card: from the grid, unless overridden
export const plotStats = (p: LkmPlot) => {
  const all = p.grid.join('');
  const n = (k: TreeCode) => [...all].filter((ch) => ch === k).length;
  const s = { cocoa: n('x'), coconut: n('c'), sapling: n('s'), dead: n('m'), empty: n('o') };
  const total = s.cocoa + s.coconut + s.sapling + s.dead;
  const out = { total, ...s, ...p.stats };
  return { ...out, cocoaPct: out.total ? Math.round((out.cocoa / out.total) * 100) : 0 };
};
