// Keyboard and mouse input handler for aiming, weight, spin selection, delivery, and sweeping.

import { SHEET, PHYSICS } from './config.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class InputController {
  constructor(canvas, renderer, callbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.cb = callbacks;
    this.keys = new Set();
    this.pointerDown = false;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'KeyQ') this.cb.setSpin(-1);
      if (e.code === 'KeyE') this.cb.setSpin(1);
      if (e.code === 'KeyM') this.cb.toggleMute();
      if (e.code === 'KeyR') this.cb.restartMatch();
      if (e.code === 'KeyH') this.cb.toggleHelp();
      if (e.code === 'Space' || e.code === 'Enter') {
        this.cb.onActionPress();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') {
        this.cb.onSweepRelease();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const w = this.renderer.screenToWorld(sx, sy);

      if (this.cb.canAim()) {
        const dx = Math.max(2.0, w.x - SHEET.releaseX);
        const dy = w.y - SHEET.centerY;
        const angle = clamp(Math.atan2(dy, dx), -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
        this.cb.setAimAngle(angle);

        if (this.pointerDown) {
          const normDist = clamp((w.x - SHEET.nearHogX) / (SHEET.backX - SHEET.nearHogX), 0, 1);
          const speed = PHYSICS.minSpeed + normDist * (PHYSICS.maxSpeed - PHYSICS.minSpeed);
          this.cb.setSpeed(speed);
        }
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.pointerDown = true;
      this.cb.onPointerDown();
    });

    window.addEventListener('pointerup', () => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      this.cb.onPointerUp();
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.cb.canAim()) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.22 : -0.22;
        this.cb.nudgeSpeed(delta);
      },
      { passive: false }
    );
  }

  update(dt) {
    if (!this.cb.canAim()) return;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) {
      this.cb.nudgeAimAngle(-0.24 * dt);
    }
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) {
      this.cb.nudgeAimAngle(0.24 * dt);
    }
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) {
      this.cb.nudgeSpeed(2.6 * dt);
    }
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) {
      this.cb.nudgeSpeed(-2.6 * dt);
    }
  }
}
