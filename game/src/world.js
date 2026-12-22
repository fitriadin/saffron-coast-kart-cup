// The race simulation: eight karts, arcade physics, rival AI, items,
// drift boosts, the pier shortcut, laps, positions and the finish.
// Pure logic with no DOM, stepped at a fixed 60 Hz so a seed replays
// exactly — the menu attract mode, the staged screenshots and the
// headless playtest all drive this same code.

import { DIFFICULTIES, ITEMS, KART, RACE, RACERS, ROAD, itemWeights } from './config.js';
import { buildTrack, curveAhead, loopDelta, segmentAt } from './track.js';
import { clamp, makeRng, mod, rngPickWeighted, rngRange } from './random.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

const GRID_ROW_GAP = 950; // world units between grid rows
const GRID_FIRST_ROW = -1400; // pole position sits behind the line

function makeKart(racer, index, isPlayer, rng) {
  // Grid: two columns, fastest rivals at the front, player eighth.
  const slot = isPlayer ? 7 : index - 1;
  const row = Math.floor(slot / 2);
  const column = slot % 2 === 0 ? -0.42 : 0.42;
  return {
    id: index,
    name: racer.name,
    color: racer.color,
    accent: racer.accent,
    helmet: racer.helmet,
    skill: racer.skill,
    isPlayer,
    gridSlot: slot,
    progress: GRID_FIRST_ROW - row * GRID_ROW_GAP - (slot % 2) * 220,
    z: 0,
    x: column,
    speed: 0,
    angle: 0, // visual yaw: steering lean, drift, spin
    steerVis: 0,
    item: null,
    shield: 0,
    boost: 0,
    magnet: 0,
    spin: 0,
    drift: null, // {dir, charge} while drifting
    offRoad: false,
    onPier: false,
    finished: false,
    finishTime: null,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    position: slot + 1,
    ai: {
      lane: column,
      laneTimer: rngRange(rng, 1, 4),
      itemTimer: rngRange(rng, 2, 6),
      wobble: rngRange(rng, 0, Math.PI * 2),
    },
    stats: { pickups: 0, uses: 0, bumps: 0, spins: 0 },
  };
}

export function createRace({ recipe, difficultyId = 'grand', seed = 1, attract = false }) {
  const difficulty = DIFFICULTIES.find((d) => d.id === difficultyId) || DIFFICULTIES[1];
  const track = buildTrack(recipe);
  const rng = makeRng(seed * 2654435761 + 97);
  const karts = RACERS.map((racer, index) => makeKart(racer, index, index === 0, rng));
  for (const kart of karts) kart.z = mod(kart.progress, track.length);
  const state = {
    track,
    recipe,
    difficulty,
    seed,
    attract,
    rng,
    phase: PHASE_COUNTDOWN,
    countdown: RACE.countdownSeconds,
    countdownBeep: 4,
    time: 0,
    karts,
    player: karts[0],
    pearls: [], // dropped tide pearls {z, x, ownerId, ttl}
    particles: [],
    events: [], // drained by audio/HUD each frame
    messages: [], // centre-screen announcements {text, sub, ttl, max}
    cameraShake: 0,
    skyOffset: 0,
    hillOffset: 0,
    finishOrder: [],
    playerFinishAt: null,
  };
  updatePositions(state);
  return state;
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

export function announce(state, text, sub = '', seconds = 2.2) {
  state.messages.push({ text, sub, ttl: seconds, max: seconds });
}

function updatePositions(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  state.standings = sorted;
}

function spawnParticles(state, kind, kart, count, spread = 1) {
  for (let i = 0; i < count; i += 1) {
    state.particles.push({
      kind,
      z: kart.z + rngRange(state.rng, -160, 160),
      x: kart.x + rngRange(state.rng, -0.22, 0.22) * spread,
      y: rngRange(state.rng, 0, 130),
      vx: rngRange(state.rng, -0.5, 0.5),
      vy: rngRange(state.rng, 60, 300),
      ttl: rngRange(state.rng, 0.35, 0.9),
      max: 0.9,
      size: rngRange(state.rng, 0.5, 1.3),
      hue: state.rng(),
    });
  }
  if (state.particles.length > 420) {
    state.particles.splice(0, state.particles.length - 420);
  }
}

function giveItem(state, kart) {
  if (kart.item) return;
  const id = rngPickWeighted(state.rng, itemWeights(kart.position, state.karts.length));
  kart.item = id;
  kart.stats.pickups += 1;
  if (kart.isPlayer && !state.attract) {
    emit(state, 'pickup', { item: id });
    announce(state, ITEMS[id].name, 'Press SPACE to use', 1.6);
  }
}

export function useItem(state, kart) {
  if (!kart.item || kart.spin > 0 || kart.finished) return false;
  const id = kart.item;
  kart.item = null;
  kart.stats.uses += 1;
  if (id === 'chili') {
    kart.boost = Math.max(kart.boost, 2.4);
    spawnParticles(state, 'flame', kart, 14);
  } else if (id === 'shield') {
    kart.shield = 12;
  } else if (id === 'pearl') {
    state.pearls.push({
      z: mod(kart.z - 700, state.track.length),
      x: kart.x,
      ownerId: kart.id,
      ttl: 26,
      bornAt: state.time,
    });
  } else if (id === 'magnet') {
    kart.magnet = 4;
  }
  if (kart.isPlayer && !state.attract) {
    emit(state, 'useItem', { item: id });
    announce(state, `${ITEMS[id].name}!`, '', 1.2);
  }
  return true;
}

function spinKart(state, kart, cause) {
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.speed *= 0.82;
    spawnParticles(state, 'spark', kart, 16);
    if (kart.isPlayer && !state.attract) {
      emit(state, 'shieldBlock');
      announce(state, 'Shield saved you!', '', 1.4);
    }
    return;
  }
  kart.spin = 1.15;
  kart.drift = null;
  kart.stats.spins += 1;
  spawnParticles(state, 'star', kart, 12);
  if (kart.isPlayer && !state.attract) {
    emit(state, 'spin');
    state.cameraShake = Math.max(state.cameraShake, 0.55);
    announce(state, cause === 'pearl' ? 'Tide Pearl spin-out!' : 'Spin-out!', '', 1.5);
  }
}

// One kart's driving for a step. `input` is {steer, throttle, brake,
// drift, useItem}; AI karts build their input in aiInput below.
function driveKart(state, kart, input, dt) {
  const { track } = state;
  const segment = segmentAt(track, kart.z);
  const speedPct = kart.speed / KART.maxSpeed;
  const startX = kart.x;

  // Steering: full lock fades a little at top speed, drift sharpens it.
  const steerAuthority = (0.55 + 0.45 * Math.min(1, speedPct * 1.6)) * (kart.drift ? 1.35 : 1);
  if (kart.spin > 0) {
    kart.angle += dt * 11;
    kart.speed = Math.max(0, kart.speed + KART.braking * 0.55 * dt);
  } else {
    kart.x += input.steer * KART.steerRate * steerAuthority * dt * Math.min(1, speedPct * 2.2 + 0.12);
    kart.steerVis += ((input.steer || 0) - kart.steerVis) * Math.min(1, dt * 10);
    const targetAngle = kart.drift ? kart.drift.dir * 0.62 : input.steer * 0.3;
    kart.angle += (targetAngle - kart.angle) * Math.min(1, dt * 8);
  }

  // The curve throws every kart outward; holding the racing line is skill.
  kart.x -= dt * 2 * speedPct * segment.curve * ROAD.centrifugal * (kart.drift ? 0.55 : 1);

  // Drift: hold drift while steering at speed to charge, release for boost.
  if (!kart.drift && input.drift && Math.abs(input.steer) > 0.25 && speedPct > 0.52 && kart.spin <= 0) {
    kart.drift = { dir: Math.sign(input.steer), charge: 0 };
    if (kart.isPlayer && !state.attract) emit(state, 'driftStart');
  }
  if (kart.drift) {
    kart.drift.charge = Math.min(1, kart.drift.charge + dt / 1.6);
    spawnParticles(state, 'smoke', kart, 1);
    if (!input.drift || speedPct < 0.34 || kart.spin > 0) {
      if (kart.drift.charge > 0.32 && kart.spin <= 0) {
        kart.boost = Math.max(kart.boost, 0.45 + kart.drift.charge * 0.95);
        spawnParticles(state, 'flame', kart, 10);
        if (kart.isPlayer && !state.attract) emit(state, 'driftBoost', { charge: kart.drift.charge });
      }
      kart.drift = null;
    }
  }

  // Surface: road, pier apron (legal, quick) or sand/grass (slow).
  const pierSide = segment.pier;
  kart.onPier = pierSide !== 0 && Math.sign(kart.x) === pierSide && Math.abs(kart.x) > 1 && Math.abs(kart.x) < 1.72;
  kart.offRoad = Math.abs(kart.x) > 1 && !kart.onPier;
  if (kart.offRoad && speedPct > 0.25) spawnParticles(state, 'dust', kart, 1);

  // Longitudinal physics.
  let topSpeed = KART.maxSpeed;
  if (!kart.isPlayer) topSpeed *= (state.difficulty.aiTop * kart.skill + 0.035) * (kart.rubber || 1);
  if (kart.boost > 0) topSpeed *= 1.28;
  if (kart.onPier) topSpeed *= 1.04;
  if (kart.magnet > 0) topSpeed *= 1.06;
  // Magnet victim: the kart just ahead of a magnet user is drained.
  if (kart.magnetVictim > 0) topSpeed *= 0.74;

  if (input.throttle && kart.spin <= 0) {
    kart.speed += KART.accel * (kart.boost > 0 ? 1.7 : 1) * dt;
  } else if (input.brake) {
    kart.speed += KART.braking * dt;
  } else {
    kart.speed += KART.decel * dt;
  }
  if (kart.offRoad && kart.speed > KART.offRoadLimit) {
    kart.speed += KART.offRoadDecel * dt;
    if (kart.isPlayer && !state.attract) state.cameraShake = Math.max(state.cameraShake, 0.16);
  }
  kart.speed = clamp(kart.speed, input.brake ? -KART.maxSpeed * 0.22 : 0, topSpeed);
  if (kart.boost > 0 && kart.speed < KART.maxSpeed * 1.12 && input.throttle) {
    kart.speed = Math.min(topSpeed, kart.speed + KART.accel * 1.4 * dt);
    spawnParticles(state, 'flame', kart, 2);
  }

  kart.x = clamp(kart.x, -2.6, 2.6);
  kart.progress += kart.speed * dt;
  kart.z = mod(kart.progress, track.length);
  if (Math.abs(kart.x - startX) > 0.9) kart.x = startX + Math.sign(kart.x - startX) * 0.9;

  // Sun boost pads.
  const nowSegment = segmentAt(track, kart.z);
  if (nowSegment.padX !== null && Math.abs(kart.x - nowSegment.padX) < 0.34 && kart.spin <= 0) {
    if (kart.boost < 0.9) {
      kart.boost = Math.max(kart.boost, 0.9);
      spawnParticles(state, 'spark', kart, 8);
      if (kart.isPlayer && !state.attract) {
        emit(state, 'pad');
        announce(state, 'Sun Pad boost!', '', 1.1);
      }
    }
  }

  // Item crates.
  if (nowSegment.crates) {
    for (const crate of nowSegment.crates) {
      if (!crate.taken && Math.abs(kart.x - crate.x) < 0.4 && kart.speed > 800) {
        crate.taken = true;
        crate.respawnAt = state.time + RACE.crateRespawnSeconds;
        giveItem(state, kart);
      }
    }
  }

  // Tide pearls: anyone but the owner (after a grace beat) spins.
  for (const pearl of state.pearls) {
    if (pearl.ownerId === kart.id && state.time - pearl.bornAt < 1.2) continue;
    if (Math.abs(loopDelta(track, kart.z, pearl.z)) < 300 && Math.abs(kart.x - pearl.x) < 0.34) {
      pearl.ttl = 0;
      spinKart(state, kart, 'pearl');
    }
  }
}

function aiInput(state, kart, dt) {
  const { track } = state;
  const ai = kart.ai;
  ai.laneTimer -= dt;
  ai.itemTimer -= dt;
  const curve = curveAhead(track, kart.z, 34);
  // Racing line: hug the inside of the coming bend, wander a little,
  // and swing out to overtake the kart directly ahead.
  let targetLane = clamp(-curve * 0.13, -0.72, 0.72) + Math.sin(state.time * 0.35 + ai.wobble) * 0.16;
  let throttle = true;
  let brake = false;
  for (const other of state.karts) {
    if (other === kart) continue;
    const dz = other.progress - kart.progress;
    if (dz > 0 && dz < 2600 && Math.abs(other.x - kart.x) < 0.55) {
      targetLane = clamp(other.x + (kart.x >= other.x ? 0.72 : -0.72), -0.85, 0.85);
      if (dz < 900 && Math.abs(other.x - kart.x) < 0.4) throttle = kart.speed < other.speed * 1.02;
    }
  }
  if (ai.laneTimer <= 0) {
    ai.laneTimer = rngRange(state.rng, 1.6, 4.2);
    ai.lane = rngRange(state.rng, -0.7, 0.7);
  }
  targetLane = clamp(targetLane * 0.72 + ai.lane * 0.28, -0.88, 0.88);
  // Aim for a crate when empty-handed and one is coming up.
  if (!kart.item) {
    const base = segmentAt(track, kart.z).index;
    for (let i = 6; i < 46; i += 1) {
      const segment = track.segments[(base + i) % track.segments.length];
      if (segment.crates) {
        const open = segment.crates.find((crate) => !crate.taken);
        if (open) targetLane = open.x;
        break;
      }
    }
  }
  // Slow for sharp bends according to nerve; brake only for the hairpin.
  const bend = Math.abs(curve);
  const comfort = KART.maxSpeed * (1.04 - Math.max(0, bend - 2) * 0.055 * (1.25 - kart.skill));
  if (kart.speed > comfort && bend >= 5) brake = true;
  else if (kart.speed > comfort * 1.12) throttle = false;

  // Rubber-banding, kept gentle: races stay close, skill still decides.
  const gap = kart.progress - state.player.progress;
  kart.rubber = gap < -14000 ? 1.05 : gap > 14000 ? 0.96 : 1;

  // Item use: shields early, boosts on straights, pearls when chased.
  let use = false;
  if (kart.item && ai.itemTimer <= 0 && state.rng() < state.difficulty.aiAggro + 0.3) {
    if (kart.item === 'shield') use = true;
    else if (kart.item === 'chili' && bend < 3.5) use = true;
    else if (kart.item === 'magnet' && gap < 0) use = true;
    else if (kart.item === 'pearl' && gap > -4000 && gap < 9000) use = true;
    if (use) ai.itemTimer = rngRange(state.rng, 2.5, 6);
  }
  const steer = clamp((targetLane - kart.x) * 2.4, -1, 1);
  return { steer, throttle, brake, drift: bend >= 4.5 && kart.speed > KART.maxSpeed * 0.62, useItem: use };
}

// The autopilot that drives the player kart in attract mode, staged
// screenshots and the headless full-race playtest. It plays the real
// rules: racing line, crate hunting, drift boosts, item timing.
export function autopilotInput(state, kart) {
  const { track } = state;
  const curve = curveAhead(track, kart.z, 38);
  let targetLane = clamp(-curve * 0.14, -0.74, 0.74);
  let throttle = true;
  let brake = false;
  // Overtake: swing around whoever is directly ahead.
  for (const other of state.karts) {
    if (other === kart) continue;
    const dz = other.progress - kart.progress;
    if (dz > 0 && dz < 3400 && Math.abs(other.x - kart.x) < 0.6) {
      targetLane = clamp(other.x + (kart.x >= other.x ? 0.78 : -0.78), -0.86, 0.86);
    }
  }
  // Hunt crates when empty-handed; take sun pads when they line up.
  const base = segmentAt(track, kart.z).index;
  if (!kart.item) {
    for (let i = 5; i < 60; i += 1) {
      const segment = track.segments[(base + i) % track.segments.length];
      if (segment.crates) {
        const open = segment.crates.filter((crate) => !crate.taken)
          .sort((a, b) => Math.abs(a.x - kart.x) - Math.abs(b.x - kart.x))[0];
        if (open) targetLane = open.x;
        break;
      }
    }
  }
  for (let i = 5; i < 40; i += 1) {
    const segment = track.segments[(base + i) % track.segments.length];
    if (segment.padX !== null) { targetLane = segment.padX; break; }
  }
  const bend = Math.abs(curve);
  if (bend >= 6 && kart.speed > KART.maxSpeed * 0.86) brake = true;
  const drift = bend >= 3.6 && kart.speed > KART.maxSpeed * 0.6;
  let use = false;
  if (kart.item) {
    if (kart.item === 'shield') use = true;
    else if (kart.item === 'chili' && bend < 3.2 && kart.boost <= 0) use = true;
    else if (kart.item === 'magnet' && kart.position > 1) use = true;
    else if (kart.item === 'pearl' && kart.position <= 3) use = true;
  }
  const steer = clamp((targetLane - kart.x) * 2.8, -1, 1);
  return { steer, throttle, brake, drift, useItem: use };
}

function bumpKarts(state) {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      const dz = b.progress - a.progress;
      if (Math.abs(dz) > KART.length) continue;
      const dx = b.x - a.x;
      if (Math.abs(dx) > KART.width * 2) continue;
      const push = (KART.width * 2 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
      a.x = clamp(a.x - push, -2.4, 2.4);
      b.x = clamp(b.x + push, -2.4, 2.4);
      const faster = a.speed > b.speed ? a : b;
      const slower = faster === a ? b : a;
      if (faster.speed - slower.speed > 2600) {
        slower.speed = Math.min(slower.speed + 900, KART.maxSpeed);
        faster.speed *= 0.88;
        faster.stats.bumps += 1;
        spawnParticles(state, 'spark', faster, 7);
        if ((a.isPlayer || b.isPlayer) && !state.attract) {
          emit(state, 'bump');
          state.cameraShake = Math.max(state.cameraShake, 0.3);
        }
      }
    }
  }
}

function trackLaps(state, kart) {
  const lap = clamp(Math.floor(Math.max(0, kart.progress) / state.track.length) + 1, 1, RACE.laps);
  if (lap > kart.lap) {
    const lapTime = state.time - kart.lapStart;
    kart.lapTimes.push(lapTime);
    kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    kart.lapStart = state.time;
    kart.lap = lap;
    if (kart.isPlayer && !state.attract) {
      emit(state, 'lap', { lap });
      announce(state, lap === RACE.laps ? 'FINAL LAP!' : `LAP ${lap}/${RACE.laps}`,
        `Last lap ${lapTime.toFixed(1)}s`, 2.0);
    }
  }
  if (!kart.finished && kart.progress >= RACE.laps * state.track.length) {
    kart.finished = true;
    kart.finishTime = state.time;
    const lapTime = state.time - kart.lapStart;
    kart.lapTimes.push(lapTime);
    kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    state.finishOrder.push(kart);
    if (kart.isPlayer) {
      state.playerFinishAt = state.time;
      if (!state.attract) {
        emit(state, 'finish', { position: kart.position });
        announce(state, 'FINISH!', '', 3.2);
      }
      spawnParticles(state, 'confetti', kart, 90, 2.4);
    }
  }
}

export function stepRace(state, playerInput, dt) {
  state.messages = state.messages.filter((message) => (message.ttl -= dt) > 0);
  state.cameraShake = Math.max(0, state.cameraShake - dt * 1.6);
  for (const particle of state.particles) {
    particle.ttl -= dt;
    particle.y += particle.vy * dt;
    particle.vy -= (particle.kind === 'confetti' ? 260 : 90) * dt;
    particle.x += particle.vx * dt;
  }
  state.particles = state.particles.filter((particle) => particle.ttl > 0);

  if (state.phase === PHASE_COUNTDOWN) {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown);
    if (beep !== state.countdownBeep && beep >= 0) {
      state.countdownBeep = beep;
      if (!state.attract) emit(state, beep === 0 ? 'go' : 'countBeep', { count: beep });
    }
    if (state.countdown <= 0) {
      state.phase = PHASE_RACE;
      state.time = 0;
      for (const kart of state.karts) kart.lapStart = 0;
      if (!state.attract) announce(state, 'GO!', '', 1.1);
    }
    return state;
  }

  state.time += dt;

  // Magnet victims are whoever sits just ahead of a magnet user.
  for (const kart of state.karts) kart.magnetVictim = 0;
  for (const kart of state.karts) {
    if (kart.magnet > 0) {
      let best = null;
      let bestGap = 11000;
      for (const other of state.karts) {
        const gap = other.progress - kart.progress;
        if (other !== kart && gap > 0 && gap < bestGap) { best = other; bestGap = gap; }
      }
      if (best) best.magnetVictim = 0.2;
    }
  }

  for (const kart of state.karts) {
    kart.boost = Math.max(0, kart.boost - dt);
    kart.shield = Math.max(0, kart.shield - dt);
    kart.magnet = Math.max(0, kart.magnet - dt);
    kart.spin = Math.max(0, kart.spin - dt);
    if (kart.magnetVictim > 0) kart.magnetVictim = Math.max(0, kart.magnetVictim - dt);
    if (kart.finished) {
      // Finished karts cruise on so the world stays alive behind results.
      driveKart(state, kart, { steer: clamp(-kart.x, -1, 1), throttle: kart.speed < KART.maxSpeed * 0.55, brake: false, drift: false }, dt);
      continue;
    }
    const input = kart.isPlayer && !state.attract
      ? playerInput
      : kart.isPlayer
        ? autopilotInput(state, kart)
        : aiInput(state, kart, dt);
    if (input.useItem) useItem(state, kart);
    driveKart(state, kart, input, dt);
    trackLaps(state, kart);
  }

  bumpKarts(state);
  updatePositions(state);

  // Crate respawns and pearl expiry.
  for (const segment of state.track.segments) {
    if (!segment.crates) continue;
    for (const crate of segment.crates) {
      if (crate.taken && state.time >= crate.respawnAt) crate.taken = false;
    }
  }
  for (const pearl of state.pearls) pearl.ttl -= dt;
  state.pearls = state.pearls.filter((pearl) => pearl.ttl > 0);

  // Parallax drift for the sky and hills, from the player's speed.
  const playerSegment = segmentAt(state.track, state.player.z);
  const speedPct = state.player.speed / KART.maxSpeed;
  state.skyOffset = mod(state.skyOffset + playerSegment.curve * speedPct * dt * 0.0016, 1);
  state.hillOffset = mod(state.hillOffset + playerSegment.curve * speedPct * dt * 0.004, 1);

  if (state.player.finished && state.phase === PHASE_RACE
      && state.time - state.playerFinishAt > 1.6) {
    state.phase = PHASE_FINISHED;
  }
  return state;
}

// Projected final times for the results table: real finish times where
// they exist, otherwise remaining distance at current pace.
export function resultsTable(state) {
  let previousTime = 0;
  return state.standings.map((kart) => {
    let time = kart.finishTime;
    if (time === null) {
      const remaining = RACE.laps * state.track.length - kart.progress;
      const pace = Math.max(4200, kart.speed);
      time = state.time + remaining / pace;
    }
    time = Math.max(time, previousTime + 0.1);
    previousTime = time;
    return {
      position: kart.position,
      name: kart.name,
      color: kart.color,
      isPlayer: kart.isPlayer,
      time,
      bestLap: kart.bestLap,
      finished: kart.finished,
    };
  });
}
