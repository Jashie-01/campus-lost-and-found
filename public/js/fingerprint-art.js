// Draws SIMULATED fingerprints. The ridge pattern is made from a text seed (e.g. "user:12"), so the same
// person always gets the same print, and two different people never look alike. Nothing here is biometric.

const cache = new Map();
export const ART_VIEWBOX = '-95 -110 190 220';

function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 2147483646) + 1;
}
const makeRng = (seed) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

// { d: SVG path of concentric, slightly wobbly ridges, pts: every point on those ridges }
export function ridgeArt(seedKey) {
  if (cache.has(seedKey)) return cache.get(seedKey);
  const R = makeRng(hashSeed(seedKey));
  let d = '';
  const pts = [];
  for (let i = 1; i <= 17; i++) {
    const r = 4 + i * 4.4;
    const phase = R() * 6.28;
    const gaps = [];
    const gapCount = i < 4 ? 0 : 1 + Math.floor(R() * 2);
    for (let g = 0; g < gapCount; g++) {
      const a = R() * 6.28;
      gaps.push([a, a + 0.25 + R() * 0.35]);
    }
    let pen = false;
    for (let k = 0; k <= 140; k++) {
      const a = (k / 140) * 6.2832;
      if (gaps.some(([s, e]) => (a > s && a < e) || a + 6.2832 < e)) {
        pen = false;
        continue;
      }
      const n = 1 + 0.07 * Math.sin(3 * a + phase) + 0.04 * Math.sin(5 * a + i);
      const x = Math.cos(a) * r * n * 0.86;
      const y = Math.sin(a) * r * n * 1.12 + (i > 9 ? Math.max(0, Math.sin(a)) * (i - 9) * 1.6 : 0);
      d += pen ? `L${x.toFixed(1)} ${y.toFixed(1)}` : `M${x.toFixed(1)} ${y.toFixed(1)}`;
      pen = true;
      pts.push([x, y]);
    }
  }
  const art = { d, pts };
  cache.set(seedKey, art);
  return art;
}

// Template/mark points live on a 300 x 300 grid; the drawing is about 140 x 210. Map, then snap each
// point to the nearest ridge so the circles sit on the lines.
export function snapPoint(art, point) {
  const x = ((point.x - 150) / 150) * 70;
  const y = ((point.y - 150) / 150) * 95;
  let best = art.pts[0];
  let bestD = Infinity;
  for (const p of art.pts) {
    const dd = (p[0] - x) ** 2 + (p[1] - y) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = p;
    }
  }
  return best;
}
export const snapAll = (seedKey, points) => {
  const art = ridgeArt(seedKey);
  return points.map((p) => snapPoint(art, p));
};

// The partial piece of the print a latent mark covers, in drawing coordinates.
export const markCenter = (mark) => [((mark.cx - 150) / 150) * 70, ((mark.cy - 150) / 150) * 95];
export const MARK_RADIUS = 58;

let uid = 0;
export const nextId = (prefix) => `${prefix}-${++uid}`;

// A whole print as an <svg>. reveal (0..1) shows only the top part, for the scanner animation.
export function printSvg(seedKey, { minutiae = [], reveal = 1, label = '', classes = '' } = {}) {
  const art = ridgeArt(seedKey);
  const id = nextId('fpclip');
  const dots = minutiae.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="none" stroke="#16385f" stroke-width="1.8"/>`).join('');
  return `<svg class="${classes}" viewBox="${ART_VIEWBOX}" role="img" aria-label="${label}">
    <clipPath id="${id}"><rect data-reveal x="-95" y="-110" width="190" height="${(220 * reveal).toFixed(1)}"/></clipPath>
    <g filter="url(#lab-glow)" clip-path="url(#${id})"><path d="${art.d}" fill="none" stroke="#2f6fd6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g>${dots}</g></svg>`;
}
