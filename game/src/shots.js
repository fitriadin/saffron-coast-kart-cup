// Deterministic screenshot scenes behind ?shot=grid|race|boost|finish.
// Each scene plays the real simulation forward with the autopilot (the
// same driver as the menu attract mode) until the moment worth showing
// arrives, then freezes it. Same seed, same frame, every time — and
// every pixel is the game itself, never a mock-up.

import { STEP, TRACKS } from './config.js';
import { autopilotInput, createRace, stepRace } from './world.js';

function freshRace(seed) {
  return createRace({ recipe: TRACKS[0], difficultyId: 'grand', seed });
}

function runCountdown(state) {
  let guard = 0;
  while (state.phase === 'countdown' && guard < 600) {
    stepRace(state, { steer: 0, throttle: true, brake: false, drift: false }, STEP);
    guard += 1;
  }
}

function driveSeconds(state, seconds, until = null) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = autopilotInput(state, state.player);
    stepRace(state, input, STEP);
    state.events.length = 0;
    if (until && until(state)) return true;
  }
  return false;
}

function nearestRivalGap(state) {
  let best = Infinity;
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    best = Math.min(best, Math.abs(kart.progress - state.player.progress));
  }
  return best;
}

function rivalAheadInView(state, low, high) {
  return state.karts.some((kart) => !kart.isPlayer
    && kart.progress - state.player.progress > low
    && kart.progress - state.player.progress < high);
}

function crateRowAhead(state, segments) {
  const base = Math.floor(state.player.z / 200);
  for (let i = 4; i < segments; i += 1) {
    const segment = state.track.segments[(base + i) % state.track.segments.length];
    if (segment.crates && segment.crates.some((crate) => !crate.taken)) return true;
  }
  return false;
}

// Grid: the countdown at "2", all eight karts on the grid, gantry and
// item crates ahead, lap counter and position on the HUD.
function stageGrid(seed) {
  const state = freshRace(seed);
  // Step the countdown to just after the second light.
  let guard = 0;
  while (state.countdown > 1.55 && guard < 600) {
    stepRace(state, { steer: 0, throttle: true, brake: false, drift: false }, STEP);
    guard += 1;
  }
  state.events.length = 0;
  return { state, blend: 0 };
}

// Race: mid-pack battle with an item in hand and crates coming up.
function stageRace(seed) {
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const state = freshRace(seed + attempt * 131);
    runCountdown(state);
    const found = driveSeconds(state, 42, (s) => s.time > 15 && s.player.lap <= 2
      && s.player.item !== null
      && rivalAheadInView(s, 2000, 9000)
      && nearestRivalGap(s) > 1300
      && crateRowAhead(s, 130)
      && s.player.position >= 2 && s.player.position <= 6);
    if (found) return { state, blend: 1 };
  }
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const state = freshRace(seed + 5000 + attempt * 131);
    runCountdown(state);
    const found = driveSeconds(state, 42, (s) => s.time > 12 && s.player.lap <= 2
      && s.player.item !== null
      && rivalAheadInView(s, 1800, 9000)
      && nearestRivalGap(s) > 1200
      && s.player.position >= 2 && s.player.position <= 6);
    if (found) return { state, blend: 1 };
  }
  const state = freshRace(seed);
  runCountdown(state);
  driveSeconds(state, 24);
  return { state, blend: 1 };
}

// Boost: lap 2, flames lit, a rival right there to pass.
function stageBoost(seed) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const state = freshRace(seed + attempt * 197);
    runCountdown(state);
    const found = driveSeconds(state, 60, (s) => s.player.lap === 2
      && s.player.boost > 0.85
      && rivalAheadInView(s, 2000, 4300)
      && nearestRivalGap(s) > 1500
      && s.player.position >= 1 && s.player.position <= 4);
    if (found) return { state, blend: 1 };
  }
  const state = freshRace(seed);
  runCountdown(state);
  driveSeconds(state, 40);
  return { state, blend: 1 };
}

// Finish: the autopilot wins the whole race and we freeze the crossing,
// confetti in the air, FINISH on screen, first place on the HUD.
function stageFinish(seed) {
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const state = createRace({ recipe: TRACKS[0], difficultyId: 'chill', seed: seed + attempt * 313 });
    runCountdown(state);
    const crossed = driveSeconds(state, 240, (s) => s.player.finished);
    if (crossed && state.player.position === 1) {
      // Roll past the line into the results: podium, trophy headline and
      // the full table over the coast, confetti still in the air.
      driveSeconds(state, 1.75);
      state.messages.length = 0;
      return { state, blend: 1, screen: 'results' };
    }
  }
  const state = createRace({ recipe: TRACKS[0], difficultyId: 'chill', seed });
  runCountdown(state);
  driveSeconds(state, 240, (s) => s.player.finished);
  return { state, blend: 1 };
}

export function stageShot(name, seed) {
  switch (name) {
    case 'race': return stageRace(seed);
    case 'boost': return stageBoost(seed);
    case 'finish': return stageFinish(seed);
    case 'grid':
    default: return stageGrid(seed);
  }
}

// A whole autopilot race, summarised. The headless playtest reads this
// to prove grid → pickup → use → laps → finish all really happen.
export function simulateFullRace(seed = 7, difficultyId = 'grand') {
  const state = createRace({ recipe: TRACKS[0], difficultyId, seed });
  runCountdown(state);
  const lapSeen = [state.player.lap];
  let maxSpeed = 0;
  let steps = 0;
  while (!state.player.finished && steps < 60 * 300) {
    const input = autopilotInput(state, state.player);
    stepRace(state, input, STEP);
    state.events.length = 0;
    if (state.player.lap !== lapSeen[lapSeen.length - 1]) lapSeen.push(state.player.lap);
    maxSpeed = Math.max(maxSpeed, state.player.speed);
    steps += 1;
  }
  return {
    finished: state.player.finished,
    position: state.player.position,
    raceTime: Number(state.time.toFixed(2)),
    lapsSeen: lapSeen,
    lapTimes: state.player.lapTimes.map((t) => Number(t.toFixed(2))),
    bestLap: state.player.bestLap ? Number(state.player.bestLap.toFixed(2)) : null,
    pickups: state.player.stats.pickups,
    itemUses: state.player.stats.uses,
    bumps: state.player.stats.bumps,
    spins: state.player.stats.spins,
    maxSpeed: Math.round(maxSpeed),
    standings: state.standings.map((kart) => kart.name),
  };
}
