// Pseudo-3D renderer: segment-projected coastal road with curves and
// hills, sunset sky, sea alongside the track, procedural scenery and
// kart sprites, particles and fog. Everything is drawn with canvas
// paths — the game ships no image files at all.

import { ROAD, VIEW } from './config.js';
import { loopDelta, segmentAt, segmentYAt } from './track.js';
import { clamp, lerp, mod } from './random.js';

const W = VIEW.width;
const H = VIEW.height;
const HORIZON = H / 2;

const colorCache = new Map();
function mixColor(hexA, hexB, t) {
  if (t <= 0.01) return hexA;
  const key = `${hexA}|${hexB}|${Math.round(t * 24)}`;
  let mixed = colorCache.get(key);
  if (mixed) return mixed;
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp(a >> 16, b >> 16, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  mixed = `rgb(${r},${g},${bl})`;
  colorCache.set(key, mixed);
  return mixed;
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Camera placement for each presentation mode. `blend` 0 is the wide
// grid shot used through the countdown, 1 is the chase camera; main.js
// animates it as the lights go out.
export function cameraFor(state, mode, blend = 1) {
  const { track, player } = state;
  if (mode === 'menu') {
    const leader = state.standings[0] || player;
    return {
      camZ: leader.progress - ROAD.cameraHeight * ROAD.cameraDepth,
      camY: segmentYAt(track, leader.progress) + ROAD.cameraHeight,
      focusX: leader.x,
      playerInWorld: true,
      focus: leader,
    };
  }
  const chaseZ = player.progress - ROAD.cameraHeight * ROAD.cameraDepth;
  const gridZ = player.progress - 2550;
  const camZ = lerp(gridZ, chaseZ, blend);
  const height = lerp(1850, ROAD.cameraHeight, blend);
  return {
    camZ,
    camY: segmentYAt(track, player.progress) + height,
    focusX: lerp(0, player.x, blend),
    playerInWorld: blend < 0.85,
    focus: player,
  };
}

function projectSegment(segment, camX, camY, camZ, trackLength) {
  for (const [point, z] of [[segment.p1, segment.index * ROAD.segmentLength],
    [segment.p2, (segment.index + 1) * ROAD.segmentLength]]) {
    const worldZ = z + (segment.looped ? trackLength : 0);
    const dz = Math.max(1, worldZ - camZ);
    point.camX = camX;
    point.camZ = dz;
    point.scale = ROAD.cameraDepth / dz;
    point.x = W / 2 + point.scale * (0 - camX) * W / 2;
    point.y = HORIZON - point.scale * ((point === segment.p1 ? segment.y1 : segment.y2) - camY) * H / 2;
    point.w = point.scale * ROAD.roadWidth * W / 2;
  }
}

// Screen position of anything sitting on the road at (z, x).
function projectOnRoad(state, camera, z, x, yLift = 0) {
  const dz = loopDelta(state.track, camera.camZ, z);
  if (dz < 60 || dz > ROAD.drawDistance * ROAD.segmentLength) return null;
  const segment = segmentAt(state.track, z);
  const pct = mod(z, ROAD.segmentLength) / ROAD.segmentLength;
  const camX = lerp(segment.p1.camX, segment.p2.camX, pct);
  const scale = ROAD.cameraDepth / dz;
  return {
    x: W / 2 + scale * (x * ROAD.roadWidth - camX) * W / 2,
    y: HORIZON - scale * (segmentYAt(state.track, z) + yLift - camera.camY) * H / 2,
    scale,
    dz,
    clip: segment.clip,
    fog: segment.fog,
  };
}

function drawSky(ctx, state, time) {
  const palette = state.recipe.palette;
  const gradient = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  gradient.addColorStop(0, palette.skyTop);
  gradient.addColorStop(0.45, palette.skyMid);
  gradient.addColorStop(0.78, palette.skyLow);
  gradient.addColorStop(1, palette.horizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, HORIZON + 30);

  // Sun (or moon) with a soft halo, drifting against the sky parallax.
  const sunX = W * (0.74 - (state.skyOffset - 0.5) * 0.22);
  const sunY = HORIZON - 118;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, palette.sunGlow);
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, palette.night ? 30 : 44, 0, Math.PI * 2);
  ctx.fill();
  if (palette.night) {
    ctx.fillStyle = palette.skyMid;
    ctx.beginPath();
    ctx.arc(sunX + 16, sunY - 8, 26, 0, Math.PI * 2);
    ctx.fill();
    // Stars.
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 90; i += 1) {
      const sx = mod(i * 173.3 - state.skyOffset * W * 0.4, W);
      const sy = mod(i * 97.7, 240);
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Clouds: layered soft ellipses scrolling with the sky offset.
  for (let layer = 0; layer < 2; layer += 1) {
    const speed = layer === 0 ? 0.25 : 0.55;
    const baseY = layer === 0 ? 62 : 128;
    ctx.fillStyle = palette.night ? 'rgba(16,48,74,0.75)' : layer === 0 ? 'rgba(255,214,190,0.5)' : 'rgba(255,190,170,0.65)';
    for (let i = 0; i < 7; i += 1) {
      const cx = mod(i * 331 + layer * 170 - state.skyOffset * W * speed * 2, W + 420) - 210;
      const cy = baseY + Math.sin(i * 2.3 + layer) * 22;
      const s = (layer === 0 ? 0.7 : 1.05) * (0.8 + (i % 3) * 0.22);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 92 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 52 * s, cy + 8 * s, 58 * s, 15 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 56 * s, cy + 7 * s, 64 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sea band on the horizon with a sun glitter column.
  ctx.fillStyle = palette.sea;
  ctx.fillRect(0, HORIZON - 26, W, 30);
  ctx.fillStyle = palette.seaSparkle;
  for (let i = 0; i < 46; i += 1) {
    const sx = mod(i * 149.7 + Math.sin(time * 1.3 + i * 2.1) * 14 - state.hillOffset * W, W);
    const sy = HORIZON - 22 + (i % 5) * 5;
    ctx.globalAlpha = 0.25 + 0.4 * Math.abs(Math.sin(time * 2 + i));
    ctx.fillRect(sx, sy, 16 + (i % 4) * 7, 2);
  }
  ctx.globalAlpha = 1;
  // Sailboats far out.
  for (let i = 0; i < 3; i += 1) {
    const bx = mod(i * 470 + 180 - state.hillOffset * W * 1.4, W + 240) - 120;
    const by = HORIZON - 16 + i * 4;
    ctx.fillStyle = palette.night ? '#cfe8ff' : '#fff6e8';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, by - 26);
    ctx.lineTo(bx + 17, by - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5c3d2e';
    ctx.fillRect(bx - 13, by, 30, 4);
  }

  // Two mountain ridges with parallax.
  drawRidge(ctx, state.hillOffset * 0.5, HORIZON - 4, 118, palette.mountainFar, 0.9);
  drawRidge(ctx, state.hillOffset, HORIZON + 2, 74, palette.mountainNear, 2.1);
}

function drawRidge(ctx, offset, baseY, amplitude, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  for (let x = 0; x <= W; x += 32) {
    const t = x / W + offset * 2;
    const y = baseY - amplitude * (0.35 + 0.65 * Math.abs(Math.sin(t * 5.1 + seed) * 0.7 + Math.sin(t * 11.7 + seed * 2) * 0.3));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, baseY);
  ctx.closePath();
  ctx.fill();
}

function drawRoad(ctx, state, camera) {
  const { track } = state;
  const palette = state.recipe.palette;
  const baseZ = mod(camera.camZ, track.length);
  const baseSegment = segmentAt(track, baseZ);
  const basePct = mod(baseZ, ROAD.segmentLength) / ROAD.segmentLength;
  let maxY = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePct);

  // Ground base under everything, in case the road crests away.
  ctx.fillStyle = palette.sandDark;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  for (let n = 0; n < ROAD.drawDistance; n += 1) {
    const segment = track.segments[(baseSegment.index + n) % track.segments.length];
    segment.looped = segment.index < baseSegment.index;
    segment.fog = 1 - Math.exp(-Math.pow(n / ROAD.drawDistance, 2) * ROAD.fogDensity);
    segment.clip = maxY;
    const camX = camera.focusX * ROAD.roadWidth - x;
    projectSegment(segment, camX, camera.camY, baseZ, track.length);
    x += dx;
    dx += segment.curve;
    const p1 = segment.p1;
    const p2 = segment.p2;
    if (p1.camZ <= ROAD.cameraDepth || p2.y >= p1.y || p2.y >= maxY) continue;

    const fog = segment.fog;
    const band = segment.band;
    // Ground: sand on the sea side, grass on the land side.
    ctx.fillStyle = mixColor(band ? palette.sandLight : palette.sandDark, palette.fog, fog);
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    const grassEdge1 = p1.x + p1.w * 1.28;
    const grassEdge2 = p2.x + p2.w * 1.28;
    polygon(ctx, grassEdge1, p1.y, W, p1.y, W, p2.y, grassEdge2, p2.y,
      mixColor(band ? palette.grassLight : palette.grassDark, palette.fog, fog));
    // Sea washing the left verge, with a foam edge.
    const seaEdge1 = p1.x - p1.w * 1.62;
    const seaEdge2 = p2.x - p2.w * 1.62;
    polygon(ctx, 0, p1.y, seaEdge1, p1.y, seaEdge2, p2.y, 0, p2.y,
      mixColor(palette.sea, palette.fog, fog * 0.85));
    if (band === 0) {
      polygon(ctx, seaEdge1, p1.y, seaEdge1 + p1.w * 0.07, p1.y, seaEdge2 + p2.w * 0.07, p2.y, seaEdge2, p2.y,
        mixColor('#fff6e8', palette.fog, fog));
    }
    // Pier apron planks on the hairpin's outside.
    if (segment.pier !== 0) {
      const side = segment.pier;
      const inner1 = p1.x + side * p1.w * 1.02;
      const outer1 = p1.x + side * p1.w * 1.78;
      const inner2 = p2.x + side * p2.w * 1.02;
      const outer2 = p2.x + side * p2.w * 1.78;
      polygon(ctx, inner1, p1.y, outer1, p1.y, outer2, p2.y, inner2, p2.y,
        mixColor(band ? palette.pier : palette.pierDark, palette.fog, fog));
      if (band === 0) {
        polygon(ctx, inner1, p1.y, outer1, p1.y, outer1, p1.y - Math.max(1, p1.w * 0.012), inner1, p1.y - Math.max(1, p1.w * 0.012),
          mixColor(palette.pierDark, palette.fog, fog));
      }
    }
    // Rumble strips and asphalt.
    polygon(ctx, p1.x - p1.w * 1.16, p1.y, p1.x + p1.w * 1.16, p1.y,
      p2.x + p2.w * 1.16, p2.y, p2.x - p2.w * 1.16, p2.y,
      mixColor(band ? palette.rumbleLight : palette.rumbleDark, palette.fog, fog));
    polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      mixColor(band ? palette.roadLight : palette.roadDark, palette.fog, fog));
    // Lane dashes.
    if (band === 0) {
      for (const laneX of [-1 / 3, 1 / 3]) {
        const lw1 = p1.w * 0.018;
        const lw2 = p2.w * 0.018;
        polygon(ctx, p1.x + laneX * p1.w - lw1, p1.y, p1.x + laneX * p1.w + lw1, p1.y,
          p2.x + laneX * p2.w + lw2, p2.y, p2.x + laneX * p2.w - lw2, p2.y,
          mixColor(palette.lane, palette.fog, fog));
      }
    }
    // Start/finish checkerboard.
    if (segment.startLine) {
      const cols = 10;
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < 2; r += 1) {
          if ((c + r) % 2 !== 0) continue;
          const fx1 = -1 + (c / cols) * 2;
          const fx2 = -1 + ((c + 1) / cols) * 2;
          const yA = lerp(p1.y, p2.y, r / 2);
          const yB = lerp(p1.y, p2.y, (r + 1) / 2);
          const xA1 = lerp(p1.x, p2.x, r / 2) + fx1 * lerp(p1.w, p2.w, r / 2);
          const xA2 = lerp(p1.x, p2.x, r / 2) + fx2 * lerp(p1.w, p2.w, r / 2);
          const xB1 = lerp(p1.x, p2.x, (r + 1) / 2) + fx1 * lerp(p1.w, p2.w, (r + 1) / 2);
          const xB2 = lerp(p1.x, p2.x, (r + 1) / 2) + fx2 * lerp(p1.w, p2.w, (r + 1) / 2);
          polygon(ctx, xA1, yA, xA2, yA, xB2, yB, xB1, yB, mixColor('#ffffff', palette.fog, fog));
        }
      }
    }
    // Sun boost pad: a glowing disc painted on the asphalt.
    if (segment.padX !== null && p2.camZ > 420) {
      const cx = (p1.x + segment.padX * p1.w + p2.x + segment.padX * p2.w) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rw = Math.min(185, p2.w * 0.34);
      const rh = Math.min(44, Math.max(2, (p1.y - p2.y) * 0.8));
      ctx.fillStyle = mixColor('#ffb703', palette.fog, fog);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mixColor('#fff3b0', palette.fog, fog);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw * 0.55, rh * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    maxY = p1.y;
  }
}

// ---- scenery sprites (all procedural, anchored bottom-centre) ----

function drawPalm(ctx, x, y, w, h, flip, night) {
  ctx.strokeStyle = night ? '#3a2c22' : '#7a5230';
  ctx.lineWidth = Math.max(1.5, w * 0.055);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + flip * w * 0.1, y - h * 0.55, x + flip * w * 0.3, y - h * 0.86);
  ctx.stroke();
  const topX = x + flip * w * 0.3;
  const topY = y - h * 0.86;
  ctx.strokeStyle = night ? '#14532d' : '#2e8b47';
  ctx.lineWidth = Math.max(1.2, w * 0.04);
  for (let i = 0; i < 7; i += 1) {
    const angle = -Math.PI * (0.08 + i * 0.14);
    const len = w * (0.52 - Math.abs(i - 3) * 0.05);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(angle) * len * 0.6, topY + Math.sin(angle) * len * 0.55 - h * 0.05,
      topX + Math.cos(angle) * len, topY + Math.sin(angle) * len * 0.4 + h * 0.1,
    );
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a2b';
  ctx.beginPath();
  ctx.arc(topX - w * 0.05, topY + h * 0.03, w * 0.055, 0, Math.PI * 2);
  ctx.arc(topX + w * 0.06, topY + h * 0.045, w * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function drawMangrove(ctx, x, y, w, h, night) {
  ctx.strokeStyle = '#2c2118';
  ctx.lineWidth = Math.max(1.5, w * 0.045);
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + i * w * 0.16, y);
    ctx.quadraticCurveTo(x + i * w * 0.07, y - h * 0.3, x, y - h * 0.52);
    ctx.stroke();
  }
  ctx.fillStyle = night ? '#0f5132' : '#1e7a4c';
  for (const [ox, oy, r] of [[0, -0.78, 0.42], [-0.3, -0.64, 0.3], [0.3, -0.66, 0.32], [0, -0.58, 0.34]]) {
    ctx.beginPath();
    ctx.ellipse(x + ox * w, y + oy * h, r * w, r * h * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,240,170,0.9)';
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(x + Math.sin(i * 2.7) * w * 0.3, y - h * (0.55 + (i % 3) * 0.14), Math.max(1, w * 0.016), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLighthouse(ctx, x, y, w, h, time) {
  const bodyW = w * 0.34;
  for (let i = 0; i < 5; i += 1) {
    const t0 = i / 5;
    const t1 = (i + 1) / 5;
    const w0 = bodyW * (1 - t0 * 0.35);
    const w1 = bodyW * (1 - t1 * 0.35);
    polygon(ctx, x - w0 / 2, y - t0 * h * 0.82, x + w0 / 2, y - t0 * h * 0.82,
      x + w1 / 2, y - t1 * h * 0.82, x - w1 / 2, y - t1 * h * 0.82,
      i % 2 === 0 ? '#f7f3e8' : '#e4572e');
  }
  ctx.fillStyle = '#263238';
  ctx.fillRect(x - bodyW * 0.42, y - h * 0.9, bodyW * 0.84, h * 0.08);
  ctx.fillStyle = '#ffe66d';
  ctx.fillRect(x - bodyW * 0.26, y - h * 0.985, bodyW * 0.52, h * 0.085);
  ctx.fillStyle = '#263238';
  ctx.beginPath();
  ctx.moveTo(x - bodyW * 0.4, y - h * 0.985);
  ctx.lineTo(x, y - h * 1.09);
  ctx.lineTo(x + bodyW * 0.4, y - h * 0.985);
  ctx.closePath();
  ctx.fill();
  // Rotating beam.
  const beam = Math.sin(time * 0.7) * 0.5;
  ctx.fillStyle = 'rgba(255,240,170,0.16)';
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.94);
  ctx.lineTo(x + Math.cos(beam) * w * 1.7, y - h * 0.94 + Math.sin(beam) * h * 0.3 - h * 0.07);
  ctx.lineTo(x + Math.cos(beam) * w * 1.7, y - h * 0.94 + Math.sin(beam) * h * 0.3 + h * 0.07);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6d4c41';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.42, h * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrandstand(ctx, x, y, w, h, seed) {
  ctx.fillStyle = '#37474f';
  ctx.fillRect(x - w / 2, y - h * 0.55, w, h * 0.55);
  const crowd = ['#ff7847', '#ffd23f', '#3a86ff', '#e63b7a', '#2f9e6e', '#f7f3e8'];
  const cols = 16;
  const rows = 5;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = crowd[(r * cols + c + Math.floor(seed * 7)) % crowd.length];
      const cx = x - w / 2 + (c + 0.5) * (w / cols);
      const cy = y - h * 0.5 + (r + 0.5) * (h * 0.44 / rows);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, w / cols * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#e4572e';
  polygon(ctx, x - w * 0.56, y - h * 0.72, x + w * 0.56, y - h * 0.72, x + w * 0.48, y - h * 0.56, x - w * 0.48, y - h * 0.56, '#e4572e');
  ctx.fillStyle = '#fff6e8';
  ctx.font = `700 ${Math.max(6, h * 0.11)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SAFFRON COAST', x, y - h * 0.6);
}

function drawSprite(ctx, sprite, x, y, scale, state, time) {
  const night = state.recipe.palette.night;
  const sizes = {
    palm: [2500, 5400], mangrove: [3200, 5800], umbrella: [1900, 1800],
    rock: [1900, 1300], lamp: [520, 3100], lantern: [760, 3200],
    signpost: [1250, 2050], buoy: [950, 1500], lighthouse: [5600, 15500],
    grandstand: [9800, 5600], curveSign: [1750, 2350], pierSign: [2600, 3000],
  };
  const caps = { grandstand: 1020, lighthouse: 660, palm: 600, mangrove: 640 };
  const [worldW, worldH] = sizes[sprite.type] || [1600, 2600];
  let w = scale * worldW * W / 2 * (sprite.scale || 1);
  let h = scale * worldH * W / 2 * (sprite.scale || 1);
  const cap = caps[sprite.type] || 540;
  if (w > cap) { h *= cap / w; w = cap; }
  if (w < 3 || x < -w || x > W + w) return;
  // Soft ground shadow.
  ctx.fillStyle = 'rgba(30,20,40,0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.42, Math.max(1.5, h * 0.03), 0, 0, Math.PI * 2);
  ctx.fill();
  switch (sprite.type) {
    case 'palm': drawPalm(ctx, x, y, w, h, sprite.flip, night); break;
    case 'mangrove': drawMangrove(ctx, x, y, w, h, night); break;
    case 'lighthouse': drawLighthouse(ctx, x, y, w, h, time); break;
    case 'grandstand': drawGrandstand(ctx, x, y, w, h, sprite.seed || 0); break;
    case 'umbrella': {
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = Math.max(1.5, w * 0.03);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.08, y - h * 0.82);
      ctx.stroke();
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#ff7847' : '#fff3e0';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.08, y - h * 0.98);
        ctx.arc(x + w * 0.08, y - h * 0.8, w * 0.52, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'rock': {
      ctx.fillStyle = night ? '#334155' : '#7d7468';
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y);
      ctx.lineTo(x - w * 0.28, y - h * 0.72);
      ctx.lineTo(x + w * 0.08, y - h);
      ctx.lineTo(x + w * 0.42, y - h * 0.5);
      ctx.lineTo(x + w / 2, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.28, y - h * 0.72);
      ctx.lineTo(x + w * 0.08, y - h);
      ctx.lineTo(x + w * 0.1, y - h * 0.4);
      ctx.lineTo(x - w * 0.1, y - h * 0.35);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'lamp':
    case 'lantern': {
      ctx.strokeStyle = '#263238';
      ctx.lineWidth = Math.max(1.5, w * 0.09);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - h * 0.92);
      ctx.stroke();
      const glowR = w * (sprite.type === 'lantern' ? 1.5 : 1.1);
      const glow = ctx.createRadialGradient(x, y - h * 0.94, 1, x, y - h * 0.94, glowR);
      glow.addColorStop(0, 'rgba(255,220,140,0.75)');
      glow.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - glowR, y - h * 0.94 - glowR, glowR * 2, glowR * 2);
      ctx.fillStyle = sprite.type === 'lantern' ? '#ff9a3d' : '#ffe9a8';
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.94, w * 0.3, h * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'signpost': {
      ctx.fillStyle = '#6d4c41';
      ctx.fillRect(x - w * 0.035, y - h * 0.8, w * 0.07, h * 0.8);
      ctx.fillStyle = '#0e7c86';
      roundRectPath(ctx, x - w * 0.48, y - h, w * 0.96, h * 0.3, w * 0.05);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(5, h * 0.17)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(sprite.flip < 0 ? '◀ CUP' : 'CUP ▶', x, y - h * 0.79);
      break;
    }
    case 'curveSign': {
      ctx.fillStyle = '#455a64';
      ctx.fillRect(x - w * 0.03, y - h * 0.55, w * 0.06, h * 0.55);
      ctx.fillStyle = '#ffb703';
      roundRectPath(ctx, x - w * 0.5, y - h, w, h * 0.48, w * 0.07);
      ctx.fill();
      ctx.strokeStyle = '#263238';
      ctx.lineWidth = Math.max(1.5, w * 0.035);
      ctx.beginPath();
      const dir = sprite.flip;
      ctx.moveTo(x - dir * w * 0.3, y - h * 0.62);
      ctx.lineTo(x + dir * w * 0.12, y - h * 0.62);
      ctx.lineTo(x + dir * w * 0.12, y - h * 0.86);
      ctx.stroke();
      ctx.fillStyle = '#263238';
      ctx.beginPath();
      ctx.moveTo(x + dir * w * 0.34, y - h * 0.76);
      ctx.lineTo(x + dir * w * 0.02, y - h * 0.9);
      ctx.lineTo(x + dir * w * 0.02, y - h * 0.62);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'pierSign': {
      ctx.fillStyle = '#5c3d2e';
      ctx.fillRect(x - w * 0.42, y - h * 0.62, w * 0.07, h * 0.62);
      ctx.fillRect(x + w * 0.35, y - h * 0.62, w * 0.07, h * 0.62);
      ctx.fillStyle = '#0e7c86';
      roundRectPath(ctx, x - w * 0.52, y - h, w * 1.04, h * 0.42, w * 0.06);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(6, h * 0.16)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('PIER', x, y - h * 0.76);
      ctx.font = `800 ${Math.max(6, h * 0.16)}px system-ui, sans-serif`;
      ctx.fillText(sprite.flip < 0 ? '◀ SHORTCUT' : 'SHORTCUT ▶', x, y - h * 0.58 + h * 0.02);
      break;
    }
    case 'buoy': {
      const bob = Math.sin(time * 2 + (sprite.seed || 0) * 9) * h * 0.03;
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.42, y + bob);
      ctx.lineTo(x, y - h * 0.72 + bob);
      ctx.lineTo(x + w * 0.42, y + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff6e8';
      ctx.fillRect(x - w * 0.24, y - h * 0.38 + bob, w * 0.48, h * 0.13);
      ctx.fillStyle = '#ffe66d';
      ctx.beginPath();
      ctx.arc(x, y - h * 0.8 + bob, Math.max(1.5, w * 0.09), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: break;
  }
}

function drawArch(ctx, state, camera, segment, time) {
  const left = projectOnRoad(state, camera, segment.index * ROAD.segmentLength, -1.32);
  const right = projectOnRoad(state, camera, segment.index * ROAD.segmentLength, 1.32);
  if (!left || !right) return;
  const postH = left.scale * 3900 * W / 2;
  ctx.fillStyle = '#263238';
  const postW = Math.max(2, left.scale * 260 * W / 2);
  ctx.fillRect(left.x - postW / 2, left.y - postH, postW, postH);
  ctx.fillRect(right.x - postW / 2, right.y - postH, postW, postH);
  const bannerH = postH * 0.3;
  const bannerY = left.y - postH;
  // Checker trim.
  const cols = 14;
  for (let c = 0; c < cols; c += 1) {
    ctx.fillStyle = c % 2 === 0 ? '#111827' : '#f8fafc';
    const bx = lerp(left.x, right.x, c / cols);
    const bw = (right.x - left.x) / cols;
    ctx.fillRect(bx, bannerY, bw + 1, bannerH * 0.24);
    ctx.fillStyle = c % 2 === 0 ? '#f8fafc' : '#111827';
    ctx.fillRect(bx, bannerY + bannerH * 0.76, bw + 1, bannerH * 0.24);
  }
  ctx.fillStyle = segment.startLine ? '#e4572e' : '#0e7c86';
  ctx.fillRect(left.x, bannerY + bannerH * 0.24, right.x - left.x, bannerH * 0.52);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.max(7, bannerH * 0.42)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(segment.startLine ? 'SAFFRON COAST GRAND PRIX' : state.recipe.name.toUpperCase(),
    (left.x + right.x) / 2, bannerY + bannerH * 0.64);
  // Pennant flags fluttering on top.
  const flagColors = ['#ff7847', '#ffd23f', '#3a86ff', '#e63b7a', '#2f9e6e'];
  for (let i = 0; i < 9; i += 1) {
    const fx = lerp(left.x, right.x, (i + 0.5) / 9);
    const wave = Math.sin(time * 6 + i * 1.3) * bannerH * 0.05;
    ctx.fillStyle = flagColors[i % flagColors.length];
    ctx.beginPath();
    ctx.moveTo(fx, bannerY);
    ctx.lineTo(fx + bannerH * 0.34, bannerY - bannerH * 0.16 + wave);
    ctx.lineTo(fx, bannerY - bannerH * 0.3);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCrate(ctx, x, y, size, time, seedPhase) {
  const bob = Math.sin(time * 3.2 + seedPhase) * size * 0.09;
  const squash = 1 + Math.sin(time * 3.2 + seedPhase) * 0.06;
  const w = size * squash;
  const h = size / squash;
  const top = y - size * 0.55 + bob;
  ctx.fillStyle = 'rgba(30,20,40,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.06, w * 0.44, size * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  const gradient = ctx.createLinearGradient(x - w / 2, top, x + w / 2, top + h);
  gradient.addColorStop(0, '#ffe66d');
  gradient.addColorStop(0.55, '#ffb703');
  gradient.addColorStop(1, '#fb8500');
  ctx.fillStyle = gradient;
  roundRectPath(ctx, x - w / 2, top, w, h, size * 0.16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  roundRectPath(ctx, x - w / 2, top, w, h, size * 0.16);
  ctx.stroke();
  // Ribbon cross and a star: reads as "pick me up" at any size.
  ctx.fillStyle = '#e63b7a';
  ctx.fillRect(x - w * 0.09, top, w * 0.18, h);
  ctx.fillRect(x - w / 2, top + h * 0.41, w, h * 0.18);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${size * 0.52}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('★', x, top + h * 0.68);
  // Sparkles.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 3; i += 1) {
    const angle = time * 2.4 + seedPhase + i * 2.1;
    const sx = x + Math.cos(angle) * w * 0.72;
    const sy = top + h / 2 + Math.sin(angle) * h * 0.62;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1, size * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPearl(ctx, x, y, size, time) {
  ctx.fillStyle = 'rgba(30,20,40,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.5, size * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  const gradient = ctx.createRadialGradient(x - size * 0.16, y - size * 0.62, size * 0.06, x, y - size * 0.42, size * 0.55);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.55, '#f3d9ff');
  gradient.addColorStop(1, '#b388eb');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y - size * 0.42, size * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,180,0.55)';
  ctx.lineWidth = Math.max(1, size * 0.04);
  ctx.beginPath();
  ctx.arc(x, y - size * 0.42, size * 0.46, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  const glint = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.fillStyle = `rgba(255,255,255,${0.5 + glint * 0.5})`;
  ctx.beginPath();
  ctx.arc(x - size * 0.17, y - size * 0.62, size * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

// The kart itself, rear three-quarter view: fat rear tyres, bodywork in
// the racer's colour, spoiler, seat, driver with helmet and arms, exhaust
// flames under boost, bubble when shielded. `w` is the on-screen width.
export function drawKart(ctx, kart, x, y, w, time) {
  const h = w * 0.78;
  const lean = clamp(kart.angle, -1.2, 1.2);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean * 0.16);
  // Shadow.
  ctx.fillStyle = 'rgba(20,14,34,0.34)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.015, w * 0.52, h * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  // Boost flames.
  if (kart.boost > 0) {
    for (const side of [-1, 1]) {
      const flicker = 0.75 + 0.45 * Math.abs(Math.sin(time * 34 + side));
      const flameLen = h * 0.52 * flicker;
      const gradient = ctx.createLinearGradient(0, -h * 0.14, 0, -h * 0.14 + flameLen);
      gradient.addColorStop(0, 'rgba(255,240,170,0.95)');
      gradient.addColorStop(0.4, 'rgba(255,140,40,0.9)');
      gradient.addColorStop(1, 'rgba(255,60,30,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.2 - w * 0.075, -h * 0.16);
      ctx.lineTo(side * w * 0.2, -h * 0.16 + flameLen);
      ctx.lineTo(side * w * 0.2 + w * 0.075, -h * 0.16);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Rear tyres with hubcaps and tread shine.
  for (const side of [-1, 1]) {
    const tyreX = side * w * 0.37;
    ctx.fillStyle = '#1b1e26';
    roundRectPath(ctx, tyreX - w * 0.135, -h * 0.34, w * 0.27, h * 0.34, w * 0.07);
    ctx.fill();
    ctx.fillStyle = '#2c303c';
    roundRectPath(ctx, tyreX - w * 0.105, -h * 0.325, w * 0.21, h * 0.31, w * 0.055);
    ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.beginPath();
    ctx.arc(tyreX, -h * 0.17, w * 0.062, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#11141b';
    ctx.beginPath();
    ctx.arc(tyreX, -h * 0.17, w * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  // Front tyres peeking out, turned with the steering.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * w * 0.44, -h * 0.3);
    ctx.rotate(kart.steerVis * 0.4);
    ctx.fillStyle = '#22262f';
    roundRectPath(ctx, -w * 0.07, -h * 0.13, w * 0.14, h * 0.26, w * 0.045);
    ctx.fill();
    ctx.restore();
  }
  // Bodywork: main shell, nose hump, side pods.
  ctx.fillStyle = kart.color;
  roundRectPath(ctx, -w * 0.4, -h * 0.52, w * 0.8, h * 0.4, w * 0.13);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  roundRectPath(ctx, -w * 0.4, -h * 0.52, w * 0.8, h * 0.13, w * 0.1);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  roundRectPath(ctx, -w * 0.13, -h * 0.56, w * 0.26, h * 0.42, w * 0.09);
  ctx.fill();
  ctx.fillStyle = kart.color;
  for (const side of [-1, 1]) {
    roundRectPath(ctx, side * w * 0.46 - w * 0.09, -h * 0.42, w * 0.18, h * 0.24, w * 0.06);
    ctx.fill();
  }
  // Exhausts.
  ctx.fillStyle = '#9aa5b1';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * w * 0.2, -h * 0.15, w * 0.055, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#39424e';
    ctx.beginPath();
    ctx.ellipse(side * w * 0.2, -h * 0.15, w * 0.032, h * 0.026, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa5b1';
  }
  // Seat back and driver torso.
  ctx.fillStyle = '#263238';
  roundRectPath(ctx, -w * 0.21, -h * 0.78, w * 0.42, h * 0.34, w * 0.09);
  ctx.fill();
  ctx.fillStyle = kart.color;
  roundRectPath(ctx, -w * 0.17, -h * 0.82, w * 0.34, h * 0.3, w * 0.1);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  roundRectPath(ctx, -w * 0.05, -h * 0.82, w * 0.1, h * 0.3, w * 0.04);
  ctx.fill();
  // Arms to the wheel.
  ctx.strokeStyle = kart.color;
  ctx.lineWidth = Math.max(1.5, w * 0.075);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * w * 0.15, -h * 0.74);
    ctx.quadraticCurveTo(side * w * 0.3, -h * 0.66, side * w * 0.19, -h * 0.56 + kart.steerVis * side * h * 0.02);
    ctx.stroke();
  }
  // Steering wheel.
  ctx.strokeStyle = '#1b1e26';
  ctx.lineWidth = Math.max(1.5, w * 0.03);
  ctx.beginPath();
  ctx.ellipse(kart.steerVis * w * 0.03, -h * 0.545, w * 0.125, h * 0.052, kart.steerVis * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  // Helmet with stripe and visor hint.
  const helmetY = -h * 0.94 + Math.sin(time * 9 + kart.id * 2) * h * 0.006;
  ctx.fillStyle = kart.helmet;
  ctx.beginPath();
  ctx.arc(lean * w * 0.05, helmetY, w * 0.155, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.arc(lean * w * 0.05, helmetY, w * 0.155, Math.PI * 1.08, Math.PI * 1.92);
  ctx.lineTo(lean * w * 0.05, helmetY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(lean * w * 0.05 - w * 0.055, helmetY - w * 0.07, w * 0.045, w * 0.025, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // Spoiler on struts, accent-tipped.
  ctx.fillStyle = '#263238';
  for (const side of [-1, 1]) {
    ctx.fillRect(side * w * 0.3 - w * 0.022, -h * 0.72, w * 0.045, h * 0.22);
  }
  ctx.fillStyle = kart.color;
  roundRectPath(ctx, -w * 0.5, -h * 0.82, w, h * 0.11, w * 0.045);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  roundRectPath(ctx, -w * 0.5, -h * 0.82, w * 0.16, h * 0.11, w * 0.045);
  ctx.fill();
  roundRectPath(ctx, w * 0.34, -h * 0.82, w * 0.16, h * 0.11, w * 0.045);
  ctx.fill();
  // Number roundel on the back.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -h * 0.34, w * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#263238';
  ctx.font = `900 ${w * 0.11}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(kart.gridSlot + 1), 0, -h * 0.34 + w * 0.04);
  ctx.restore();

  // Bubble shield around the whole kart.
  if (kart.shield > 0) {
    const pulse = 1 + Math.sin(time * 5) * 0.02;
    ctx.strokeStyle = 'rgba(120,225,255,0.85)';
    ctx.lineWidth = Math.max(1.5, w * 0.012);
    ctx.fillStyle = 'rgba(120,225,255,0.13)';
    ctx.beginPath();
    ctx.ellipse(x, y - h * 0.44, w * 0.62 * pulse, h * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(x, y - h * 0.44, w * 0.62 * pulse, h * 0.62 * pulse, 0, Math.PI * 1.15, Math.PI * 1.55);
    ctx.stroke();
  }
  // Magnet aura.
  if (kart.magnet > 0) {
    ctx.strokeStyle = 'rgba(255,210,63,0.75)';
    ctx.lineWidth = Math.max(1.5, w * 0.014);
    for (let i = 0; i < 3; i += 1) {
      const radius = w * (0.55 + i * 0.16) * (1 + Math.sin(time * 7 - i) * 0.04);
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.42, radius, radius * 0.72, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }
  }
  // Spin stars.
  if (kart.spin > 0) {
    ctx.fillStyle = '#ffe66d';
    ctx.font = `900 ${Math.max(10, w * 0.13)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i += 1) {
      const angle = time * 9 + i * 2.1;
      ctx.fillText('★', x + Math.cos(angle) * w * 0.3, y - h * 1.12 + Math.sin(angle) * h * 0.07);
    }
  }
}

function drawParticles(ctx, state, camera, time) {
  for (const particle of state.particles) {
    const projected = projectOnRoad(state, camera, particle.z, particle.x, particle.y);
    if (!projected) continue;
    const size = Math.min(62, projected.scale * 260 * particle.size * W / 2);
    if (size < 1) continue;
    const alpha = clamp(particle.ttl / particle.max, 0, 1);
    if (particle.kind === 'smoke' || particle.kind === 'dust') {
      ctx.fillStyle = particle.kind === 'smoke'
        ? `rgba(235,238,245,${alpha * 0.34})`
        : `rgba(222,184,120,${alpha * 0.4})`;
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, size * 0.62 * (1.6 - alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (particle.kind === 'flame') {
      ctx.fillStyle = particle.hue > 0.5 ? `rgba(255,150,40,${alpha * 0.85})` : `rgba(255,215,90,${alpha * 0.9})`;
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, size * 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (particle.kind === 'confetti') {
      const colors = ['#ff7847', '#ffd23f', '#3a86ff', '#e63b7a', '#2f9e6e', '#8338ec'];
      ctx.save();
      ctx.translate(projected.x, projected.y);
      ctx.rotate(time * 7 + particle.hue * 20);
      ctx.fillStyle = colors[Math.floor(particle.hue * colors.length) % colors.length];
      ctx.globalAlpha = alpha;
      ctx.fillRect(-size * 0.5, -size * 0.22, size, size * 0.44);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = particle.kind === 'star' ? `rgba(255,230,109,${alpha})` : `rgba(255,244,190,${alpha})`;
      ctx.font = `900 ${Math.max(6, size * 1.6)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('★', projected.x, projected.y);
    }
  }
}

// Full world render. Returns projected kart positions for HUD name tags
// and the magnet beam.
export function renderWorld(ctx, state, camera, time) {
  drawSky(ctx, state, time);
  drawRoad(ctx, state, camera);
  const { track } = state;
  const baseSegment = segmentAt(track, mod(camera.camZ, track.length));
  const screenKarts = new Map();

  // Far to near: scenery, crates, pearls, arches, then karts.
  for (let n = ROAD.drawDistance - 1; n >= 0; n -= 1) {
    const segment = track.segments[(baseSegment.index + n) % track.segments.length];
    const segZ = segment.index * ROAD.segmentLength;
    const clipY = segment.clip;
    const withClip = (draw) => {
      if (clipY < H) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, clipY);
        ctx.clip();
        draw();
        ctx.restore();
      } else draw();
    };
    ctx.globalAlpha = 1 - segment.fog * 0.45;
    for (const sprite of segment.sprites) {
      const projected = projectOnRoad(state, camera, segZ, sprite.offset);
      if (projected && projected.dz > 620) {
        const fade = clamp((projected.dz - 620) / 900, 0, 1);
        ctx.globalAlpha = (1 - segment.fog * 0.45) * fade;
        withClip(() => drawSprite(ctx, sprite, projected.x, projected.y, projected.scale, state, time));
        ctx.globalAlpha = 1 - segment.fog * 0.45;
      }
    }
    if (segment.arch) withClip(() => drawArch(ctx, state, camera, segment, time));
    if (segment.crates) {
      for (const crate of segment.crates) {
        if (crate.taken) continue;
        const projected = projectOnRoad(state, camera, segZ + ROAD.segmentLength / 2, crate.x);
        if (!projected) continue;
        const size = Math.min(230, projected.scale * 680 * W / 2);
        if (size > 4) withClip(() => drawCrate(ctx, projected.x, projected.y, size, time, crate.x * 7));
      }
    }
    ctx.globalAlpha = 1;
    for (const pearl of state.pearls) {
      if (segmentAt(track, pearl.z).index !== segment.index) continue;
      const projected = projectOnRoad(state, camera, pearl.z, pearl.x);
      if (!projected) continue;
      const size = Math.min(190, projected.scale * 520 * W / 2);
      if (size > 3) withClip(() => drawPearl(ctx, projected.x, projected.y, size, time));
    }
    for (const kart of state.karts) {
      if (kart.isPlayer && !camera.playerInWorld) continue;
      if (segmentAt(track, kart.z).index !== segment.index) continue;
      const projected = projectOnRoad(state, camera, kart.z, kart.x);
      if (!projected) continue;
      const w = Math.min(560, projected.scale * 790 * W / 2);
      if (w < 5) continue;
      screenKarts.set(kart.id, { x: projected.x, y: projected.y, w, dz: projected.dz });
      withClip(() => drawKart(ctx, kart, projected.x, projected.y, w, time));
    }
  }

  drawParticles(ctx, state, camera, time);

  // Magnet beam from the user to the drained rival.
  for (const kart of state.karts) {
    if (kart.magnet <= 0) continue;
    const from = kart.isPlayer && !camera.playerInWorld
      ? { x: W / 2, y: H - 190 }
      : screenKarts.get(kart.id);
    if (!from) continue;
    let victim = null;
    let bestGap = 11000;
    for (const other of state.karts) {
      const gap = other.progress - kart.progress;
      if (other !== kart && gap > 0 && gap < bestGap) { victim = other; bestGap = gap; }
    }
    const to = victim ? screenKarts.get(victim.id) : null;
    if (!to) continue;
    ctx.strokeStyle = 'rgba(255,210,63,0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 90;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y - 60);
    ctx.quadraticCurveTo((from.x + to.x) / 2, Math.min(from.y, to.y) - 130, to.x, to.y - to.w * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Rival name tags when they are close enough to read.
  ctx.textAlign = 'center';
  for (const kart of state.karts) {
    if (kart.isPlayer || state.phase === 'countdown') continue;
    const pos = screenKarts.get(kart.id);
    if (!pos || pos.dz > 10000 || pos.w < 62) continue;
    const label = `${kart.position}. ${kart.name}`;
    ctx.font = '700 15px system-ui, sans-serif';
    const labelW = ctx.measureText(label).width + 16;
    const labelY = pos.y - pos.w * 0.98 - 26;
    ctx.fillStyle = 'rgba(17,24,39,0.62)';
    roundRectPath(ctx, pos.x - labelW / 2, labelY - 15, labelW, 22, 11);
    ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(pos.x - labelW / 2 + 11, labelY - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, pos.x + 5, labelY + 1);
  }
  return screenKarts;
}

// The player's own kart, large at the bottom of the chase view.
export function renderPlayerKart(ctx, state, time) {
  const kart = state.player;
  const speedPct = kart.speed / (ROAD.segmentLength * 60);
  const shake = state.cameraShake * 14 + (kart.offRoad && speedPct > 0.2 ? 3.5 : 0);
  const bounce = Math.sin(time * 26) * speedPct * 2.4 + (shake ? Math.sin(time * 61) * shake * 0.4 : 0);
  const x = W / 2 + kart.steerVis * 52 + (shake ? Math.sin(time * 53) * shake : 0);
  const y = H - 6 + bounce;
  const w = 392 * (1 + (kart.boost > 0 ? 0.035 : 0));
  drawKart(ctx, kart, x, y, w, time);
}

// Speed streaks at the screen edges while boosting.
export function renderSpeedLines(ctx, state, time) {
  const kart = state.player;
  if (kart.boost <= 0) return;
  const strength = clamp(kart.boost / 1.2, 0, 1);
  ctx.strokeStyle = `rgba(255,255,255,${0.34 * strength})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12;
    const radius = 430 + mod(i * 137 + time * 1500, 260);
    const cx = W / 2 + Math.cos(angle) * radius * 1.25;
    const cy = H / 2 + Math.sin(angle) * radius * 0.72;
    const len = 42 + strength * 70;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len * 0.6);
    ctx.stroke();
  }
  // Warm vignette pulse.
  const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vignette.addColorStop(0, 'rgba(255,120,40,0)');
  vignette.addColorStop(1, `rgba(255,90,30,${0.2 * strength})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}

export { roundRectPath };
