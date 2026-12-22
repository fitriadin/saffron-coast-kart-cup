// Keyboard and mouse input. Arrows/WASD drive, Space uses the item,
// Shift drifts. The mouse steers by position while the left button is
// held (that also holds the throttle), the right button uses the item,
// and on-screen pedals drawn by the HUD can be clicked or held.
// Menu buttons register their rectangles here for click dispatch.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, rightDown: false, movedAt: -10 };
    this.buttons = []; // {id, x, y, w, h} in view coordinates, set by HUD
    this.pedals = []; // hold-to-press race controls, set by HUD
    this.pressedPedals = new Set();
    this.actionQueue = []; // one-shot actions: start, pause, item, ...
    this.viewWidth = 1280;
    this.viewHeight = 720;

    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        if (event.code === 'Space' || event.code === 'KeyE') this.actionQueue.push('item');
        if (event.code === 'Enter') this.actionQueue.push('confirm');
        if (event.code === 'KeyP' || event.code === 'Escape') this.actionQueue.push('pause');
        if (event.code === 'KeyM') this.actionQueue.push('mute');
        if (event.code === 'KeyR') this.actionQueue.push('restart');
        if (event.code === 'KeyH') this.actionQueue.push('help');
      }
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.pressedPedals.clear();
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointermove', (event) => {
      const point = this.toView(event);
      this.mouse.x = point.x;
      this.mouse.y = point.y;
      this.mouse.movedAt = performance.now() / 1000;
    });
    canvas.addEventListener('pointerdown', (event) => {
      const point = this.toView(event);
      this.mouse.x = point.x;
      this.mouse.y = point.y;
      canvas.setPointerCapture(event.pointerId);
      if (event.button === 2) {
        this.mouse.rightDown = true;
        this.actionQueue.push('item');
        return;
      }
      this.mouse.down = true;
      const pedal = this.pedals.find((p) => inside(point, p));
      if (pedal) {
        this.pressedPedals.add(pedal.id);
        if (pedal.id === 'item') this.actionQueue.push('item');
        return;
      }
      const button = this.buttons.find((b) => inside(point, b));
      if (button) this.actionQueue.push(button.id);
    });
    const release = (event) => {
      if (event.button === 2) this.mouse.rightDown = false;
      else {
        this.mouse.down = false;
        this.pressedPedals.clear();
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  toView(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * this.viewWidth,
      y: (event.clientY - rect.top) / rect.height * this.viewHeight,
    };
  }

  drainActions() {
    const actions = this.actionQueue;
    this.actionQueue = [];
    return actions;
  }

  // The driving input for one simulation step.
  drive() {
    const keys = this.keys;
    let steer = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA') || this.pressedPedals.has('left')) steer -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD') || this.pressedPedals.has('right')) steer += 1;
    let throttle = keys.has('ArrowUp') || keys.has('KeyW') || this.pressedPedals.has('gas');
    const brake = keys.has('ArrowDown') || keys.has('KeyS') || this.pressedPedals.has('brake');
    const drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || this.pressedPedals.has('drift');
    // Mouse driving: hold the left button away from the pedals to hold
    // the throttle and steer toward the pointer's side of the screen.
    if (this.mouse.down && this.pressedPedals.size === 0) {
      throttle = true;
      const centre = this.viewWidth / 2;
      const offset = (this.mouse.x - centre) / (this.viewWidth * 0.32);
      if (Math.abs(offset) > 0.08) steer = Math.max(-1, Math.min(1, offset));
    }
    return { steer, throttle, brake, drift, useItem: false };
  }
}

function inside(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w
    && point.y >= rect.y && point.y <= rect.y + rect.h;
}
