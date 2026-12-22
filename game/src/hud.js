// Heads-up display and screens: race HUD (lap counter, position,
// standings, minimap, speed, item slot, drift charge), countdown
// lights, title menu over the attract race, help, pause and results.
// Buttons register their rectangles with the input system each frame.

import { DIFFICULTIES, ITEMS, KART, RACE, TRACKS, VIEW } from './config.js';
import { drawKart, roundRectPath } from './render.js';
import { resultsTable } from './world.js';
import { clamp, formatRaceTime, ordinal } from './random.js';

const W = VIEW.width;
const H = VIEW.height;
const INK = '#ffffff';
const PANEL = 'rgba(13,20,38,0.74)';
const PANEL_EDGE = 'rgba(255,255,255,0.16)';
const SAFFRON = '#ffb703';
const CORAL = '#ff7847';
const TEAL = '#2ec4b6';

function panel(ctx, x, y, w, h, radius = 16) {
  ctx.fillStyle = PANEL;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, value, x, y, size, { weight = 800, color = INK, align = 'left', alpha = 1 } = {}) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
  ctx.globalAlpha = 1;
}

function button(ctx, input, id, x, y, w, h, label, { primary = false, selected = false, size = 21 } = {}) {
  input.buttons.push({ id, x, y, w, h });
  const hover = input.mouse.x >= x && input.mouse.x <= x + w
    && input.mouse.y >= y && input.mouse.y <= y + h;
  const gradient = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    gradient.addColorStop(0, hover ? '#ffb703' : '#fb8500');
    gradient.addColorStop(1, hover ? '#fb8500' : '#e4572e');
  } else if (selected) {
    gradient.addColorStop(0, '#0e7c86');
    gradient.addColorStop(1, '#0a5c66');
  } else {
    gradient.addColorStop(0, hover ? 'rgba(38,54,88,0.95)' : 'rgba(20,30,54,0.9)');
    gradient.addColorStop(1, hover ? 'rgba(26,40,70,0.95)' : 'rgba(14,22,42,0.9)');
  }
  ctx.fillStyle = gradient;
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = selected ? TEAL : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = selected ? 3 : 1.5;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + size * 0.36, size, { align: 'center', weight: 900 });
  return hover;
}

// Original item icons, drawn to read at a glance in the item slot.
export function drawItemIcon(ctx, itemId, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size;
  if (itemId === 'chili') {
    ctx.fillStyle = '#ff4d2e';
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.52, -s * 0.1, s * 0.34, s * 0.34);
    ctx.quadraticCurveTo(s * 0.2, s * 0.52, -s * 0.05, s * 0.44);
    ctx.quadraticCurveTo(s * 0.24, s * 0.1, -s * 0.28, -s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(s * 0.08, -s * 0.08, s * 0.07, s * 0.2, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2e8b47';
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, -s * 0.36);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.55, -s * 0.08, -s * 0.58);
    ctx.stroke();
    ctx.fillStyle = '#ffb703';
    ctx.font = `900 ${s * 0.34}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('»', s * 0.34, s * 0.52);
  } else if (itemId === 'shield') {
    const gradient = ctx.createRadialGradient(-s * 0.16, -s * 0.2, s * 0.05, 0, 0, s * 0.52);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.45, 'rgba(140,230,255,0.55)');
    gradient.addColorStop(1, 'rgba(40,160,220,0.75)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = s * 0.045;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(-s * 0.18, -s * 0.22, s * 0.13, s * 0.07, -0.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'pearl') {
    const gradient = ctx.createRadialGradient(-s * 0.16, -s * 0.2, s * 0.05, 0, 0, s * 0.52);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.55, '#f3d9ff');
    gradient.addColorStop(1, '#a06cd5');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.47, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,180,0.6)';
    ctx.lineWidth = s * 0.045;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.47, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${s * 0.3}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('✦', -s * 0.15, -s * 0.08);
  } else if (itemId === 'magnet') {
    // Starfruit cross-section: a five-pointed star with a glowing core.
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + i * Math.PI / 5;
      const radius = i % 2 === 0 ? s * 0.52 : s * 0.26;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = s * 0.04;
    ctx.stroke();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,63,0.8)';
    ctx.lineWidth = s * 0.05;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.52, 0, s * 0.2, side < 0 ? -0.9 : Math.PI - 0.9, side < 0 ? 0.9 : Math.PI + 0.9);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMinimap(ctx, state, x, y, size) {
  panel(ctx, x, y, size, size + 30);
  text(ctx, state.recipe.name.toUpperCase(), x + size / 2, y + 22, 13, { align: 'center', color: SAFFRON, weight: 900 });
  const outline = state.track.outline;
  const pad = 16;
  const plot = size - pad * 2;
  const top = y + 30;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  outline.forEach((point, i) => {
    const px = x + pad + point.x * plot;
    const py = top + pad + point.y * (plot - 8);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,30,54,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start tick.
  const start = outline[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + pad + start.x * plot - 4, top + pad + start.y * (plot - 8) - 2, 8, 4);
  for (const kart of state.karts) {
    const index = Math.floor((kart.z / state.track.length) * outline.length) % outline.length;
    const point = outline[index];
    const px = x + pad + point.x * plot;
    const py = top + pad + point.y * (plot - 8);
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(px, py, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = kart.isPlayer ? 2.5 : 1.2;
    ctx.stroke();
  }
}

function drawStandings(ctx, state, x, y, w) {
  const rowH = 25;
  panel(ctx, x, y, w, rowH * state.karts.length + 14);
  state.standings.forEach((kart, i) => {
    const ry = y + 8 + i * rowH;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,183,3,0.24)';
      roundRectPath(ctx, x + 5, ry, w - 10, rowH - 2, 7);
      ctx.fill();
    }
    text(ctx, String(i + 1), x + 18, ry + 17, 15, { align: 'center', color: i === 0 ? SAFFRON : INK });
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(x + 38, ry + 12, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, kart.name, x + 52, ry + 17, 15, { weight: kart.isPlayer ? 900 : 700 });
    if (kart.item && !kart.isPlayer) {
      drawItemIcon(ctx, kart.item, x + w - 20, ry + 12, 17);
    }
  });
}

function pedal(ctx, input, id, x, y, w, h, label, sub = '') {
  input.pedals.push({ id, x, y, w, h });
  const pressed = input.pressedPedals.has(id);
  ctx.fillStyle = pressed ? 'rgba(255,183,3,0.55)' : 'rgba(13,20,38,0.5)';
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + (sub ? 2 : 10), 26, { align: 'center', weight: 900 });
  if (sub) text(ctx, sub, x + w / 2, y + h / 2 + 24, 12, { align: 'center', color: SAFFRON });
}

export function drawRaceHud(ctx, state, input, ui) {
  const player = state.player;
  // Lap counter, top-left.
  panel(ctx, 18, 16, 196, 92);
  text(ctx, 'LAP', 36, 48, 17, { color: SAFFRON, weight: 900 });
  text(ctx, `${player.lap}/${RACE.laps}`, 36, 92, 46, { weight: 900 });
  text(ctx, formatRaceTime(state.time), 132, 52, 19, { weight: 800 });
  text(ctx, player.bestLap ? `BEST ${formatRaceTime(player.bestLap)}` : 'BEST --:--.-', 132, 78, 13, { color: TEAL });
  if (player.lap === RACE.laps && !player.finished) {
    text(ctx, 'FINAL LAP', 132, 98, 13, { color: CORAL, weight: 900 });
  }
  // Position, top-right.
  panel(ctx, W - 214, 16, 196, 92);
  text(ctx, ordinal(player.position), W - 196, 78, 52, { weight: 900, color: player.position === 1 ? SAFFRON : INK });
  text(ctx, `/ ${state.karts.length}`, W - 196 + ctx.measureText(ordinal(player.position)).width + 8, 78, 22, { color: 'rgba(255,255,255,0.75)' });
  const leader = state.standings[0];
  const gap = player.position === 1
    ? 'LEADING THE CUP'
    : `-${Math.max(0, (leader.progress - player.progress) / Math.max(3000, player.speed)).toFixed(1)}s TO ${leader.name.toUpperCase()}`;
  text(ctx, gap, W - 196, 100, 13, { color: TEAL, weight: 800 });

  drawMinimap(ctx, state, 18, 122, 168);
  drawStandings(ctx, state, W - 196, 122, 178);

  // Speed, bottom-left of the player kart.
  const kmh = Math.round(Math.abs(player.speed) / KART.maxSpeed * 168);
  panel(ctx, 222, H - 104, 168, 88);
  text(ctx, String(kmh), 306, H - 48, 48, { align: 'center', weight: 900, color: player.boost > 0 ? SAFFRON : INK });
  text(ctx, 'km/h', 306, H - 26, 14, { align: 'center', color: 'rgba(255,255,255,0.75)' });
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRectPath(ctx, 238, H - 96, 136, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.boost > 0 ? SAFFRON : TEAL;
  roundRectPath(ctx, 238, H - 96, 136 * clamp(Math.abs(player.speed) / (KART.maxSpeed * 1.35), 0, 1), 8, 4);
  ctx.fill();

  // Item slot, bottom-right of the player kart. Clickable.
  const slotX = W - 402;
  const slotY = H - 132;
  input.pedals.push({ id: 'item', x: slotX, y: slotY, w: 116, h: 116 });
  panel(ctx, slotX, slotY, 116, 116, 18);
  if (player.item) {
    const pulse = 1 + Math.sin(state.time * 5.5) * 0.04;
    drawItemIcon(ctx, player.item, slotX + 58, slotY + 48, 74 * pulse);
    text(ctx, ITEMS[player.item].short, slotX + 58, slotY + 100, 16, { align: 'center', weight: 900, color: SAFFRON });
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 7]);
    roundRectPath(ctx, slotX + 14, slotY + 12, 88, 72, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'ITEM', slotX + 58, slotY + 100, 15, { align: 'center', color: 'rgba(255,255,255,0.55)', weight: 900 });
    text(ctx, '★', slotX + 58, slotY + 62, 34, { align: 'center', color: 'rgba(255,255,255,0.4)' });
  }
  text(ctx, 'SPACE', slotX + 58, slotY - 8, 12, { align: 'center', color: 'rgba(255,255,255,0.8)', weight: 800 });

  // Drift charge / boost meter above the kart.
  if (player.drift || player.boost > 0) {
    const charge = player.drift ? player.drift.charge : clamp(player.boost / 2.4, 0, 1);
    const barW = 320;
    panel(ctx, W / 2 - barW / 2, H - 374, barW, 34, 12);
    text(ctx, player.drift ? (charge > 0.32 ? 'RELEASE FOR BOOST!' : 'DRIFTING…') : 'BOOST!',
      W / 2, H - 374 + 23, 15, { align: 'center', weight: 900, color: charge > 0.32 ? SAFFRON : INK });
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRectPath(ctx, W / 2 - barW / 2 + 12, H - 374 + 26, barW - 24, 5, 3);
    ctx.fill();
    ctx.fillStyle = charge > 0.75 ? CORAL : SAFFRON;
    roundRectPath(ctx, W / 2 - barW / 2 + 12, H - 374 + 26, (barW - 24) * charge, 5, 3);
    ctx.fill();
  }

  // Centre announcements.
  const message = state.messages[state.messages.length - 1];
  if (message && state.phase !== 'countdown') {
    const alpha = clamp(message.ttl / Math.min(0.5, message.max), 0, 1);
    ctx.globalAlpha = alpha;
    ctx.font = '900 45px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(13,20,38,0.55)';
    const labelW = ctx.measureText(message.text).width + 56;
    roundRectPath(ctx, W / 2 - labelW / 2, 122, labelW, message.sub ? 88 : 66, 18);
    ctx.fill();
    ctx.fillStyle = SAFFRON;
    ctx.fillText(message.text, W / 2, 170);
    if (message.sub) text(ctx, message.sub, W / 2, 200, 19, { align: 'center', weight: 700 });
    ctx.globalAlpha = 1;
  }

  // Mouse pedals.
  pedal(ctx, input, 'left', 18, H - 104, 92, 88, '◀');
  pedal(ctx, input, 'right', 118, H - 104, 92, 88, '▶');
  pedal(ctx, input, 'drift', W - 276, H - 104, 84, 88, 'DRIFT', 'SHIFT');
  pedal(ctx, input, 'brake', W - 184, H - 104, 84, 88, 'BRAKE', '↓');
  pedal(ctx, input, 'gas', W - 92, H - 120, 76, 104, 'GAS', '↑');

  if (ui.muted) text(ctx, 'MUTED (M)', W / 2, 34, 14, { align: 'center', color: 'rgba(255,255,255,0.8)' });
}

export function drawCountdown(ctx, state) {
  const count = Math.ceil(state.countdown);
  const lit = clamp(4 - count, 0, 3);
  panel(ctx, W / 2 - 170, 18, 340, 104, 20);
  for (let i = 0; i < 3; i += 1) {
    const cx = W / 2 - 92 + i * 92;
    ctx.fillStyle = '#1b2438';
    ctx.beginPath();
    ctx.arc(cx, 70, 34, 0, Math.PI * 2);
    ctx.fill();
    if (i < lit) {
      const gradient = ctx.createRadialGradient(cx - 8, 58, 4, cx, 70, 32);
      gradient.addColorStop(0, '#ffb3a0');
      gradient.addColorStop(0.5, '#ff4d2e');
      gradient.addColorStop(1, '#c22e12');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, 70, 29, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, 70, 34, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (count >= 1 && count <= 3) {
    const frac = state.countdown - Math.floor(state.countdown);
    const scale = 1 + (1 - frac) * 0.25;
    ctx.save();
    ctx.translate(W / 2, 262);
    ctx.scale(scale, scale);
    ctx.font = '900 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(13,20,38,0.45)';
    ctx.fillText(String(count), 4, 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(count), 0, 40);
    ctx.restore();
  }
  panel(ctx, W / 2 - 252, 330, 504, 40, 14);
  text(ctx, 'Get ready… hold ↑ / W to rev!', W / 2, 357, 19,
    { align: 'center', weight: 700 });
}

function drawTitle(ctx, time) {
  const bounce = Math.sin(time * 1.6) * 4;
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(13,20,38,0.55)';
  ctx.fillText('SAFFRON COAST', W / 2 + 4, 118 + bounce);
  const gradient = ctx.createLinearGradient(0, 40, 0, 125);
  gradient.addColorStop(0, '#fff3b0');
  gradient.addColorStop(0.55, '#ffb703');
  gradient.addColorStop(1, '#fb8500');
  ctx.fillStyle = gradient;
  ctx.fillText('SAFFRON COAST', W / 2, 114 + bounce);
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(13,20,38,0.55)';
  ctx.fillText('KART CUP', W / 2 + 3, 178 + bounce);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('KART CUP', W / 2, 175 + bounce);
  text(ctx, 'Eight karts · three laps · one sunset. Items decide comebacks.', W / 2, 212, 20,
    { align: 'center', weight: 700 });
}

export function drawMenu(ctx, state, input, ui, time) {
  // Dim the attract race a touch at the bottom for legibility.
  const shade = ctx.createLinearGradient(0, H * 0.35, 0, H);
  shade.addColorStop(0, 'rgba(10,16,32,0)');
  shade.addColorStop(1, 'rgba(10,16,32,0.62)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  drawTitle(ctx, time);

  // Track cards.
  TRACKS.forEach((track, i) => {
    const x = W / 2 - 330 + i * 340;
    const y = 238;
    const selected = ui.trackIndex === i;
    panel(ctx, x, y, 320, 104, 18);
    if (selected) {
      ctx.strokeStyle = SAFFRON;
      ctx.lineWidth = 3.5;
      roundRectPath(ctx, x, y, 320, 104, 18);
      ctx.stroke();
    }
    input.buttons.push({ id: `track:${i}`, x, y, w: 320, h: 104 });
    const sky = ctx.createLinearGradient(x, y, x, y + 104);
    sky.addColorStop(0, track.palette.skyTop);
    sky.addColorStop(0.6, track.palette.skyLow);
    sky.addColorStop(1, track.palette.horizon);
    ctx.fillStyle = sky;
    roundRectPath(ctx, x + 10, y + 10, 84, 84, 12);
    ctx.fill();
    ctx.fillStyle = track.palette.sun;
    ctx.beginPath();
    ctx.arc(x + 52, y + 44, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = track.palette.sea;
    ctx.fillRect(x + 10, y + 66, 84, 28);
    text(ctx, track.name, x + 108, y + 44, 24, { weight: 900 });
    text(ctx, track.tagline, x + 108, y + 70, 14.5, { weight: 600, color: 'rgba(255,255,255,0.85)' });
    text(ctx, selected ? '● SELECTED' : '○ click to select', x + 108, y + 92, 13,
      { weight: 800, color: selected ? SAFFRON : 'rgba(255,255,255,0.6)' });
  });

  // Difficulty pills.
  DIFFICULTIES.forEach((difficulty, i) => {
    button(ctx, input, `difficulty:${difficulty.id}`, W / 2 - 330 + i * 224, 360, 212, 52,
      difficulty.label, { selected: ui.difficultyId === difficulty.id, size: 19 });
  });

  button(ctx, input, 'start', W / 2 - 190, 434, 380, 76, '▶  START RACE', { primary: true, size: 30 });
  button(ctx, input, 'help', W / 2 - 190, 524, 184, 52, 'HOW TO PLAY', { size: 18 });
  button(ctx, input, 'mute', W / 2 + 6, 524, 184, 52, ui.muted ? 'SOUND: OFF' : 'SOUND: ON', { size: 18 });

  // Item legend.
  const items = Object.values(ITEMS);
  items.forEach((item, i) => {
    const x = W / 2 - 330 + i * 168;
    panel(ctx, x, 596, 156, 92, 14);
    drawItemIcon(ctx, item.id, x + 34, 634, 46);
    text(ctx, item.name.split(' ')[0], x + 66, 628, 16, { weight: 900 });
    text(ctx, item.name.split(' ').slice(1).join(' '), x + 66, 648, 16, { weight: 900 });
    text(ctx, item.id === 'chili' ? 'boost' : item.id === 'shield' ? 'block a spin' : item.id === 'pearl' ? 'drop a slick' : 'drain ahead',
      x + 78, 676, 13, { align: 'center', color: 'rgba(255,255,255,0.75)', weight: 600 });
  });
  text(ctx, 'Arrows / WASD drive · SPACE item · SHIFT drift · mouse: hold to steer + gas', W / 2, 712, 15,
    { align: 'center', weight: 700, color: 'rgba(255,255,255,0.9)' });
}

export function drawHelp(ctx, input) {
  ctx.fillStyle = 'rgba(8,12,26,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 430, 54, 860, 612, 22);
  text(ctx, 'HOW TO PLAY', W / 2, 116, 40, { align: 'center', weight: 900, color: SAFFRON });
  const lines = [
    ['Drive', '↑ / W gas · ↓ / S brake & reverse · ← → / A D steer'],
    ['Mouse', 'Hold left button: gas + steer toward the pointer. Right-click: item.'],
    ['Pedals', 'On-screen ◀ ▶ DRIFT BRAKE GAS buttons work with mouse or touch.'],
    ['Item', 'SPACE (or click the item slot). Drive through ★ crates to pick one up.'],
    ['Drift', 'Hold SHIFT while steering at speed, release for a boost. Longer = bigger.'],
    ['Sun pads', 'Glowing discs on the asphalt give a free boost — weave for them.'],
    ['Pier shortcut', 'At the hairpin, the plank pier outside is legal and quick. Sand is slow!'],
    ['Race', '3 laps, 8 karts. You start 8th — crates favour the back of the field.'],
    ['Pause / mute', 'P or Esc pauses · M mutes · R restarts from pause/results.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 162 + i * 42;
    text(ctx, head, W / 2 - 390, y, 19, { weight: 900, color: TEAL });
    text(ctx, body, W / 2 - 196, y, 18.5, { weight: 600 });
  });
  Object.values(ITEMS).forEach((item, i) => {
    const x = W / 2 - 390 + i * 200;
    drawItemIcon(ctx, item.id, x + 30, 554, 52);
    text(ctx, item.name, x + 66, 548, 16.5, { weight: 900 });
    const words = item.blurb.split(' ');
    let line = '';
    let ly = 572;
    for (const word of words) {
      if ((line + word).length > 21) {
        text(ctx, line.trim(), x + 66, ly, 13, { weight: 600, color: 'rgba(255,255,255,0.8)' });
        ly += 17;
        line = '';
      }
      line += `${word} `;
    }
    if (line.trim()) text(ctx, line.trim(), x + 66, ly, 13, { weight: 600, color: 'rgba(255,255,255,0.8)' });
  });
  button(ctx, input, 'back', W / 2 - 110, 622, 220, 38, 'BACK', { primary: true, size: 18 });
}

export function drawPause(ctx, input, ui) {
  ctx.fillStyle = 'rgba(8,12,26,0.6)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 220, 168, 440, 384, 22);
  text(ctx, 'PAUSED', W / 2, 242, 46, { align: 'center', weight: 900, color: SAFFRON });
  button(ctx, input, 'resume', W / 2 - 160, 276, 320, 58, 'RESUME', { primary: true, size: 22 });
  button(ctx, input, 'restart', W / 2 - 160, 348, 320, 54, 'RESTART RACE', { size: 20 });
  button(ctx, input, 'menu', W / 2 - 160, 416, 320, 54, 'QUIT TO MENU', { size: 20 });
  button(ctx, input, 'mute', W / 2 - 160, 484, 320, 48, ui.muted ? 'SOUND: OFF' : 'SOUND: ON', { size: 18 });
}

export function drawResults(ctx, state, input, time) {
  const rows = resultsTable(state);
  const playerRow = rows.find((row) => row.isPlayer);
  ctx.fillStyle = 'rgba(8,12,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 400, 52, 800, 542, 24);
  const headline = playerRow.position === 1 ? '🏆 YOU WIN THE CUP!'
    : playerRow.position <= 3 ? `PODIUM — ${ordinal(playerRow.position).toUpperCase()} PLACE!`
      : `${ordinal(playerRow.position).toUpperCase()} PLACE`;
  text(ctx, headline, W / 2, 122, 44, { align: 'center', weight: 900, color: playerRow.position === 1 ? SAFFRON : INK });
  text(ctx, `${state.recipe.name} · ${state.difficulty.label} · ${RACE.laps} laps`, W / 2, 152, 18,
    { align: 'center', weight: 700, color: TEAL });
  // Podium karts for the top three.
  const podium = rows.slice(0, 3);
  const spots = [{ x: W / 2, y: 290, w: 168 }, { x: W / 2 - 235, y: 308, w: 140 }, { x: W / 2 + 235, y: 316, w: 130 }];
  const order = [0, 1, 2];
  for (const i of order) {
    const row = podium[i];
    const kart = state.karts.find((k) => k.name === row.name);
    const spot = spots[i];
    ctx.fillStyle = i === 0 ? SAFFRON : i === 1 ? '#cfd8dc' : '#cd8f52';
    roundRectPath(ctx, spot.x - 84, spot.y, 168, 34, 8);
    ctx.fill();
    text(ctx, ordinal(row.position), spot.x, spot.y + 25, 22, { align: 'center', weight: 900, color: '#263238' });
    if (kart) drawKart(ctx, { ...kart, boost: 0, shield: 0, magnet: 0, spin: 0, angle: 0, steerVis: 0 },
      spot.x, spot.y - 2, spot.w, time);
    text(ctx, row.name, spot.x, spot.y + 58, 19, { align: 'center', weight: 900 });
  }
  // Full table.
  const tableY = 414;
  rows.forEach((row, i) => {
    const y = tableY + i * 22;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(255,183,3,0.22)';
      roundRectPath(ctx, W / 2 - 360, y - 16, 720, 22, 7);
      ctx.fill();
    }
    text(ctx, ordinal(row.position), W / 2 - 330, y, 16, { weight: 900, color: row.position === 1 ? SAFFRON : INK });
    ctx.fillStyle = row.color;
    ctx.beginPath();
    ctx.arc(W / 2 - 268, y - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, row.name, W / 2 - 252, y, 16, { weight: row.isPlayer ? 900 : 700 });
    text(ctx, formatRaceTime(row.time) + (row.finished ? '' : ' (proj.)'), W / 2 + 90, y, 16, { weight: 700 });
    text(ctx, row.bestLap ? `best ${formatRaceTime(row.bestLap)}` : '', W / 2 + 250, y, 15,
      { weight: 600, color: 'rgba(255,255,255,0.75)' });
  });
  button(ctx, input, 'again', W / 2 - 330, 608, 320, 62, 'RACE AGAIN', { primary: true, size: 23 });
  button(ctx, input, 'menu', W / 2 + 10, 608, 320, 62, 'CHANGE TRACK', { size: 23 });
}
