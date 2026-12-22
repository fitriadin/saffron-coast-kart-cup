// Saffron Coast Kart Cup — boot, screen state machine and the fixed-step
// game loop. Screens: menu (attract race behind), help, race (countdown
// → racing → results), pause. URL parameters stage deterministic
// screenshots (?shot=grid|race|boost|finish&seed=n) and a headless
// full-race simulation (?sim=1) for playtesting.

import { STEP, TRACKS, VIEW } from './config.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { createRace, stepRace } from './world.js';
import { cameraFor, renderPlayerKart, renderSpeedLines, renderWorld } from './render.js';
import { drawCountdown, drawHelp, drawMenu, drawPause, drawRaceHud, drawResults } from './hud.js';
import { simulateFullRace, stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const input = new Input(canvas);
const sound = new SoundBank();

const ui = {
  screen: 'menu', // menu | help | race | pause | results
  trackIndex: 0,
  difficultyId: 'grand',
  muted: false,
  blend: 1, // grid camera → chase camera
  seed: 20261222,
};

let state = null;
let attractState = null;
let lastTimestamp = performance.now();
let accumulator = 0;
let elapsed = 0;

function newAttract() {
  attractState = createRace({
    recipe: TRACKS[ui.trackIndex],
    difficultyId: ui.difficultyId,
    seed: ui.seed + ui.trackIndex * 77,
    attract: true,
  });
  // Skip the countdown and pre-roll six seconds: the menu opens
  // mid-race at full speed behind the title, karts already spread out.
  attractState.phase = 'race';
  attractState.countdown = 0;
  for (let i = 0; i < 360; i += 1) stepRace(attractState, null, STEP);
  attractState.events.length = 0;
}

function startRace() {
  ui.seed += 1;
  state = createRace({
    recipe: TRACKS[ui.trackIndex],
    difficultyId: ui.difficultyId,
    seed: ui.seed,
  });
  ui.screen = 'race';
  ui.blend = 0;
  sound.ensure();
  statusLine.textContent = `Race started on ${state.recipe.name}. Lap 1 of 3, starting 8th of 8.`;
}

function handleAction(action) {
  if (action === 'mute') {
    ui.muted = sound.toggleMute();
    return;
  }
  sound.ensure();
  sound.playEvent({ type: 'click' });
  if (action.startsWith('track:')) {
    ui.trackIndex = Number(action.slice(6));
    newAttract();
    return;
  }
  if (action.startsWith('difficulty:')) {
    ui.difficultyId = action.slice(11);
    return;
  }
  switch (ui.screen) {
    case 'menu':
      if (action === 'start' || action === 'confirm') startRace();
      else if (action === 'help' || action === 'help-key') ui.screen = 'help';
      break;
    case 'help':
      if (action === 'back' || action === 'confirm' || action === 'pause') ui.screen = 'menu';
      break;
    case 'race':
      if (action === 'item' && state) state.pendingItem = true;
      else if (action === 'pause') ui.screen = 'pause';
      break;
    case 'pause':
      if (action === 'resume' || action === 'pause' || action === 'confirm') ui.screen = 'race';
      else if (action === 'restart') startRace();
      else if (action === 'menu') { ui.screen = 'menu'; newAttract(); }
      break;
    case 'results':
      if (action === 'again' || action === 'confirm' || action === 'restart') startRace();
      else if (action === 'menu') { ui.screen = 'menu'; newAttract(); }
      break;
    default:
      break;
  }
  if (action === 'help' && ui.screen === 'menu') ui.screen = 'help';
}

function stepSimulation(dt) {
  if (ui.screen === 'menu' || ui.screen === 'help') {
    if (!attractState) newAttract();
    stepRace(attractState, null, dt);
    attractState.events.length = 0;
    if (attractState.player.finished) newAttract();
    return;
  }
  if (ui.screen !== 'race' || !state) return;
  const drive = input.drive();
  if (state.pendingItem) {
    drive.useItem = true;
    state.pendingItem = false;
  }
  stepRace(state, drive, dt);
  for (const event of state.events) sound.playEvent(event);
  state.events.length = 0;
  if (state.phase === 'race' && ui.blend < 1) {
    ui.blend = Math.min(1, ui.blend + dt / 0.85);
  }
  if (state.phase === 'finished') {
    ui.screen = 'results';
    state.messages.length = 0;
    const place = state.player.position;
    statusLine.textContent = `Race finished in position ${place} of 8.`;
  }
}

function render() {
  input.buttons.length = 0;
  input.pedals.length = 0;
  const time = elapsed;
  if (ui.screen === 'menu' || ui.screen === 'help') {
    if (!attractState) newAttract();
    const camera = cameraFor(attractState, 'menu');
    renderWorld(ctx, attractState, camera, time);
    if (ui.screen === 'menu') drawMenu(ctx, attractState, input, ui, time);
    else drawHelp(ctx, input);
    sound.updateEngine(0, false, false);
    return;
  }
  if (!state) return;
  const camera = cameraFor(state, 'race', ui.blend);
  renderWorld(ctx, state, camera, time);
  if (!camera.playerInWorld) renderPlayerKart(ctx, state, time);
  renderSpeedLines(ctx, state, time);
  drawRaceHud(ctx, state, input, ui);
  if (state.phase === 'countdown') drawCountdown(ctx, state);
  if (ui.screen === 'pause') drawPause(ctx, input, ui);
  if (ui.screen === 'results') drawResults(ctx, state, input, time);
  const speedPct = Math.abs(state.player.speed) / (200 * 60);
  sound.updateEngine(speedPct, ui.screen === 'race', Boolean(state.player.drift));
}

function frame(now) {
  const frameSeconds = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  elapsed += frameSeconds;
  for (const action of input.drainActions()) {
    handleAction(action === 'help' && ui.screen === 'race' ? 'pause' : action);
  }
  accumulator += frameSeconds;
  let steps = 0;
  while (accumulator >= STEP && steps < 6) {
    stepSimulation(STEP);
    accumulator -= STEP;
    steps += 1;
  }
  if (steps === 6) accumulator = 0;
  render();
  requestAnimationFrame(frame);
}

// Staged screenshot mode: freeze one deterministic frame, no audio.
function bootShotMode(name, seed) {
  const staged = stageShot(name, seed);
  state = staged.state;
  ui.screen = staged.screen || 'race';
  ui.blend = staged.blend;
  elapsed = 12.34; // fixed clock so animated details match every run
  render();
  window.__shotReady = true;
  window.__game = { state, ui, shot: name };
}

function boot() {
  const shot = params.get('shot');
  if (shot) {
    bootShotMode(shot, Number(params.get('seed') || 7));
    return;
  }
  if (params.get('sim')) {
    window.__game = { sim: simulateFullRace(Number(params.get('seed') || 7)) };
    statusLine.textContent = 'Simulation complete.';
  }
  newAttract();
  window.__game = window.__game || {};
  window.__game.ui = ui;
  window.__game.startRace = startRace;
  Object.defineProperty(window.__game, 'state', { get: () => state });
  Object.defineProperty(window.__game, 'attract', { get: () => attractState });
  requestAnimationFrame(frame);
}

boot();
