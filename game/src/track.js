// track.js — the Ember Ridge Circuit: its shape, its geometry, and the
// scenery that sits on it. Everything here is original: a closed Catmull-Rom
// loop through sixteen control points, sampled into a dense centreline, with
// checkpoint fractions for lap validation and deterministic decoration
// anchors (tyre stacks, grandstands, trees, an overpass) placed from the
// centreline itself, so the track and its scenery can never disagree.

/** Deterministic pseudo-random generator, so every run draws the same trees. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The circuit's control points (world units, y down). A long start straight
// along the south edge, a tight hairpin up the east side, S-curves across
// the ridge at the top, and a sweeping downhill run home down the west side.
const CONTROL_POINTS = [
  [300, 1400], [700, 1420], [1200, 1410], [1700, 1380],
  [2100, 1300], [2320, 1100], [2280, 820], [2050, 620],
  [1750, 520], [1500, 640], [1300, 480], [1000, 420],
  [700, 520], [480, 700], [380, 1000], [300, 1200],
];

export const TRACK_HALF_WIDTH = 58;
export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1800;

/** One Catmull-Rom segment point between p1 and p2, with p0/p3 as neighbours. */
function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * (
    (2 * p1[0]) + (-p0[0] + p2[0]) * t +
    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
  );
  const y = 0.5 * (
    (2 * p1[1]) + (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
  );
  return [x, y];
}

/** Sample the closed loop into a dense centreline with cumulative distance. */
function sampleCentreline() {
  const n = CONTROL_POINTS.length;
  const perSegment = 48;
  const points = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < perSegment; s++) {
      points.push(catmullRomPoint(p0, p1, p2, p3, s / perSegment));
    }
  }
  const count = points.length;
  const cum = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return { points, cum, count, total: cum[count] };
}

/** A point offset from a centreline sample, perpendicular to the tangent. */
function offsetPoint(track, index, lateral) {
  const p = track.points[index];
  const q = track.points[(index + 1) % track.count];
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const len = Math.hypot(dx, dy) || 1;
  return [p[0] + (-dy / len) * lateral, p[1] + (dx / len) * lateral];
}

/** Build the track once: centreline, checkpoints, start pose, scenery. */
export function buildTrack() {
  const sampled = sampleCentreline();
  const track = {
    ...sampled,
    halfWidth: TRACK_HALF_WIDTH,
    // Lap validation: the start line only counts after these three gates.
    checkpoints: [0.25, 0.5, 0.75],
    // The overpass crosses the track near the top straight (progress 0.47).
    bridgeProgress: 0.47,
    // Grandstands line the outside of the start straight.
    grandstandProgress: [0.03, 0.055, 0.08],
  };

  // Start pose: on the line, pointing along the straight (sample 0 -> 1).
  const s0 = track.points[0];
  const s1 = track.points[1];
  track.startAngle = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
  track.startPoint = s0;

  // Grid slots: four staggered slots on the start straight, just past the
  // line (the approach to the line is the final corner, so the grid sits
  // where the road already runs straight east).
  track.gridSlots = [];
  for (let slot = 0; slot < 4; slot++) {
    const idx = Math.floor(track.count * (0.008 + slot * 0.004));
    const lateral = slot % 2 === 0 ? -20 : 20;
    const [x, y] = offsetPoint(track, idx, lateral);
    // Face down the straight, not along the corner that feeds it: the
    // tangent well ahead of the slot, where the road already runs east.
    track.gridSlots.push({ x, y, angle: tangentAt(track, (idx + 40) % track.count) });
  }

  // Tyre stacks guard the outside of the hairpin and the S-curves.
  track.tyreStacks = [];
  const stackProgress = [0.20, 0.215, 0.23, 0.36, 0.375, 0.56, 0.575, 0.72, 0.735];
  for (const pr of stackProgress) {
    const idx = Math.floor(pr * track.count) % track.count;
    const side = pr < 0.5 ? 1 : -1;
    const [x, y] = offsetPoint(track, idx, side * (track.halfWidth + 26));
    track.tyreStacks.push({ x, y });
  }

  // Trees: seeded scatter, kept well clear of the asphalt.
  const rand = mulberry32(20261202);
  track.trees = [];
  let guard = 0;
  while (track.trees.length < 90 && guard++ < 3000) {
    const x = 60 + rand() * (WORLD_WIDTH - 120);
    const y = 60 + rand() * (WORLD_HEIGHT - 120);
    const near = nearestOnTrack(track, x, y, 0);
    if (near.dist > track.halfWidth + 95) {
      track.trees.push({ x, y, r: 13 + rand() * 15, shade: rand() });
    }
  }

  // Marshal posts and the gantry sit on the start line.
  track.gantryIndex = 0;
  return track;
}

/**
 * Nearest centreline sample to (x, y), searching a window around lastIndex
 * (the track is a loop, so the window wraps). Returns { index, dist }.
 */
export function nearestOnTrack(track, x, y, lastIndex) {
  const window = 90;
  let bestIndex = lastIndex;
  let bestDist = Infinity;
  for (let d = -window; d <= window; d++) {
    const i = (((lastIndex + d) % track.count) + track.count) % track.count;
    const p = track.points[i];
    const dist = Math.hypot(p[0] - x, p[1] - y);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return { index: bestIndex, dist: bestDist };
}

/** Progress 0..1 along the lap for a centreline sample index. */
export function progressAt(track, index) {
  return track.cum[index] / track.total;
}

/** Tangent angle at a sample, from the next few samples (smoothed). */
export function tangentAt(track, index) {
  const a = track.points[index];
  const b = track.points[(index + 6) % track.count];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/**
 * Curvature ahead of a sample: how sharply the track turns over the next
 * stretch. The AI reads this to brake early for corners.
 */
export function curvatureAhead(track, index, ahead = 26) {
  const a0 = tangentAt(track, index);
  const a1 = tangentAt(track, (index + ahead) % track.count);
  let diff = a1 - a0;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return Math.abs(diff);
}

/** Centreline point (and tangent) at a lap progress 0..1. */
export function pointAtProgress(track, progress) {
  const target = ((progress % 1) + 1) % 1 * track.total;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const index = Math.max(0, lo - 1);
  return { point: track.points[index], angle: tangentAt(track, index), index };
}
