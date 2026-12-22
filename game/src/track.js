// Builds a circuit from a recipe in config.js: road segments with curves
// and hills, roadside scenery, item-crate rows, sun boost pads, the pier
// shortcut apron, and a 2D outline of the circuit for the minimap.

import { RACE, ROAD } from './config.js';
import { clamp, lerp, makeRng, mod } from './random.js';

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].y2;
}

function addSegment(segments, curve, y) {
  const index = segments.length;
  segments.push({
    index,
    curve,
    y1: lastY(segments),
    y2: y,
    band: Math.floor(index / ROAD.rumbleLength) % 2,
    sprites: [],
    crates: null, // array of {x, taken, respawnAt} on crate rows
    padX: null, // sun boost pad lateral position, when present
    pier: 0, // 0 none, -1 pier apron on the left, +1 on the right
    startLine: index === 0,
    // Projection scratch space, rewritten every frame by the renderer.
    p1: { x: 0, y: 0, scale: 0, camX: 0, camZ: 0 },
    p2: { x: 0, y: 0, scale: 0, camX: 0, camZ: 0 },
    fog: 0,
    clip: 0,
    looped: false,
  });
}

function addRoad(segments, enter, hold, leave, curve, heightDelta) {
  const startY = lastY(segments);
  const endY = startY + heightDelta * 2.2; // recipe heights are ~world units / 2.2
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n += 1) {
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n += 1) {
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n += 1) {
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

const SCENERY_COAST = ['palm', 'palm', 'umbrella', 'rock', 'lamp', 'palm', 'umbrella', 'buoy'];
const SCENERY_MANGROVE = ['mangrove', 'mangrove', 'lantern', 'rock', 'mangrove', 'lantern', 'lantern', 'buoy'];

function dressScenery(track, recipe) {
  const { segments } = track;
  const rng = makeRng(recipe.id === 'coast' ? 1234567 : 7654321);
  const kinds = recipe.id === 'coast' ? SCENERY_COAST : SCENERY_MANGROVE;
  for (let i = 8; i < segments.length; i += 1) {
    const segment = segments[i];
    // Curve warning boards just before a bend bites.
    const ahead = segments[(i + 14) % segments.length];
    if (Math.abs(ahead.curve) >= 4 && Math.abs(segment.curve) < 1 && i % 3 === 0) {
      segment.sprites.push({ type: 'curveSign', offset: ahead.curve > 0 ? -1.7 : 1.7, flip: ahead.curve > 0 ? 1 : -1, scale: 1 });
      continue;
    }
    if (rng() < 0.42) continue;
    const side = rng() < 0.5 ? -1 : 1;
    const type = kinds[Math.floor(rng() * kinds.length)];
    const far = type === 'buoy';
    segment.sprites.push({
      type,
      offset: side * (far ? 7 + rng() * 6 : 1.85 + rng() * 2.1),
      flip: side,
      scale: 0.8 + rng() * 0.55,
      seed: rng(),
    });
    if (rng() < 0.3) {
      segment.sprites.push({
        type: kinds[Math.floor(rng() * kinds.length)],
        offset: -side * (1.9 + rng() * 2.4),
        flip: -side,
        scale: 0.8 + rng() * 0.5,
        seed: rng(),
      });
    }
  }
  // The start/finish straight gets the grandstand, lamps and banner arches.
  for (let i = -14; i <= 14; i += 7) {
    const segment = segments[mod(i, segments.length)];
    segment.sprites.push({ type: 'grandstand', offset: 6.4, flip: 1, scale: 1.1, seed: 0.5 });
    segment.sprites.push({ type: 'lamp', offset: -1.95, flip: -1, scale: 0.9, seed: 0.2 });
  }
  for (const at of recipe.lighthouseSegments) {
    const segment = segments[mod(at, segments.length)];
    segment.sprites.push({ type: 'lighthouse', offset: -6.5, flip: -1, scale: 1.6, seed: 0.7 });
  }
  // Banner arches span the road at a few landmark points.
  for (const at of [0, 300, 560]) {
    segments[mod(at, segments.length)].arch = true;
  }
}

function placeGameplay(track, recipe) {
  const { segments } = track;
  // Item-crate rows: four crates across the road, first row in sight of
  // the grid so the cover screenshot shows what you pick up.
  for (let i = RACE.itemRowFirst; i < segments.length; i += RACE.itemRowEvery) {
    segments[i].crates = [-0.66, -0.22, 0.22, 0.66].map((x) => ({ x, taken: false, respawnAt: 0 }));
  }
  // Sun boost pads on the fast straights, alternating sides so the racing
  // line weaves.
  let padSide = 1;
  for (let i = 130; i < segments.length; i += 118) {
    if (Math.abs(segments[i].curve) < 1.5) {
      segments[i].padX = 0.48 * padSide;
      segments[i + 1].padX = 0.48 * padSide;
      padSide = -padSide;
    }
  }
  // The pier shortcut: the outside apron of the hairpin is planked over
  // the water. Racing on it is legal and quick; the sand beyond is not.
  let cursor = 0;
  recipe.sections.forEach((section, sectionIndex) => {
    const length = section[0] + section[1] + section[2];
    if (sectionIndex === recipe.pierSection) {
      const outside = section[3] > 0 ? -1 : 1;
      for (let i = cursor + 6; i < cursor + length - 6; i += 1) {
        segments[i].pier = outside;
      }
      track.pierSignSegment = cursor + 2;
      segments[cursor + 2].sprites.push({ type: 'pierSign', offset: outside * 1.8, flip: outside, scale: 1.1, seed: 0.3 });
    }
    cursor += length;
  });
}

// Integrate heading from segment curves to get a closed-ish 2D outline
// for the minimap. A gentle closure correction spreads the end-point
// error around the loop so the outline always joins up.
function buildOutline(segments) {
  const points = [];
  let heading = -Math.PI / 2;
  let x = 0;
  let y = 0;
  for (const segment of segments) {
    points.push({ x, y });
    heading += segment.curve * 0.0038;
    x += Math.cos(heading);
    y += Math.sin(heading);
  }
  const errX = x - points[0].x;
  const errY = y - points[0].y;
  points.forEach((point, i) => {
    const t = i / points.length;
    point.x -= errX * t;
    point.y -= errY * t;
  });
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  return points.map((point) => ({
    x: (point.x - minX) / Math.max(1, maxX - minX),
    y: (point.y - minY) / Math.max(1, maxY - minY),
  }));
}

export function buildTrack(recipe) {
  const segments = [];
  for (const [enter, hold, leave, curve, height] of recipe.sections) {
    addRoad(segments, enter, hold, leave, curve, height);
  }
  const track = {
    recipe,
    segments,
    length: segments.length * ROAD.segmentLength,
    outline: null,
    pierSignSegment: -1,
  };
  dressScenery(track, recipe);
  placeGameplay(track, recipe);
  track.outline = buildOutline(segments);
  return track;
}

export function segmentAt(track, z) {
  const index = Math.floor(mod(z, track.length) / ROAD.segmentLength) % track.segments.length;
  return track.segments[index];
}

export function segmentYAt(track, z) {
  const segment = segmentAt(track, z);
  const pct = mod(z, ROAD.segmentLength) / ROAD.segmentLength;
  return lerp(segment.y1, segment.y2, pct);
}

// Shortest signed distance from zA to zB along the loop.
export function loopDelta(track, zA, zB) {
  let delta = mod(zB - zA, track.length);
  if (delta > track.length / 2) delta -= track.length;
  return delta;
}

export function curveAhead(track, z, segmentsAhead) {
  let worst = 0;
  const base = segmentAt(track, z).index;
  for (let i = 4; i < segmentsAhead; i += 4) {
    const curve = track.segments[(base + i) % track.segments.length].curve;
    if (Math.abs(curve) > Math.abs(worst)) worst = curve;
  }
  return worst;
}

export { clamp };
