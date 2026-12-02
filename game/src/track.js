// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into a dense
// polyline. Every car measures its progress as the index of the nearest sample, so laps,
// position and the AI's steering all read off this one table.
import { TRACK_HALF, TRACK_POINTS } from './config.js';

/** Distance between samples along the loop, in px. */
const SAMPLE_STEP = 6;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const n = TRACK_POINTS.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    const steps = 24;
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Resample to even spacing so "sample index" is a fair measure of distance.
  const pts = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    acc += len;
    while (acc >= SAMPLE_STEP) {
      acc -= SAMPLE_STEP;
      const t = 1 - acc / len;
      pts.push([a[0] + dx * t, a[1] + dy * t]);
    }
  }
  // Direction (unit tangent) and outward normal at every sample.
  const samples = pts.map(([x, y], i) => {
    const p = pts[(i + 1) % pts.length];
    const q = pts[(i - 1 + pts.length) % pts.length];
    let tx = p[0] - q[0];
    let ty = p[1] - q[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    return { x, y, tx, ty, nx: -ty, ny: tx };
  });
  return samples;
}

export const SAMPLES = buildSamples();
export const TRACK_LENGTH = SAMPLES.length * SAMPLE_STEP;

/** Index of the sample nearest (x, y); searches near `hint` first, then the whole loop. */
export function nearestSample(x, y, hint = 0) {
  const n = SAMPLES.length;
  let best = hint % n;
  let bestD = Infinity;
  // A local window is enough while a car moves, but a teleport (reset) needs the full loop.
  for (let k = -40; k <= 40; k += 1) {
    const i = (hint + k + n * 2) % n;
    const s = SAMPLES[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (bestD > 120 * 120) {
    for (let i = 0; i < n; i += 1) {
      const s = SAMPLES[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return best;
}

/** Signed distance from (x, y) to the centreline at sample i (negative = left of travel). */
export function lateralOffset(x, y, i) {
  const s = SAMPLES[i];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

/** Distance from (x, y) to the centreline at sample i. */
export function centreDistance(x, y, i) {
  const s = SAMPLES[i];
  return Math.hypot(x - s.x, y - s.y);
}

/** How sharply the track turns at sample i: angle between tangents i and i+24, in radians. */
export function curvatureAt(i, ahead = 24) {
  const n = SAMPLES.length;
  const a = SAMPLES[i];
  const b = SAMPLES[(i + ahead) % n];
  return Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty);
}

export { TRACK_HALF };
