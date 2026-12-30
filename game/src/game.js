// Core game controller & state machine for Granite & Broom.
// Manages match settings (1P vs AI / 2P Local, 4 or 8 ends), turns, hammer,
// Free Guard Zone, live physics stepping, sweeping particles, and end/match summaries.

import { SHEET, PHYSICS, TEAMS } from './config.js';
import {
  createStone,
  cloneStones,
  stepPhysics,
  resolveShotRules,
  simulateShot,
  resetStoneIds,
} from './physics.js';
import { evaluateHouse, nextHammerTeam, firstThrowTeam } from './scoring.js';
import { chooseAiShot } from './ai.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class CurlingGame {
  constructor(sound) {
    this.sound = sound;
    this.mode = '1p';        // '1p' | '2p'
    this.difficulty = 'pro'; // 'club' | 'pro' | 'champ'
    this.totalEnds = 4;      // 4 | 8
    this.resetToTitle();
  }

  resetToTitle() {
    resetStoneIds();
    this.phase = 'TITLE'; // TITLE | AIMING | SLIDING | END_SUMMARY | MATCH_OVER
    this.endNumber = 1;
    this.isExtraEnd = false;
    this.hammerTeam = 'red';
    this.currentTeam = firstThrowTeam(this.hammerTeam);
    this.scores = { red: 0, yellow: 0 };
    this.endHistory = [];
    this.stonesRemaining = { red: PHYSICS.stonesPerTeam, yellow: PHYSICS.stonesPerTeam };
    this.stoneIndexInEnd = 0;
    this.stones = [];
    this.preShotStones = [];
    this.activeStoneId = null;
    this.shotCounter = 0;
    this.brushTrails = [];
    this.particles = [];
    this.shockwaves = [];
    this.isSweeping = false;
    this.time = 0;
    this.accumulator = 0;
    this.aiThinkTimer = 0;
    this.aiPlan = null;
    this.banner = null;
    this.lastEndSummary = null;
    this.aim = {
      angle: -0.055,
      speed: PHYSICS.defaultSpeed,
      spin: 1,
    };
    this.previewDirty = true;
    this.previewPath = [];
    this._seedTitleBackdrop();
  }

  _seedTitleBackdrop() {
    // Place an inviting live curling house arrangement behind the title overlay
    this.stones = [
      createStone({ team: 'red', x: SHEET.teeX - 0.25, y: SHEET.centerY + 0.12, spin: 1 }),
      createStone({ team: 'yellow', x: SHEET.teeX + 0.65, y: SHEET.centerY - 0.72, spin: -1 }),
      createStone({ team: 'red', x: SHEET.teeX - 1.35, y: SHEET.centerY - 0.95, spin: 1 }),
      createStone({ team: 'yellow', x: SHEET.teeX - 4.35, y: SHEET.centerY + 0.28, spin: -1 }),
      createStone({ team: 'red', x: SHEET.teeX + 1.55, y: SHEET.centerY + 1.25, spin: 1 }),
    ];
    this.brushTrails = [];
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const x = SHEET.farHogX - 1.5 + t * 8.2;
      const y = SHEET.centerY - 0.65 + t * t * 0.78;
      this.brushTrails.push({ shotId: 1, x, y, ux: 0.99, uy: 0.11, intensity: 0.85, age: 4 });
    }
  }

  startMatch({ mode = this.mode, difficulty = this.difficulty, totalEnds = this.totalEnds } = {}) {
    this.mode = mode;
    this.difficulty = difficulty;
    this.totalEnds = totalEnds;
    resetStoneIds();
    this.endNumber = 1;
    this.isExtraEnd = false;
    this.hammerTeam = 'red';
    this.scores = { red: 0, yellow: 0 };
    this.endHistory = [];
    this.lastEndSummary = null;
    this.startEnd();
  }

  startEnd() {
    this.stones = [];
    this.preShotStones = [];
    this.brushTrails = [];
    this.particles = [];
    this.shockwaves = [];
    this.activeStoneId = null;
    this.isSweeping = false;
    this.stoneIndexInEnd = 0;
    this.stonesRemaining = { red: PHYSICS.stonesPerTeam, yellow: PHYSICS.stonesPerTeam };
    this.currentTeam = firstThrowTeam(this.hammerTeam);
    this.phase = 'AIMING';
    this.aiPlan = null;
    this.aim = { angle: -0.055, speed: PHYSICS.defaultSpeed, spin: 1 };
    this.previewDirty = true;
    this.showBanner(
      (this.isExtraEnd ? 'EXTRA END' : 'END ' + this.endNumber) + ' · ' + TEAMS[this.hammerTeam].name + ' HOLDS HAMMER',
      2.6
    );
    this._prepareTurn();
  }

  get isHumanTurn() {
    if (this.mode === '2p') return true;
    return this.currentTeam === 'red';
  }

  get fgzActive() {
    return this.stoneIndexInEnd < PHYSICS.fgzStones;
  }

  _prepareTurn() {
    this.isSweeping = false;
    this.aiPlan = null;
    if (!this.isHumanTurn) {
      this.aiThinkTimer = 0.75;
      this.showBanner('AMBER AI SKIP READING THE ICE...', 1.4, 'rgba(120, 78, 8, 0.9)', '#ffd666');
    } else {
      this.previewDirty = true;
    }
  }

  showBanner(text, duration = 2.2, bg = 'rgba(13, 24, 39, 0.9)', border = 'rgba(125, 211, 252, 0.7)') {
    this.banner = { text, timer: duration, bg, border };
  }

  setAimAngle(angle) {
    if (this.phase !== 'AIMING' || !this.isHumanTurn) return;
    const next = clamp(angle, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
    if (Math.abs(next - this.aim.angle) > 0.0005) {
      this.aim.angle = next;
      this.previewDirty = true;
    }
  }

  nudgeAimAngle(delta) {
    this.setAimAngle(this.aim.angle + delta);
  }

  setSpeed(speed) {
    if (this.phase !== 'AIMING' || !this.isHumanTurn) return;
    const next = clamp(speed, PHYSICS.minSpeed, PHYSICS.maxSpeed);
    if (Math.abs(next - this.aim.speed) > 0.005) {
      this.aim.speed = next;
      this.previewDirty = true;
    }
  }

  nudgeSpeed(delta) {
    this.setSpeed(this.aim.speed + delta);
  }

  setSpin(spin) {
    if (this.phase !== 'AIMING' || !this.isHumanTurn) return;
    const s = spin >= 0 ? 1 : -1;
    if (this.aim.spin !== s) {
      this.aim.spin = s;
      this.previewDirty = true;
    }
  }

  deliverCurrentShot() {
    if (this.phase !== 'AIMING') return;
    this.preShotStones = cloneStones(this.stones);
    this.shotCounter++;
    const vx = Math.cos(this.aim.angle) * this.aim.speed;
    const vy = Math.sin(this.aim.angle) * this.aim.speed;
    const stone = createStone({
      team: this.currentTeam,
      x: SHEET.releaseX,
      y: SHEET.centerY,
      vx,
      vy,
      spin: this.aim.spin,
    });
    this.stones.push(stone);
    this.activeStoneId = stone.id;
    this.stonesRemaining[this.currentTeam] = Math.max(0, this.stonesRemaining[this.currentTeam] - 1);
    this.phase = 'SLIDING';
    this.isSweeping = false;
    this.sound.playRelease();
  }

  setSweeping(active) {
    if (this.phase === 'SLIDING' && this.isHumanTurn) {
      this.isSweeping = Boolean(active);
    } else if (!active) {
      this.isSweeping = false;
    }
  }

  update(dt) {
    const clampedDt = Math.min(0.05, dt);
    this.time += clampedDt;

    if (this.banner && this.banner.timer > 0) {
      this.banner.timer = Math.max(0, this.banner.timer - clampedDt);
    }

    // Age brush trails gently
    for (const pt of this.brushTrails) {
      pt.age += clampedDt;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.life -= clampedDt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // Update collision shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += sw.growRate * clampedDt;
      sw.alpha -= clampedDt * 2.4;
      if (sw.alpha <= 0) this.shockwaves.splice(i, 1);
    }

    if (this.phase === 'AIMING') {
      this.sound.updateSlideAndSweep({ maxSpeed: 0, sweeping: false, dt: clampedDt });
      if (!this.isHumanTurn) {
        this.aiThinkTimer -= clampedDt;
        if (this.aiThinkTimer <= 0) {
          this.aiPlan = chooseAiShot({
            stones: this.stones,
            aiTeam: this.currentTeam,
            hammerTeam: this.hammerTeam,
            stoneIndexInEnd: this.stoneIndexInEnd,
            difficultyId: this.difficulty,
          });
          this.aim.angle = this.aiPlan.aimAngle;
          this.aim.speed = this.aiPlan.speed;
          this.aim.spin = this.aiPlan.spin;
          this.showBanner('AMBER CALLS: ' + this.aiPlan.call, 2.0, 'rgba(130, 84, 8, 0.92)', '#ffd666');
          this.deliverCurrentShot();
        }
      } else if (this.previewDirty) {
        const sim = simulateShot(this.stones, {
          team: this.currentTeam,
          aimAngle: this.aim.angle,
          speed: this.aim.speed,
          spin: this.aim.spin,
          maxTime: 10,
        });
        this.previewPath = sim.path;
        this.previewDirty = false;
      }
      return;
    }

    if (this.phase === 'SLIDING') {
      // AI active sweeping if its stone is running slightly short of targetX
      if (!this.isHumanTurn && this.aiPlan && this.activeStoneId) {
        const s = this.stones.find((st) => st.id === this.activeStoneId && st.active);
        if (s && s.inMotion && s.x >= SHEET.nearHogX && s.x < this.aiPlan.targetX - 1.2) {
          const speed = Math.hypot(s.vx, s.vy);
          const estStopX = s.x + (speed * speed) / (2 * PHYSICS.baseFriction);
          this.isSweeping = estStopX < this.aiPlan.targetX - 0.35 && this.aiPlan.sweepSkill > 0.5;
        } else {
          this.isSweeping = false;
        }
      }

      this.accumulator += clampedDt;
      let anyMoving = true;
      while (this.accumulator >= PHYSICS.fixedDt) {
        const stepRes = stepPhysics(this.stones, PHYSICS.fixedDt, {
          activeStoneId: this.activeStoneId,
          sweeping: this.isSweeping,
          recordTrail: true,
        });
        this.accumulator -= PHYSICS.fixedDt;
        anyMoving = stepRes.anyMoving;

        for (const col of stepRes.collisions) {
          this.sound.playCollision(col.impactSpeed);
          this.shockwaves.push({
            x: col.x,
            y: col.y,
            radius: SHEET.stoneR * 0.4,
            growRate: 2.2 + col.impactSpeed * 0.45,
            alpha: 0.95,
          });
          this._spawnImpactParticles(col.x, col.y, col.impactSpeed);
        }

        for (const bp of stepRes.brushPoints) {
          const last = this.brushTrails[this.brushTrails.length - 1];
          if (!last || last.shotId !== this.shotCounter || Math.hypot(bp.x - last.x, bp.y - last.y) > 0.22) {
            this.brushTrails.push({ ...bp, shotId: this.shotCounter });
            if (this.brushTrails.length > 360) this.brushTrails.shift();
            this._spawnSweepParticles(bp.x, bp.y, bp.ux, bp.uy);
          }
        }

        if (!anyMoving) break;
      }

      let maxSpeed = 0;
      for (const s of this.stones) {
        if (s.active) maxSpeed = Math.max(maxSpeed, Math.hypot(s.vx, s.vy));
      }
      this.sound.updateSlideAndSweep({ maxSpeed, sweeping: this.isSweeping, dt: clampedDt });

      if (!anyMoving) {
        this._finishShot();
      }
    } else {
      this.sound.updateSlideAndSweep({ maxSpeed: 0, sweeping: false, dt: clampedDt });
    }
  }

  _spawnSweepParticles(x, y, ux, uy) {
    const nx = -uy;
    const ny = ux;
    for (let i = 0; i < 3; i++) {
      const side = (Math.random() - 0.5) * 0.75;
      this.particles.push({
        x: x + nx * side,
        y: y + ny * side,
        vx: -ux * (0.4 + Math.random() * 0.8) + nx * (Math.random() - 0.5) * 1.1,
        vy: -uy * (0.4 + Math.random() * 0.8) + ny * (Math.random() - 0.5) * 1.1,
        size: 1.4 + Math.random() * 1.8,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color: i % 2 === 0 ? '#ffffff' : '#9ce2ff',
      });
    }
  }

  _spawnImpactParticles(x, y, speed) {
    const count = Math.min(18, Math.floor(6 + speed * 2));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.7 + Math.random() * (1.2 + speed * 0.35);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        size: 1.5 + Math.random() * 2.2,
        life: 0.3 + Math.random() * 0.35,
        maxLife: 0.65,
        color: i % 3 === 0 ? '#ffe082' : '#e0f7ff',
      });
    }
  }

  _finishShot() {
    this.isSweeping = false;
    const ruled = resolveShotRules({
      stones: this.stones,
      preShotStones: this.preShotStones,
      deliveredStoneId: this.activeStoneId,
      deliveredTeam: this.currentTeam,
      stoneIndexInEnd: this.stoneIndexInEnd,
    });
    this.stones = ruled.stones;

    if (ruled.notices.length > 0) {
      this.sound.playViolation();
      this.showBanner(ruled.notices[0].text, 2.8, 'rgba(138, 28, 42, 0.92)', '#ff8594');
    }

    this.stoneIndexInEnd++;
    this.activeStoneId = null;

    if (this.stonesRemaining.red === 0 && this.stonesRemaining.yellow === 0) {
      this._concludeEnd();
      return;
    }

    this.currentTeam = this.currentTeam === 'red' ? 'yellow' : 'red';
    this.phase = 'AIMING';
    this._prepareTurn();
  }

  _concludeEnd() {
    const house = evaluateHouse(this.stones);
    if (house.scoringTeam) {
      this.scores[house.scoringTeam] += house.points;
    }

    const prevHammer = this.hammerTeam;
    const nextHammer = nextHammerTeam(prevHammer, house.scoringTeam);

    const summary = {
      endNumber: this.endNumber,
      isExtraEnd: this.isExtraEnd,
      scoringTeam: house.scoringTeam,
      points: house.points,
      nextHammer,
      totalRed: this.scores.red,
      totalYellow: this.scores.yellow,
    };
    this.endHistory.push(summary);
    this.lastEndSummary = summary;
    this.hammerTeam = nextHammer;
    this.sound.playEndChime(house.points);

    const reachedRegularLimit = this.endNumber >= this.totalEnds;
    const isTied = this.scores.red === this.scores.yellow;

    if (reachedRegularLimit && !isTied) {
      this.phase = 'MATCH_OVER';
    } else {
      this.phase = 'END_SUMMARY';
    }
  }

  advanceToNextEnd() {
    if (this.phase !== 'END_SUMMARY') return;
    if (this.endNumber >= this.totalEnds) {
      this.isExtraEnd = true;
    }
    this.endNumber++;
    this.startEnd();
  }

  // Deterministic live-engine showcase states for testing and verification
  loadShowcaseState(preset) {
    resetStoneIds();
    this.mode = '1p';
    this.totalEnds = 4;
    this.particles = [];
    this.shockwaves = [];

    if (preset === 'title') {
      this.resetToTitle();
      return;
    }

    if (preset === 'sweep') {
      this.endNumber = 3;
      this.hammerTeam = 'red';
      this.currentTeam = 'red';
      this.scores = { red: 3, yellow: 2 };
      this.stonesRemaining = { red: 2, yellow: 2 };
      this.stoneIndexInEnd = 7;
      this.phase = 'SLIDING';
      this.isSweeping = true;
      this.time = 1.35;
      const s1 = createStone({ team: 'yellow', x: SHEET.teeX - 0.32, y: SHEET.centerY - 0.22, spin: -1 });
      const s2 = createStone({ team: 'red', x: SHEET.teeX + 0.72, y: SHEET.centerY + 0.68, spin: 1 });
      const s3 = createStone({ team: 'yellow', x: SHEET.teeX - 1.55, y: SHEET.centerY + 1.05, spin: -1 });
      const s4 = createStone({ team: 'red', x: SHEET.teeX - 4.2, y: SHEET.centerY + 0.92, spin: 1 });
      const s5 = createStone({ team: 'yellow', x: SHEET.teeX + 1.45, y: SHEET.centerY - 1.35, spin: -1 });
      const active = createStone({ team: 'red', x: 16.4, y: SHEET.centerY - 0.42, vx: 3.35, vy: 0.22, spin: 1 });
      this.stones = [s1, s2, s3, s4, s5, active];
      this.activeStoneId = active.id;
      this.brushTrails = [];
      for (let i = 0; i < 30; i++) {
        const t = i / 29;
        const bx = SHEET.nearHogX + 0.8 + t * (active.x + 0.82 - (SHEET.nearHogX + 0.8));
        const by = SHEET.centerY - 0.78 + t * t * 0.44;
        this.brushTrails.push({ shotId: 1, x: bx, y: by, ux: 0.995, uy: 0.08, intensity: 0.95, age: 1.2 - t });
      }
      this._spawnSweepParticles(active.x + 0.85, active.y + 0.06, 0.995, 0.08);
      this._spawnSweepParticles(active.x + 0.72, active.y - 0.05, 0.995, 0.08);
      this.showBanner('HARD SWEEP! DRAWING AROUND THE GUARD', 2.5, 'rgba(14, 116, 144, 0.92)', '#7dd3fc');
      return;
    }

    if (preset === 'aim') {
      this.endNumber = 4;
      this.hammerTeam = 'red';
      this.currentTeam = 'red';
      this.scores = { red: 4, yellow: 4 };
      this.stonesRemaining = { red: 1, yellow: 0 };
      this.stoneIndexInEnd = 11;
      this.phase = 'AIMING';
      this.isSweeping = false;
      this.stones = [
        createStone({ team: 'yellow', x: SHEET.teeX - 0.12, y: SHEET.centerY + 0.18, spin: -1 }),
        createStone({ team: 'yellow', x: SHEET.teeX + 0.95, y: SHEET.centerY - 0.85, spin: -1 }),
        createStone({ team: 'red', x: SHEET.teeX - 0.85, y: SHEET.centerY - 0.62, spin: 1 }),
        createStone({ team: 'red', x: SHEET.teeX + 0.35, y: SHEET.centerY + 1.45, spin: 1 }),
        createStone({ team: 'yellow', x: SHEET.teeX - 4.15, y: SHEET.centerY + 0.72, spin: -1 }),
        createStone({ team: 'red', x: SHEET.teeX - 4.65, y: SHEET.centerY - 0.85, spin: 1 }),
      ];
      this.brushTrails = [];
      for (let i = 0; i < 20; i++) {
        const t = i / 19;
        this.brushTrails.push({ shotId: 1, x: 11.5 + t * 9.2, y: 4.9 - t * 0.45, ux: 0.99, uy: -0.06, intensity: 0.6, age: 12 });
      }
      this.aim = { angle: 0.015, speed: 8.75, spin: -1 };
      this.previewDirty = false;
      const sim = simulateShot(this.stones, {
        team: 'red',
        aimAngle: this.aim.angle,
        speed: this.aim.speed,
        spin: this.aim.spin,
        maxTime: 10,
      });
      this.previewPath = sim.path;
      this.showBanner('FINAL STONE · HAMMER SHOT FOR THE WIN!', 3.0, 'rgba(138, 28, 42, 0.92)', '#ff8594');
      return;
    }

    if (preset === 'end') {
      this.endNumber = 3;
      this.hammerTeam = 'yellow';
      this.currentTeam = 'red';
      this.scores = { red: 5, yellow: 2 };
      this.stonesRemaining = { red: 0, yellow: 0 };
      this.stoneIndexInEnd = 12;
      this.stones = [
        createStone({ team: 'red', x: SHEET.teeX - 0.14, y: SHEET.centerY + 0.08, spin: 1 }),
        createStone({ team: 'red', x: SHEET.teeX + 0.58, y: SHEET.centerY - 0.48, spin: -1 }),
        createStone({ team: 'yellow', x: SHEET.teeX - 1.25, y: SHEET.centerY + 0.95, spin: -1 }),
        createStone({ team: 'yellow', x: SHEET.teeX + 1.52, y: SHEET.centerY + 0.72, spin: 1 }),
        createStone({ team: 'red', x: SHEET.teeX - 4.2, y: SHEET.centerY - 0.25, spin: 1 }),
      ];
      this.endHistory = [
        { endNumber: 1, scoringTeam: 'red', points: 2, nextHammer: 'yellow', totalRed: 2, totalYellow: 0 },
        { endNumber: 2, scoringTeam: 'yellow', points: 2, nextHammer: 'red', totalRed: 2, totalYellow: 2 },
        { endNumber: 3, scoringTeam: 'red', points: 3, nextHammer: 'yellow', totalRed: 5, totalYellow: 2 },
      ];
      this.lastEndSummary = this.endHistory[2];
      this.phase = 'END_SUMMARY';
    }
  }
}
